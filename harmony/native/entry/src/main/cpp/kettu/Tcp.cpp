#include "Tcp.h"
#include <arpa/inet.h>
#include <fcntl.h>
#include <netdb.h>
#include <netinet/tcp.h>
#include <poll.h>
#include <sys/socket.h>
#include <unistd.h>
#include <cerrno>
#include <thread>

namespace kettu {
Tcp::Tcp(std::string host, int port, Notify notify) : host(std::move(host)), port(port), notify(std::move(notify)) {
  if (pipe2(pipes, O_NONBLOCK | O_CLOEXEC) != 0) throw std::runtime_error("The connection could not start");
}

Tcp::~Tcp() {
  close(pipes[0]);
  close(pipes[1]);
}

void Tcp::start() {
  std::thread([self = shared_from_this()] { self->run(); }).detach();
}

void Tcp::wake() {
  char one = 1;
  (void)!::write(pipes[1], &one, 1);
}

void Tcp::end() {
  ended = true;
  wake();
}

void Tcp::send(View message) {
  if (message.size > 65535 || ended) return;
  Bytes framed;
  framed.reserve(message.size + 2);
  framed.push_back(message.size >> 8);
  framed.push_back(message.size & 0xff);
  framed.insert(framed.end(), message.data, message.data + message.size);
  {
    std::lock_guard guard(lock);
    unsent += framed.size();
    queue.push_back(std::move(framed));
  }
  wake();
}

size_t Tcp::buffered() {
  std::lock_guard guard(lock);
  return unsent;
}

Bytes Tcp::take() {
  std::lock_guard guard(lock);
  told = false;
  return std::exchange(received, {});
}

/// The first address that answers, or -1 once all have failed or the connection was given up.
int Tcp::dial() {
  addrinfo hints{}, *found = nullptr;
  hints.ai_socktype = SOCK_STREAM;
  if (getaddrinfo(host.c_str(), std::to_string(port).c_str(), &hints, &found) != 0) return -1;
  std::unique_ptr<addrinfo, void (*)(addrinfo*)> frees(found, freeaddrinfo);
  for (auto* at = found; at && !ended; at = at->ai_next) {
    int fd = socket(at->ai_family, SOCK_STREAM | SOCK_NONBLOCK | SOCK_CLOEXEC, 0);
    if (fd < 0) continue;
    int error = connect(fd, at->ai_addr, at->ai_addrlen) == 0 ? 0 : errno;
    while (error == EINPROGRESS && !ended) {
      pollfd waits[2] = {{fd, POLLOUT, 0}, {pipes[0], POLLIN, 0}};
      if (poll(waits, 2, -1) < 0 && errno != EINTR) break;
      if (!waits[0].revents) continue;
      socklen_t size = sizeof(error);
      getsockopt(fd, SOL_SOCKET, SO_ERROR, &error, &size);
    }
    if (error == 0 && !ended) {
      int on = 1, idle = 30;
      setsockopt(fd, IPPROTO_TCP, TCP_NODELAY, &on, sizeof(on));
      setsockopt(fd, SOL_SOCKET, SO_KEEPALIVE, &on, sizeof(on));
      setsockopt(fd, IPPROTO_TCP, TCP_KEEPIDLE, &idle, sizeof(idle));
      return fd;
    }
    close(fd);
  }
  return -1;
}

bool Tcp::write(int fd) {
  std::lock_guard guard(lock);
  while (!queue.empty()) {
    auto& first = queue.front();
    auto wrote = ::send(fd, first.data() + sent, first.size() - sent, MSG_NOSIGNAL);
    if (wrote < 0) return errno == EAGAIN || errno == EINTR;
    sent += wrote;
    unsent -= wrote;
    if (sent < first.size()) return true;
    queue.pop_front();
    sent = 0;
  }
  return true;
}

bool Tcp::read(int fd) {
  uint8_t chunk[64 * 1024];
  auto got = recv(fd, chunk, sizeof(chunk), 0);
  if (got < 0) return errno == EAGAIN || errno == EINTR;
  if (got == 0) return false;
  bool tell;
  {
    std::lock_guard guard(lock);
    received.insert(received.end(), chunk, chunk + got);
    tell = !std::exchange(told, true);
  }
  if (tell) notify("readable");
  return true;
}

void Tcp::run() {
  int fd = dial();
  if (fd >= 0) {
    notify("opened");
    while (!ended) {
      pollfd waits[2] = {{fd, static_cast<short>(POLLIN | (buffered() ? POLLOUT : 0)), 0}, {pipes[0], POLLIN, 0}};
      if (poll(waits, 2, -1) < 0 && errno != EINTR) break;
      char drop[64];
      if (waits[1].revents) while (::read(pipes[0], drop, sizeof(drop)) > 0) {}
      if (waits[0].revents & (POLLIN | POLLHUP | POLLERR) && !read(fd)) break;
      if (!write(fd)) break;
    }
    close(fd);
  }
  ended = true;
  notify("closed");
}
} // namespace kettu
