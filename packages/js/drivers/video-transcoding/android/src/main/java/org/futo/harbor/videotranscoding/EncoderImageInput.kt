package org.futo.harbor.videotranscoding

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.PixelFormat
import android.graphics.PorterDuff
import android.graphics.Rect
import android.media.ImageWriter
import android.os.Build
import android.view.Surface
import java.nio.ByteBuffer

/**
 * Feeds frames into a `MediaCodec` input surface through an [ImageWriter].
 *
 * Each frame is composited on the CPU into an opaque RGBA bitmap: `drawColor(BLACK, SRC)` covers
 * the whole frame and flattens transparent pixels onto black, then the source is scaled over it.
 * The encoder converts RGB to YUV.
 *
 * `ImageWriter.queueInputImage` hands the buffer to the encoder before it returns and carries an
 * explicit timestamp. Drawing with `lockHardwareCanvas` gives neither guarantee: HWUI posts the
 * buffer later from its render thread, so frames can arrive after end-of-stream or replace a frame
 * the encoder hasn't taken yet, and each buffer is stamped with the time it was posted rather than
 * its scheduled time.
 */
class EncoderImageInput private constructor(
  private val writer: ImageWriter,
  private val width: Int,
  private val height: Int,
) : AutoCloseable {
  private val frame = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
  private val canvas = Canvas(frame)
  private val outputRect = Rect(0, 0, width, height)
  private val paint = Paint().apply { isFilterBitmap = true }
  private val pixels = ByteBuffer.allocateDirect(width * height * BYTES_PER_PIXEL)

  /** Composites [bitmap] and queues it to the encoder with presentation time [timestampUs]. */
  fun write(bitmap: Bitmap, timestampUs: Long) {
    composite(bitmap)
    pixels.clear()
    frame.copyPixelsToBuffer(pixels)

    val image = try {
      writer.dequeueInputImage()
    } catch (error: IllegalStateException) {
      throw encodeFailed("The encoder's input surface is no longer available.", error)
    }
    try {
      val plane = image.planes[0]
      if (plane.pixelStride != BYTES_PER_PIXEL) {
        throw unsupported("The encoder's input surface has pixel stride ${plane.pixelStride}.")
      }
      val output = plane.buffer
      val rowBytes = width * BYTES_PER_PIXEL
      for (row in 0 until height) {
        pixels.limit((row + 1) * rowBytes).position(row * rowBytes)
        output.position(row * plane.rowStride)
        output.put(pixels)
      }
      image.timestamp = timestampUs * 1_000
      writer.queueInputImage(image)
    } catch (error: Exception) {
      image.close()
      throw error
    }
  }

  /** Composites [bitmap] onto an opaque black output-sized bitmap for the PNG thumbnail. */
  fun thumbnail(bitmap: Bitmap): Bitmap {
    composite(bitmap)
    return frame.copy(Bitmap.Config.ARGB_8888, false)
      ?: throw encodeFailed("Couldn't copy the thumbnail.")
  }

  /**
   * Disconnects from the encoder's input surface. Call only after the encoder has finished:
   * disconnecting discards any queued frame the encoder hasn't taken yet.
   */
  override fun close() {
    try {
      writer.close()
    } finally {
      frame.recycle()
    }
  }

  private fun composite(bitmap: Bitmap) {
    canvas.drawColor(Color.BLACK, PorterDuff.Mode.SRC)
    canvas.drawBitmap(bitmap, null, outputRect, paint)
  }

  companion object {
    private const val BYTES_PER_PIXEL = 4
    private const val MAX_IMAGES = 2

    /** Whether this Android version can write RGBA frames into an encoder's input surface. */
    val isSupported: Boolean
      get() = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q

    fun open(surface: Surface, width: Int, height: Int): EncoderImageInput {
      // Before API 29, ImageWriter takes the surface's own format, which for encoder input surfaces
      // is an opaque private format the CPU can't write.
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
        throw unsupported("Transcoding requires Android 10 (API 29) or newer.")
      }
      val writer = try {
        ImageWriter.newInstance(surface, MAX_IMAGES, PixelFormat.RGBA_8888)
      } catch (error: Exception) {
        throw unsupported("Couldn't write RGBA frames to the encoder's input surface.", error)
      }
      if (writer.format != PixelFormat.RGBA_8888) {
        val format = Integer.toHexString(writer.format)
        writer.close()
        throw unsupported("The encoder's input surface uses format 0x$format, not RGBA.")
      }
      return EncoderImageInput(writer, width, height)
    }
  }
}
