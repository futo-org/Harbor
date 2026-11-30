package org.futo.harbor.videotranscoding

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.PorterDuff
import android.graphics.Rect
import android.view.Surface

/**
 * Draws decoded frames into a `MediaCodec` input surface. `drawColor(BLACK, SRC)` covers the whole
 * surface, flattens transparent pixels onto black, and avoids blending with stale pixels.
 */
class EncoderSurfaceCanvas(
  private val surface: Surface,
  private val width: Int,
  private val height: Int,
) {
  private val outputRect = Rect(0, 0, width, height)
  private val paint = Paint().apply { isFilterBitmap = true }

  fun draw(bitmap: Bitmap) {
    val canvas = try {
      surface.lockHardwareCanvas()
    } catch (error: IllegalStateException) {
      throw unsupported("This device can't draw to the encoder's surface.", error)
    }
    try {
      canvas.drawColor(Color.BLACK, PorterDuff.Mode.SRC)
      canvas.drawBitmap(bitmap, null, outputRect, paint)
    } finally {
      surface.unlockCanvasAndPost(canvas)
    }
  }

  /** Composites [bitmap] onto an opaque black output-sized bitmap for the PNG thumbnail. */
  fun thumbnail(bitmap: Bitmap): Bitmap {
    val thumbnail = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(thumbnail)
    canvas.drawColor(Color.BLACK)
    canvas.drawBitmap(bitmap, null, outputRect, paint)
    return thumbnail
  }
}
