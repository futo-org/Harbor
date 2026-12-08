package org.futo.harbor.videotranscoding

import android.graphics.Bitmap
import com.bumptech.glide.gifdecoder.GifDecoder
import com.bumptech.glide.gifdecoder.GifHeaderParser
import com.bumptech.glide.gifdecoder.StandardGifDecoder
import java.io.File
import java.io.RandomAccessFile
import java.nio.channels.FileChannel

/** One output frame, positioned in time by the TypeScript schedule. */
data class ScheduledFrame(
  val sourceFrameIndex: Int,
  val timestampUs: Long,
  val durationUs: Long,
)

/**
 * Decodes GIF frames sequentially with Glide's decoder, invoking the callback for each requested
 * source frame. Partial frames depend on all earlier frames, so every source frame up to the last
 * requested one is advanced and composited.
 */
class GifFrameDecoder private constructor(
  private val file: RandomAccessFile,
  private val decoder: StandardGifDecoder,
) : AutoCloseable {
  val frameCount: Int
    get() = decoder.frameCount

  fun forEachScheduledFrame(
    frames: List<ScheduledFrame>,
    onFrame: (Bitmap) -> Unit,
  ) {
    if (frames.isEmpty()) {
      throw encodeFailed("No frames to encode.")
    }

    var previousSourceIndex = -1
    var previousTimestampUs = -1L
    for (frame in frames) {
      if (frame.sourceFrameIndex < 0 || frame.sourceFrameIndex >= frameCount) {
        throw encodeFailed(
          "Frame index ${frame.sourceFrameIndex} is outside the GIF's $frameCount frames.",
        )
      }
      if (frame.sourceFrameIndex <= previousSourceIndex) {
        throw encodeFailed("Frame source indices must be strictly increasing.")
      }
      if (frame.timestampUs < 0 || frame.timestampUs <= previousTimestampUs) {
        throw encodeFailed("Frame timestamps must be non-negative and strictly increasing.")
      }
      if (frame.durationUs <= 0) {
        throw encodeFailed("Frame durations must be positive.")
      }
      previousSourceIndex = frame.sourceFrameIndex
      previousTimestampUs = frame.timestampUs
    }

    val lastSourceIndex = frames.last().sourceFrameIndex
    decoder.resetFrameIndex()
    var nextScheduled = 0
    for (index in 0..lastSourceIndex) {
      // Advance through every frame: partial GIF frames composite onto earlier frames.
      decoder.advance()
      val bitmap = decoder.getNextFrame()
        ?: throw decodeFailed("Couldn't decode GIF frame $index.")
      try {
        if (index == frames[nextScheduled].sourceFrameIndex) {
          onFrame(bitmap)
          nextScheduled += 1
        }
      } finally {
        bitmap.recycle()
      }
    }
    if (nextScheduled != frames.size) {
      throw decodeFailed("Couldn't decode every scheduled GIF frame.")
    }
  }

  override fun close() {
    try {
      decoder.clear()
    } finally {
      file.close()
    }
  }

  companion object {
    fun open(file: File): GifFrameDecoder {
      if (!file.isFile) {
        throw decodeFailed("Couldn't read ${file.name}.")
      }
      val randomAccess = try {
        RandomAccessFile(file, "r")
      } catch (error: Exception) {
        throw decodeFailed("Couldn't read ${file.name}.", error)
      }
      try {
        val channel = randomAccess.channel
        val size = channel.size()
        if (size <= 0L) {
          throw decodeFailed("The GIF has no frames.")
        }
        val buffer = channel.map(FileChannel.MapMode.READ_ONLY, 0, size)
        val header = GifHeaderParser().setData(buffer).parseHeader()
        if (header.status != GifDecoder.STATUS_OK) {
          throw decodeFailed("The GIF header couldn't be decoded.")
        }
        if (header.width <= 0 || header.height <= 0) {
          throw decodeFailed("The GIF has no pixels.")
        }
        val decoder = StandardGifDecoder(DecoderBitmapProvider(), header, buffer)
        decoder.setDefaultBitmapConfig(Bitmap.Config.ARGB_8888)
        return GifFrameDecoder(randomAccess, decoder)
      } catch (error: TranscodeException) {
        randomAccess.close()
        throw error
      } catch (error: Exception) {
        randomAccess.close()
        throw decodeFailed("The GIF couldn't be decoded.", error)
      }
    }
  }

  private class DecoderBitmapProvider : GifDecoder.BitmapProvider {
    override fun obtain(width: Int, height: Int, config: Bitmap.Config): Bitmap =
      Bitmap.createBitmap(width, height, config)

    override fun release(bitmap: Bitmap) {
      bitmap.recycle()
    }

    override fun obtainByteArray(size: Int): ByteArray = ByteArray(size)

    override fun release(bytes: ByteArray) = Unit

    override fun obtainIntArray(size: Int): IntArray = IntArray(size)

    override fun release(array: IntArray) = Unit
  }
}
