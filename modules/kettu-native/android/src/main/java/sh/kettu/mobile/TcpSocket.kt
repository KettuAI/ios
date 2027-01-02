package sh.kettu.mobile

import java.io.ByteArrayOutputStream
import java.net.InetSocketAddress
import java.net.Socket
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import kotlin.concurrent.thread

/**
 * A computer's direct port: each message is a 2-byte big-endian length and the message. What comes
 * in is kept until JavaScript takes it, all at once, so a burst crosses over in one call.
 */
internal class TcpSocket(
  private val host: String,
  private val port: Int,
  private val notify: (event: String) -> Unit,
) {
  private val socket = Socket()
  private val outgoing = LinkedBlockingQueue<ByteArray>()
  private val unsent = AtomicInteger(0)
  private val ended = AtomicBoolean(false)
  private val lock = Any()
  private var received = ByteArrayOutputStream()
  private var told = false

  val buffered: Int get() = unsent.get()

  fun start() {
    thread(name = "kettu-tcp-read", isDaemon = true) {
      try {
        socket.tcpNoDelay = true
        socket.keepAlive = true
        socket.connect(InetSocketAddress(host, port), CONNECT_TIMEOUT_MS)
        write()
        notify("opened")
        read()
      } catch (_: Exception) {
        // Refused, unreachable, reset or closed here: all of them end the connection.
      } finally {
        end()
      }
    }
  }

  fun send(message: ByteArray) {
    if (message.size > 0xffff || ended.get()) return
    val framed = ByteArray(message.size + 2)
    framed[0] = (message.size shr 8).toByte()
    framed[1] = message.size.toByte()
    message.copyInto(framed, 2)
    unsent.addAndGet(framed.size)
    outgoing.put(framed)
  }

  /** Every byte that came since the last call, which may end inside a message. */
  fun take(): ByteArray = synchronized(lock) {
    told = false
    val all = received.toByteArray()
    // A large burst does not keep its room for the life of the connection.
    if (all.size > ROOM) received = ByteArrayOutputStream() else received.reset()
    all
  }

  fun end() {
    if (!ended.compareAndSet(false, true)) return
    outgoing.put(LAST)
    runCatching { socket.close() }
    notify("closed")
  }

  private fun read() {
    val input = socket.getInputStream()
    val chunk = ByteArray(ROOM)
    while (true) {
      val count = input.read(chunk)
      if (count < 0) return
      val tell = synchronized(lock) {
        received.write(chunk, 0, count)
        !told.also { told = true }
      }
      if (tell) notify("readable")
    }
  }

  private fun write() = thread(name = "kettu-tcp-write", isDaemon = true) {
    try {
      val output = socket.getOutputStream()
      while (true) {
        val next = outgoing.take()
        if (next === LAST) return@thread
        output.write(next)
        unsent.addAndGet(-next.size)
      }
    } catch (_: Exception) {
      end()
    }
  }

  private companion object {
    const val CONNECT_TIMEOUT_MS = 15_000
    const val ROOM = 256 * 1024
    val LAST = ByteArray(0)
  }
}
