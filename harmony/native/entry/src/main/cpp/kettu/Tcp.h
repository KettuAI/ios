#pragma once
#include <atomic>
#include <deque>
#include <functional>
#include <mutex>
#include <string>
#include "Bytes.h"

namespace kettu {
/// A computer's direct port: each message is a 2-byte big-endian length and the message. What comes
/// in is kept until JavaScript takes it, all at once, so a burst crosses over in one call.
class Tcp : public std::enable_shared_from_this<Tcp> {
 public:
  /// Called on the connection's own thread with "opened", "readable" or "closed".
  using Notify = std::function<void(const char*)>;

  Tcp(std::string host, int port, Notify notify);
  ~Tcp();
  void start();
  void send(View message);
  Bytes take();
  size_t buffered();
  void end();

 private:
  void run();
  int dial();
  void wake();
  bool write(int fd);
  bool read(int fd);

  const std::string host;
  const int port;
  const Notify notify;
  int pipes[2] = {-1, -1};
  std::atomic<bool> ended{false};
  std::mutex lock;
  std::deque<Bytes> queue;
  size_t sent = 0;
  size_t unsent = 0;
  Bytes received;
  bool told = false;
};
} // namespace kettu
