import CryptoKit
import ExpoModulesCore
import zlib

struct NativeFailure: Error, CustomStringConvertible {
  let description: String
}

/// What the channel does to every message, which a JavaScript engine without a JIT is slow at.
public class KettuNativeModule: Module {
  private let lock = NSLock()
  private var sockets: [Int: TCPSocket] = [:]
  private func socket(_ id: Int) -> TCPSocket? { lock.withLock { sockets[id] } }

  public func definition() -> ModuleDefinition {
    Name("KettuNative")

    /// The page that draws diagrams, among the app's own files.
    Function("painter") { () -> String? in
      Bundle.main.url(forResource: "Render", withExtension: "bundle")?.appendingPathComponent("paint.html").absoluteString
    }

    View(BlurView.self) {
      ViewName("Blur")
      Prop("amount") { (view: BlurView, value: Double) in view.amount = value }
      Prop("dark") { (view: BlurView, value: Bool) in view.dark = value }
    }
    View(FadedView.self) {
      ViewName("Faded")
      Prop("ends") { (view: FadedView, value: Double) in view.ends = value }
    }

    Events("tcp")

    Function("tcpOpen") { (id: Int, host: String, port: Int) -> Bool in
      let made = TCPSocket(host: host, port: port) { [weak self] event in
        if case .closed = event { _ = self?.lock.withLock { self?.sockets.removeValue(forKey: id) } }
        self?.sendEvent("tcp", ["id": id, "event": "\(event)"])
      }
      guard let made else { return false }
      self.lock.withLock { self.sockets[id] = made }
      made.start()
      return true
    }
    Function("tcpSend") { (id: Int, message: Data) in self.socket(id)?.send(message) }
    Function("tcpTake") { (id: Int) -> Data in self.socket(id)?.take() ?? Data() }
    Function("tcpBuffered") { (id: Int) -> Int in self.socket(id)?.buffered ?? 0 }
    Function("tcpClose") { (id: Int) in self.socket(id)?.end() }

    OnDestroy {
      for socket in self.lock.withLock({ Array(self.sockets.values) }) { socket.end() }
    }

    Function("seal") { (key: Data, nonce: Data, ad: Data, plain: Data) throws -> Data in
      let box = try AES.GCM.seal(
        plain, using: SymmetricKey(data: key), nonce: AES.GCM.Nonce(data: nonce), authenticating: ad)
      return box.ciphertext + box.tag
    }

    Function("open") { (key: Data, nonce: Data, ad: Data, sealed: Data) throws -> Data in
      guard sealed.count >= 16 else { throw NativeFailure(description: "The message is too short") }
      let box = try AES.GCM.SealedBox(
        nonce: AES.GCM.Nonce(data: nonce), ciphertext: sealed.dropLast(16), tag: sealed.suffix(16))
      return try AES.GCM.open(box, using: SymmetricKey(data: key), authenticating: ad)
    }

    Function("deflate") { (body: Data) throws -> Data in try KettuNativeModule.deflate(body) }

    /// Nil as soon as the output passes `limit` bytes.
    Function("inflate") { (body: Data, limit: Int) throws -> Data? in
      try KettuNativeModule.inflate(body, limit: limit)
    }
  }

  static func deflate(_ body: Data) throws -> Data {
    var stream = z_stream()
    guard
      deflateInit2_(
        &stream, 6, Z_DEFLATED, -15, 8, Z_DEFAULT_STRATEGY, ZLIB_VERSION, Int32(MemoryLayout<z_stream>.size)) == Z_OK
    else { throw NativeFailure(description: "zlib did not start") }
    defer { deflateEnd(&stream) }
    var out = Data(count: Int(deflateBound(&stream, UInt(body.count))) + 16)
    let size = out.count
    let code: Int32 = body.withUnsafeBytes { input in
      out.withUnsafeMutableBytes { output in
        stream.next_in = UnsafeMutablePointer(mutating: input.bindMemory(to: Bytef.self).baseAddress)
        stream.avail_in = uInt(body.count)
        stream.next_out = output.bindMemory(to: Bytef.self).baseAddress
        stream.avail_out = uInt(size)
        return zlib.deflate(&stream, Z_FINISH)
      }
    }
    guard code == Z_STREAM_END else { throw NativeFailure(description: "zlib could not pack the message") }
    out.count = Int(stream.total_out)
    return out
  }

  static func inflate(_ body: Data, limit: Int) throws -> Data? {
    var stream = z_stream()
    guard inflateInit2_(&stream, -15, ZLIB_VERSION, Int32(MemoryLayout<z_stream>.size)) == Z_OK else {
      throw NativeFailure(description: "zlib did not start")
    }
    defer { inflateEnd(&stream) }
    var out = Data()
    out.reserveCapacity(min(limit, body.count * 5))
    var chunk = [UInt8](repeating: 0, count: 64 * 1024)
    let size = chunk.count
    var tooLong = false
    try body.withUnsafeBytes { input in
      stream.next_in = UnsafeMutablePointer(mutating: input.bindMemory(to: Bytef.self).baseAddress)
      stream.avail_in = uInt(body.count)
      while true {
        let code: Int32 = chunk.withUnsafeMutableBufferPointer { buffer in
          stream.next_out = buffer.baseAddress
          stream.avail_out = uInt(size)
          return zlib.inflate(&stream, Z_NO_FLUSH)
        }
        guard code == Z_OK || code == Z_STREAM_END else {
          throw NativeFailure(description: "zlib could not read the message")
        }
        out.append(contentsOf: chunk[0..<(size - Int(stream.avail_out))])
        if out.count > limit {
          tooLong = true
          return
        }
        if code == Z_STREAM_END { return }
        if stream.avail_in == 0 && stream.avail_out > 0 {
          throw NativeFailure(description: "The message ends early")
        }
      }
    }
    return tooLong ? nil : out
  }
}
