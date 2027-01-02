package sh.kettu.mobile

import android.graphics.Color
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.ByteArrayOutputStream
import java.util.concurrent.ConcurrentHashMap
import java.util.zip.Deflater
import java.util.zip.Inflater
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

private class ChannelFailure(message: String) : CodedException(message)

/** What the channel does to every message, which a JavaScript engine without a JIT is slow at. */
class KettuNativeModule : Module() {
  private val sockets = ConcurrentHashMap<Int, TcpSocket>()

  override fun definition() = ModuleDefinition {
    Name("KettuNative")

    /** The page that draws diagrams, among the app's own files. */
    Function("painter") { "file:///android_asset/Render/paint.html" }

    /** What a test run started the app with. */
    Function("launched") { name: String -> appContext.currentActivity?.intent?.getStringExtra(name) }

    View(GlassSource::class) {}
    View(Glass::class) {
      Prop("radius") { view: Glass, value: Float -> view.radius = value }
      Prop("blur") { view: Glass, value: Float -> view.blur = value }
      Prop("veil") { view: Glass, value: Float -> view.veil = value }
      Prop("dark") { view: Glass, value: Boolean -> view.dark = value }
      Prop("flat") { view: Glass, value: Boolean -> view.flat = value }
      Prop("edge") { view: Glass, value: Boolean -> view.edge = value }
      Prop("base") { view: Glass, value: Color -> view.base = value.toArgb() }
    }

    Events("tcp")

    Function("tcpOpen") { id: Int, host: String, port: Int ->
      if (port !in 1..0xffff) return@Function false
      val socket = TcpSocket(host, port) { event ->
        if (event == "closed") sockets.remove(id)
        sendEvent("tcp", mapOf("id" to id, "event" to event))
      }
      sockets[id] = socket
      socket.start()
      true
    }
    Function("tcpSend") { id: Int, message: ByteArray -> sockets[id]?.send(message) }
    Function("tcpTake") { id: Int -> sockets[id]?.take() ?: ByteArray(0) }
    Function("tcpBuffered") { id: Int -> sockets[id]?.buffered ?: 0 }
    Function("tcpClose") { id: Int -> sockets[id]?.end() }

    OnDestroy {
      for (socket in sockets.values.toList()) socket.end()
    }

    Function("seal") { key: ByteArray, nonce: ByteArray, ad: ByteArray, plain: ByteArray ->
      aes(Cipher.ENCRYPT_MODE, key, nonce, ad, plain)
    }
    Function("open") { key: ByteArray, nonce: ByteArray, ad: ByteArray, sealed: ByteArray ->
      aes(Cipher.DECRYPT_MODE, key, nonce, ad, sealed)
    }

    Function("deflate") { body: ByteArray -> deflate(body) }
    /** Null as soon as the output passes `limit` bytes. */
    Function("inflate") { body: ByteArray, limit: Int -> inflate(body, limit) }
  }

  private fun aes(mode: Int, key: ByteArray, nonce: ByteArray, ad: ByteArray, input: ByteArray): ByteArray {
    val cipher = Cipher.getInstance("AES/GCM/NoPadding")
    cipher.init(mode, SecretKeySpec(key, "AES"), GCMParameterSpec(128, nonce))
    if (ad.isNotEmpty()) cipher.updateAAD(ad)
    return cipher.doFinal(input)
  }

  private fun deflate(body: ByteArray): ByteArray {
    val deflater = Deflater(6, true)
    try {
      deflater.setInput(body)
      deflater.finish()
      val out = ByteArrayOutputStream(body.size / 4 + 64)
      val chunk = ByteArray(CHUNK)
      while (!deflater.finished()) out.write(chunk, 0, deflater.deflate(chunk))
      return out.toByteArray()
    } finally {
      deflater.end()
    }
  }

  private fun inflate(body: ByteArray, limit: Int): ByteArray? {
    val inflater = Inflater(true)
    try {
      inflater.setInput(body)
      val out = ByteArrayOutputStream(minOf(limit.toLong(), body.size * 5L).toInt().coerceAtLeast(64))
      val chunk = ByteArray(CHUNK)
      while (!inflater.finished()) {
        val count = inflater.inflate(chunk)
        out.write(chunk, 0, count)
        if (out.size() > limit) return null
        if (count == 0 && !inflater.finished()) throw ChannelFailure("The message ends early")
      }
      return out.toByteArray()
    } finally {
      inflater.end()
    }
  }

  private companion object {
    const val CHUNK = 64 * 1024
  }
}
