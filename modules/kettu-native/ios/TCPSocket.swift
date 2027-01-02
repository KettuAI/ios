import Foundation
import Network

/// A computer's direct port: each message is a 2-byte big-endian length and the message. What
/// comes in is kept until JavaScript takes it, all at once, so a burst crosses over in one call.
final class TCPSocket: @unchecked Sendable {
  enum Event { case opened, readable, closed }

  private let connection: NWConnection
  private let queue = DispatchQueue(label: "sh.kettu.tcp")
  private let lock = NSLock()
  private let notify: @Sendable (Event) -> Void
  private var received = Data()
  private var told = false
  private var unsent = 0
  private var ended = false

  init?(host: String, port: Int, notify: @escaping @Sendable (Event) -> Void) {
    guard let port = UInt16(exactly: port).flatMap(NWEndpoint.Port.init(rawValue:)) else { return nil }
    let tcp = NWProtocolTCP.Options()
    tcp.noDelay = true
    tcp.enableKeepalive = true
    tcp.keepaliveIdle = 30
    connection = NWConnection(host: NWEndpoint.Host(host), port: port, using: NWParameters(tls: nil, tcp: tcp))
    self.notify = notify
  }

  func start() {
    connection.stateUpdateHandler = { [weak self] state in
      guard let self else { return }
      switch state {
      case .ready:
        self.notify(.opened)
        self.read()
      case .waiting:
        // The system is asking whether the app may use the local network: it goes on after that.
        if self.connection.currentPath?.unsatisfiedReason == .localNetworkDenied { return }
        self.end()
      case .failed, .cancelled: self.end()
      default: break
      }
    }
    connection.start(queue: queue)
  }

  func send(_ message: Data) {
    guard message.count <= 65535 else { return }
    let framed = Data([UInt8(message.count >> 8), UInt8(message.count & 0xff)]) + message
    lock.withLock { unsent += framed.count }
    connection.send(
      content: framed,
      completion: .contentProcessed { [weak self] error in
        self?.lock.withLock { self?.unsent -= framed.count }
        if error != nil { self?.end() }
      })
  }

  var buffered: Int { lock.withLock { unsent } }

  /// Every byte that came since the last call, which may end inside a message.
  func take() -> Data {
    lock.withLock {
      let all = received
      received = Data()
      told = false
      return all
    }
  }

  func end() {
    let first = lock.withLock {
      let first = !ended
      ended = true
      return first
    }
    guard first else { return }
    connection.cancel()
    notify(.closed)
  }

  private func read() {
    connection.receive(minimumIncompleteLength: 1, maximumLength: 256 * 1024) { [weak self] data, _, complete, error in
      guard let self else { return }
      if let data, !data.isEmpty {
        let tell = self.lock.withLock {
          self.received.append(data)
          let tell = !self.told
          self.told = true
          return tell
        }
        if tell { self.notify(.readable) }
      }
      if complete || error != nil { self.end() } else { self.read() }
    }
  }
}
