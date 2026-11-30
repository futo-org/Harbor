package org.futo.harbor.videotranscoding

import java.nio.ByteBuffer
import java.nio.charset.StandardCharsets

/** Frame geometry and timing read from a GIF's headers. */
data class SourceFrameInfo(
  val left: Int,
  val top: Int,
  val width: Int,
  val height: Int,
  val delayMs: Int,
)

/** Canvas dimensions, file size, and per-frame metadata for a GIF. */
data class SourceHeader(
  val byteSize: Long,
  val canvasWidth: Int,
  val canvasHeight: Int,
  val frames: List<SourceFrameInfo>,
)

/** A direct port of the web backend's `parseGifHeader` (src/web/gifHeader.ts). */
object GifHeaderReader {
  /** Begins a new frame of the GIF. */
  private const val IMAGE_DESCRIPTOR = 0x2c

  /** Begins an extension block. */
  private const val EXTENSION_INTRODUCER = 0x21

  /** Begins a Graphic Control block, which may be inserted before a frame to affect its delay. */
  private const val GRAPHIC_CONTROL_LABEL = 0xf9

  /** Ends the GIF file. */
  private const val TRAILER = 0x3b

  fun parse(bytes: ByteArray, maxSourceFrames: Int): SourceHeader =
    parse(ByteBuffer.wrap(bytes), maxSourceFrames)

  fun parse(buffer: ByteBuffer, maxSourceFrames: Int): SourceHeader {
    val cursor = Cursor(buffer)
    val signature = String(cursor.bytes(6), StandardCharsets.US_ASCII)
    if (signature != "GIF87a" && signature != "GIF89a") {
      throw decodeFailed("The file is not a GIF.")
    }

    val canvasWidth = cursor.u16()
    val canvasHeight = cursor.u16()
    val screenFlags = cursor.u8()

    cursor.skip(2)
    skipColorTable(cursor, screenFlags)

    val frames = mutableListOf<SourceFrameInfo>()
    var pendingDelayMs = 0

    try {
      while (!cursor.atEnd) {
        val introducer = cursor.u8()
        when (introducer) {
          TRAILER -> break
          EXTENSION_INTRODUCER -> {
            val label = cursor.u8()
            if (label == GRAPHIC_CONTROL_LABEL) {
              pendingDelayMs = readGraphicControlDelayMs(cursor)
            }
            skipSubBlocks(cursor)
          }
          IMAGE_DESCRIPTOR -> {
            val left = cursor.u16()
            val top = cursor.u16()
            val width = cursor.u16()
            val height = cursor.u16()
            val imageFlags = cursor.u8()

            skipColorTable(cursor, imageFlags)
            cursor.skip(1) // LZW minimum code size
            skipSubBlocks(cursor)

            if (frames.size >= maxSourceFrames) {
              throw sourceTooManyFrames(maxSourceFrames)
            }

            frames += SourceFrameInfo(
              left = left,
              top = top,
              width = width,
              height = height,
              delayMs = pendingDelayMs,
            )
            pendingDelayMs = 0
          }
          else -> throw decodeFailed(
            "Unknown GIF block 0x${introducer.toString(16)} at byte ${cursor.position - 1}.",
          )
        }
      }
    } catch (_: TruncatedGifException) {
      // Accept truncation after at least one frame, matching the web parser.
    }

    if (frames.isEmpty()) {
      throw decodeFailed("The GIF has no frames.")
    }
    return SourceHeader(
      byteSize = buffer.limit().toLong(),
      canvasWidth = canvasWidth,
      canvasHeight = canvasHeight,
      frames = frames,
    )
  }

  /** Checks whether the GIF colour table exists and skips it. */
  private fun skipColorTable(cursor: Cursor, flags: Int) {
    if ((flags and 0x80) != 0) {
      cursor.skip(3 shl ((flags and 0x07) + 1))
    }
  }

  /** Reads a Graphic Control extension's first sub-block and returns its delay in ms. */
  private fun readGraphicControlDelayMs(cursor: Cursor): Int {
    val size = cursor.u8()
    if (size < 4) {
      cursor.skip(size)
      return 0
    }

    cursor.skip(1)
    val delayCentiseconds = cursor.u16()
    cursor.skip(size - 3)
    return delayCentiseconds * 10
  }

  /**
   * Keeps reading the first byte of each sub-block (which should be its size), and skipping, until
   * a size of zero marks the end of the sub-blocks.
   */
  private fun skipSubBlocks(cursor: Cursor) {
    var size = cursor.u8()
    while (size != 0) {
      cursor.skip(size)
      size = cursor.u8()
    }
  }

  private class TruncatedGifException : TranscodeException(
    TranscodeErrorCode.DECODE_FAILED,
    "The file ended unexpectedly.",
  )

  private class Cursor(private val data: ByteBuffer) {
    var position = 0
      private set

    val atEnd: Boolean
      get() = position >= data.limit()

    fun u8(): Int {
      check(1)
      return data.get(position++).toInt() and 0xff
    }

    fun u16(): Int {
      check(2)
      val low = data.get(position).toInt() and 0xff
      val high = data.get(position + 1).toInt() and 0xff
      position += 2
      return low or (high shl 8)
    }

    fun bytes(length: Int): ByteArray {
      check(length)
      val result = ByteArray(length)
      for (index in 0 until length) {
        result[index] = data.get(position + index)
      }
      position += length
      return result
    }

    /** Skipping past the end of the file fails on the next read, like the web `GifCursor`. */
    fun skip(length: Int) {
      position += length
    }

    private fun check(length: Int) {
      if (position + length > data.limit()) {
        throw TruncatedGifException()
      }
    }
  }
}
