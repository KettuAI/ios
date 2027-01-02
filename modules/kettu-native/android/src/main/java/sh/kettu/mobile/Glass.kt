package sh.kettu.mobile

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RenderEffect
import android.graphics.RenderNode
import android.graphics.RuntimeShader
import android.graphics.Shader
import android.os.Build
import android.util.Log
import android.view.View
import android.view.ViewParent
import android.view.ViewTreeObserver
import androidx.annotation.RequiresApi
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.views.ExpoView

private val BLURS = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
private val BENDS = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU

/** The sources and glasses on screen, so that each glass finds the page it lies on. */
private object Panes {
  val sources = LinkedHashSet<GlassSource>()
  val glasses = LinkedHashSet<Glass>()

  private fun chain(view: View): List<ViewParent> = generateSequence(view.parent) { it.parent }.toList()

  /** The closest page beside the glass; of several that are as close, the one that holds the others. */
  fun under(glass: Glass): GlassSource? {
    val above = chain(glass)
    return sources.filter { it.isShown && it !in above }
      .mapNotNull { source ->
        val own = chain(source)
        val met = own.indexOfFirst { it in above }
        if (met < 0) null else Triple(source, above.indexOf(own[met]), met)
      }
      .minWithOrNull(compareBy({ it.second }, { it.third }))?.first
  }
}

/** What glass can be laid over: it draws as it always does, and keeps the drawing for the glass to use. */
class GlassSource(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  internal val drawing: RenderNode? = if (BLURS) RenderNode("KettuGlassSource") else null

  /** React Native places the children. The layout this inherits from would line them up instead. */
  override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) = Unit

  override fun dispatchDraw(canvas: Canvas) {
    val node = drawing
    if (node == null || !canvas.isHardwareAccelerated || width == 0 || height == 0) return super.dispatchDraw(canvas)
    node.setPosition(0, 0, width, height)
    val into = node.beginRecording(width, height)
    try {
      super.dispatchDraw(into)
    } finally {
      node.endRecording()
    }
    canvas.drawRenderNode(node)
  }

  override fun onDescendantInvalidated(child: View, target: View) {
    super.onDescendantInvalidated(child, target)
    for (glass in Panes.glasses) if (glass.source === this) glass.invalidate()
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    Panes.sources += this
  }

  override fun onDetachedFromWindow() {
    Panes.sources -= this
    super.onDetachedFromWindow()
  }
}

/**
 * A pane that shows the page under it blurred, and bent along its rim. Android 12 blurs without bending,
 * and older ones get a nearly solid pane.
 */
class Glass(context: Context, appContext: AppContext) : ExpoView(context, appContext), ViewTreeObserver.OnPreDrawListener {
  internal var source: GlassSource? = null
  private val density = resources.displayMetrics.density
  private val node: RenderNode? = if (BLURS) RenderNode("KettuGlass") else null
  /** Null too where a phone's own driver will not take it. */
  private val shader: RuntimeShader? = if (BENDS) runCatching { RuntimeShader(LENS) }.onFailure { Log.e("KettuGlass", "No lens", it) }.getOrNull() else null
  private val here = IntArray(2)
  private val there = IntArray(2)
  private var dx = 0
  private var dy = 0
  private var stale = true
  private val shape = Path()

  /** Only out of focus, by `blur`: no pane, no rim and no color over it. */
  var flat = false
    set(value) = change { field = value }
  private val paint = Paint(Paint.ANTI_ALIAS_FLAG)

  var radius = 0f
    set(value) = change { field = value * density }
  var blur = 8f
    set(value) = change { field = value }
  var dark = false
    set(value) = change { field = value }
  /** How much of the page's own colour lies over what shows through, from 0 to 1. */
  var veil = 0.6f
    set(value) = change { field = value }
  var base = Color.WHITE
    set(value) = change { field = value }
  /** Instead of a pane, the soft end of a page under a bar: thick at the top and gone at the bottom. */
  var edge = false
    set(value) = change { field = value }

  init {
    setWillNotDraw(false)
  }

  private inline fun change(set: () -> Unit) {
    set()
    stale = true
    invalidate()
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    Panes.glasses += this
    viewTreeObserver.addOnPreDrawListener(this)
  }

  override fun onDetachedFromWindow() {
    viewTreeObserver.removeOnPreDrawListener(this)
    Panes.glasses -= this
    source = null
    super.onDetachedFromWindow()
  }

  /** Keeps up with a page that comes or goes and with either of the two moving. */
  override fun onPreDraw(): Boolean {
    if (!BLURS || !isShown) return true
    val found = source?.takeIf { it.isAttachedToWindow && it.isShown && it in Panes.sources } ?: Panes.under(this)
    if (found !== source) {
      source = found
      invalidate()
    }
    if (found != null) {
      getLocationInWindow(here)
      found.getLocationInWindow(there)
      if (here[0] - there[0] != dx || here[1] - there[1] != dy) {
        dx = here[0] - there[0]
        dy = here[1] - there[1]
        invalidate()
      }
    }
    return true
  }

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    super.onSizeChanged(w, h, oldw, oldh)
    stale = true
  }

  override fun onDraw(canvas: Canvas) {
    super.onDraw(canvas)
    if (width == 0 || height == 0 || (flat && blur < 0.5f)) return
    val round = minOf(radius, width / 2f, height / 2f)
    val drawing = source?.drawing
    if (BLURS && node != null && drawing != null && canvas.isHardwareAccelerated) pane(canvas, node, drawing, round)
    else if (!flat) plain(canvas, round)
  }

  @RequiresApi(Build.VERSION_CODES.S)
  private fun pane(canvas: Canvas, node: RenderNode, drawing: RenderNode, round: Float) {
    val pad = (24 * density).toInt()
    node.setPosition(0, 0, width + 2 * pad, height + 2 * pad)
    if (stale) {
      stale = false
      val soft = RenderEffect.createBlurEffect(blur * density, blur * density, Shader.TileMode.CLAMP)
      node.setRenderEffect(if (BENDS && shader != null && !flat) bent(shader, soft, pad.toFloat(), round) else soft)
    }
    val into = node.beginRecording()
    into.drawColor(base)
    into.translate((pad - dx).toFloat(), (pad - dy).toFloat())
    into.drawRenderNode(drawing)
    node.endRecording()
    canvas.save()
    if (flat) canvas.clipRect(0, 0, width, height) else if (shader == null) canvas.clipPath(outline(round))
    canvas.translate(-pad.toFloat(), -pad.toFloat())
    canvas.drawRenderNode(node)
    canvas.restore()
    if (shader == null && !flat) cover(canvas, round, veil)
  }

  @RequiresApi(Build.VERSION_CODES.TIRAMISU)
  private fun bent(lens: RuntimeShader, soft: RenderEffect, pad: Float, round: Float): RenderEffect {
    lens.setFloatUniform("size", width.toFloat(), height.toFloat())
    lens.setFloatUniform("pad", pad)
    lens.setFloatUniform("corner", round)
    lens.setFloatUniform("px", density)
    lens.setFloatUniform("veil", veil)
    lens.setFloatUniform("dark", if (dark) 1f else 0f)
    lens.setFloatUniform("edge", if (edge) 1f else 0f)
    lens.setColorUniform("base", base)
    return RenderEffect.createChainEffect(RenderEffect.createRuntimeShaderEffect(lens, "page"), soft)
  }

  private fun outline(round: Float): Path = shape.apply {
    reset()
    addRoundRect(0f, 0f, width.toFloat(), height.toFloat(), round, round, Path.Direction.CW)
  }

  private fun plain(canvas: Canvas, round: Float) = cover(canvas, round, 0.96f)

  private fun cover(canvas: Canvas, round: Float, alpha: Float) {
    paint.style = Paint.Style.FILL
    if (edge) {
      paint.shader = LinearGradient(0f, height * 0.45f, 0f, height.toFloat(), base, base and 0xFFFFFF, Shader.TileMode.CLAMP)
      canvas.drawRect(0f, 0f, width.toFloat(), height.toFloat(), paint)
      paint.shader = null
      return
    }
    paint.color = (base and 0xFFFFFF) or ((alpha * 255).toInt() shl 24)
    canvas.drawPath(outline(round), paint)
    paint.style = Paint.Style.STROKE
    paint.strokeWidth = density * 0.7f
    paint.color = if (dark) 0x2EFFFFFF else 0x1F000000
    canvas.drawPath(shape, paint)
  }

  private companion object {
    const val LENS = """
      uniform shader page;
      uniform float2 size;
      uniform float pad;
      uniform float corner;
      uniform float px;
      uniform float veil;
      uniform float dark;
      uniform float edge;
      layout(color) uniform half4 base;

      half4 main(float2 at) {
        float2 middle = size * 0.5;
        float2 p = at - pad - middle;
        if (edge > 0.5) {
          float y = clamp((at.y - pad) / size.y, 0.0, 1.0);
          half4 under = page.eval(at);
          half thick = half(1.0 - smoothstep(0.66, 1.0, y));
          under.rgb = mix(under.rgb, base.rgb, half(0.60) + half(0.26) * thick);
          return under * thick;
        }
        float2 q = abs(p) - middle + corner;
        float away = min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - corner;
        if (away > px) return half4(0.0);
        float2 out_ = q.x > 0.0 && q.y > 0.0 ? normalize(q) : (q.x > q.y ? float2(1.0, 0.0) : float2(0.0, 1.0));
        out_ *= float2(p.x < 0.0 ? -1.0 : 1.0, p.y < 0.0 ? -1.0 : 1.0);
        float deep = min(14.0 * px, min(middle.x, middle.y));
        float rim = clamp(1.0 + away / deep, 0.0, 1.0);
        float bow = 1.0 - sqrt(max(0.0, 1.0 - rim * rim));
        half4 c = page.eval(at - out_ * bow * deep * 1.1);
        half grey = dot(c.rgb, half3(0.2126, 0.7152, 0.0722));
        c.rgb = clamp(mix(half3(grey), c.rgb, 1.5), 0.0, 1.0);
        c.rgb = mix(c.rgb, base.rgb, half(veil));
        // Light comes from the top left: the rim catches it there and, weaker, across from it.
        float lit = abs(dot(out_, normalize(float2(-0.55, -0.83))));
        float line = smoothstep(-1.4 * px, -0.3 * px, away);
        float glow = rim * rim * rim * 0.10;
        if (dark > 0.5) c.rgb += half3(line * (0.05 + 0.13 * lit) + glow * 0.3);
        else c.rgb = mix(c.rgb, half3(0.0), half(line * (0.20 - 0.09 * lit))) + half3(glow * 0.4) - half3(rim * rim * 0.03);
        return half4(clamp(c.rgb, 0.0, 1.0), 1.0) * half(clamp(0.5 - away, 0.0, 1.0));
      }
    """
  }
}
