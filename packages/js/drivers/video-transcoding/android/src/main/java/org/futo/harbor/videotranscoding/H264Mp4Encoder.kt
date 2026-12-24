package org.futo.harbor.videotranscoding

import android.graphics.Bitmap
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaCodecList
import android.media.MediaFormat
import android.media.MediaMuxer
import android.view.Surface
import java.io.File
import java.io.FileOutputStream
import java.nio.ByteBuffer
import java.util.UUID
import kotlin.math.ceil

/** Files produced by [H264Mp4Encoder.encode]. */
data class EncodeResult(
  val file: File,
  val thumbnailFile: File,
  val byteSize: Long,
)

/**
 * Encodes composited GIF frames into an H.264 Constrained Baseline MP4 with no audio, writing each
 * frame into a `MediaCodec` input surface through [EncoderImageInput]. Requires API 29.
 */
object H264Mp4Encoder {
  private const val MIME_TYPE = MediaFormat.MIMETYPE_VIDEO_AVC
  private const val FINISH_TIMEOUT_NS = 30_000_000_000L
  private const val FINISH_POLL_US = 10_000L

  fun encode(
    outputDirectory: File,
    sourceFile: File,
    outputWidth: Int,
    outputHeight: Int,
    bitrate: Int,
    frames: List<ScheduledFrame>,
  ): EncodeResult {
    validateRequest(outputWidth, outputHeight, bitrate, frames)
    if (!EncoderImageInput.isSupported) {
      throw unsupported("Transcoding requires Android 10 (API 29) or newer.")
    }
    if (!outputDirectory.isDirectory && !outputDirectory.mkdirs()) {
      throw encodeFailed("Couldn't create the output directory.")
    }

    val id = UUID.randomUUID().toString()
    val outputFile = File(outputDirectory, "$id.mp4")
    val thumbnailFile = File(outputDirectory, "$id-thumb.png")
    val frameRate = maxFrameRate(frames)
    val requiredLevelIdc = AvcLevel.requiredLevelIdc(
      outputWidth,
      outputHeight,
      frameRate.toDouble(),
    )

    var codec: MediaCodec? = null
    var inputSurface: Surface? = null
    var imageInput: EncoderImageInput? = null
    var muxer: Muxer? = null
    var decoder: GifFrameDecoder? = null
    var succeeded = false

    try {
      val started = startEncoder(
        outputWidth = outputWidth,
        outputHeight = outputHeight,
        bitrate = bitrate,
        frameRate = frameRate,
        requiredLevelIdc = requiredLevelIdc,
      )
      codec = started.codec
      inputSurface = started.surface

      val frameDecoder = GifFrameDecoder.open(sourceFile)
      decoder = frameDecoder
      val muxerRef = Muxer(outputFile, frames)
      muxer = muxerRef
      val input = EncoderImageInput.open(started.surface, outputWidth, outputHeight)
      imageInput = input
      val codecRef = started.codec

      var outputFrameCount = 0
      var sawEndOfStream = false

      fun drain(endOfStream: Boolean) {
        val info = MediaCodec.BufferInfo()
        val deadline = if (endOfStream) System.nanoTime() + FINISH_TIMEOUT_NS else 0L
        while (true) {
          val status = codecRef.dequeueOutputBuffer(
            info,
            if (endOfStream) FINISH_POLL_US else 0L,
          )
          when {
            status == MediaCodec.INFO_TRY_AGAIN_LATER -> {
              if (!endOfStream) {
                return
              }
              if (System.nanoTime() >= deadline) {
                throw encodeFailed("Timed out waiting for the encoder to finish.")
              }
            }
            status == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED -> {
              muxerRef.onFormat(codecRef.outputFormat)
            }
            status >= 0 -> {
              try {
                if ((info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG) != 0) {
                  info.size = 0
                }
                if (info.size > 0) {
                  if (!muxerRef.started) {
                    throw encodeFailed("The encoder produced a frame before its output format.")
                  }
                  if (outputFrameCount >= frames.size) {
                    throw encodeFailed("The encoder produced more frames than requested.")
                  }
                  val buffer = codecRef.getOutputBuffer(status)
                    ?: throw encodeFailed("The encoder returned no output buffer.")
                  buffer.position(info.offset)
                  buffer.limit(info.offset + info.size)
                  muxerRef.write(
                    buffer = buffer,
                    info = info,
                    presentationTimeUs = frames[outputFrameCount].timestampUs,
                  )
                  outputFrameCount += 1
                }
                if ((info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) {
                  sawEndOfStream = true
                  return
                }
              } finally {
                codecRef.releaseOutputBuffer(status, false)
              }
            }
            else -> throw encodeFailed("Unexpected MediaCodec status $status.")
          }
        }
      }

      var frameIndex = 0
      frameDecoder.forEachScheduledFrame(frames) { bitmap ->
        if (frameIndex == 0) {
          writeThumbnail(input.thumbnail(bitmap), thumbnailFile)
        }
        input.write(bitmap, frames[frameIndex].timestampUs)
        frameIndex += 1
        drain(endOfStream = false)
      }

      codecRef.signalEndOfInputStream()
      drain(endOfStream = true)
      if (!sawEndOfStream) {
        throw encodeFailed("The encoder didn't finish.")
      }
      if (outputFrameCount != frames.size) {
        throw encodeFailed(
          "The encoder produced $outputFrameCount frames, expected ${frames.size}.",
        )
      }

      input.close()
      imageInput = null
      muxerRef.finish()
      muxer = null
      releaseCodec(codecRef, started.surface)
      codec = null
      inputSurface = null

      if (!thumbnailFile.isFile) {
        throw encodeFailed("No thumbnail was written.")
      }
      val byteSize = outputFile.length()
      if (byteSize <= 0L) {
        throw encodeFailed("The encoder produced an empty video.")
      }
      succeeded = true
      return EncodeResult(
        file = outputFile,
        thumbnailFile = thumbnailFile,
        byteSize = byteSize,
      )
    } catch (error: TranscodeException) {
      throw error
    } catch (error: Exception) {
      throw encodeFailed("Encoding failed.", error)
    } finally {
      if (succeeded) {
        try {
          decoder?.close()
        } catch (_: Exception) {
        }
      } else {
        try {
          decoder?.close()
        } catch (_: Exception) {
        }
        try {
          muxer?.discard()
        } catch (_: Exception) {
        }
        try {
          imageInput?.close()
        } catch (_: Exception) {
        }
        try {
          inputSurface?.release()
        } catch (_: Exception) {
        }
        codec?.let {
          try {
            it.stop()
          } catch (_: Exception) {
          }
          try {
            it.release()
          } catch (_: Exception) {
          }
        }
        outputFile.delete()
        thumbnailFile.delete()
      }
    }
  }

  private fun validateRequest(
    width: Int,
    height: Int,
    bitrate: Int,
    frames: List<ScheduledFrame>,
  ) {
    if (width <= 0 || height <= 0) {
      throw encodeFailed("The output dimensions must be positive.")
    }
    if (width % 2 != 0 || height % 2 != 0) {
      throw encodeFailed("H.264 requires even output dimensions, got ${width}x$height.")
    }
    if (bitrate <= 0) {
      throw encodeFailed("The bitrate must be positive.")
    }
    if (frames.isEmpty()) {
      throw encodeFailed("No frames to encode.")
    }
  }

  private fun maxFrameRate(frames: List<ScheduledFrame>): Int {
    val shortest = frames.minOf { it.durationUs }
    return if (shortest > 0L) ceil(1_000_000.0 / shortest).toInt() else 30
  }

  private data class EncoderCandidate(
    val info: MediaCodecInfo,
    val capabilities: MediaCodecInfo.CodecCapabilities,
  )

  private data class StartedEncoder(
    val codec: MediaCodec,
    val surface: Surface,
  )

  private fun startEncoder(
    outputWidth: Int,
    outputHeight: Int,
    bitrate: Int,
    frameRate: Int,
    requiredLevelIdc: Int,
  ): StartedEncoder {
    val requiredCodecLevel = AvcLevel.codecLevelConstant(requiredLevelIdc)
    val candidates = MediaCodecList(MediaCodecList.REGULAR_CODECS).codecInfos.mapNotNull { info ->
      if (!info.isEncoder) {
        return@mapNotNull null
      }
      if (info.supportedTypes.none { it.equals(MIME_TYPE, ignoreCase = true) }) {
        return@mapNotNull null
      }
      val capabilities = try {
        info.getCapabilitiesForType(MIME_TYPE)
      } catch (_: Exception) {
        return@mapNotNull null
      }
      if (!capabilities.colorFormats.contains(
          MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface,
        )
      ) {
        return@mapNotNull null
      }
      val videoCapabilities = capabilities.videoCapabilities ?: return@mapNotNull null
      val sizeSupported = try {
        videoCapabilities.isSizeSupported(outputWidth, outputHeight)
      } catch (_: Exception) {
        false
      }
      if (!sizeSupported) {
        return@mapNotNull null
      }
      val profileLevels = capabilities.profileLevels ?: return@mapNotNull null
      val supportsProfile = profileLevels.any {
        it.profile == MediaCodecInfo.CodecProfileLevel.AVCProfileConstrainedBaseline &&
          it.level >= requiredCodecLevel
      }
      if (!supportsProfile) {
        return@mapNotNull null
      }
      EncoderCandidate(info, capabilities)
    }
    if (candidates.isEmpty()) {
      throw unsupported(
        "No H.264 Constrained Baseline encoder supports ${outputWidth}x$outputHeight.",
      )
    }

    var lastError: Exception? = null
    for (candidate in candidates) {
      var codec: MediaCodec? = null
      var surface: Surface? = null
      try {
        val created = MediaCodec.createByCodecName(candidate.info.name)
        codec = created
        created.configure(
          createFormat(
            candidate = candidate,
            width = outputWidth,
            height = outputHeight,
            bitrate = bitrate,
            frameRate = frameRate,
            levelIdc = requiredLevelIdc,
          ),
          null,
          null,
          MediaCodec.CONFIGURE_FLAG_ENCODE,
        )
        val createdSurface = created.createInputSurface()
        surface = createdSurface
        created.start()
        return StartedEncoder(created, createdSurface)
      } catch (error: Exception) {
        lastError = error
        try {
          surface?.release()
        } catch (_: Exception) {
        }
        try {
          codec?.stop()
        } catch (_: Exception) {
        }
        try {
          codec?.release()
        } catch (_: Exception) {
        }
      }
    }
    throw unsupported(
      "No usable H.264 Constrained Baseline encoder at ${outputWidth}x$outputHeight.",
      lastError,
    )
  }

  private fun createFormat(
    candidate: EncoderCandidate,
    width: Int,
    height: Int,
    bitrate: Int,
    frameRate: Int,
    levelIdc: Int,
  ): MediaFormat {
    val format = MediaFormat.createVideoFormat(MIME_TYPE, width, height).apply {
      setInteger(
        MediaFormat.KEY_COLOR_FORMAT,
        MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface,
      )
      setInteger(MediaFormat.KEY_BIT_RATE, bitrate)
      setInteger(MediaFormat.KEY_FRAME_RATE, frameRate)
      setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 2)
      setInteger(
        MediaFormat.KEY_PROFILE,
        MediaCodecInfo.CodecProfileLevel.AVCProfileConstrainedBaseline,
      )
      setInteger(MediaFormat.KEY_LEVEL, AvcLevel.codecLevelConstant(levelIdc))
    }
    val supportsVbr = candidate.capabilities.encoderCapabilities
      ?.isBitrateModeSupported(MediaCodecInfo.EncoderCapabilities.BITRATE_MODE_VBR) == true
    if (supportsVbr) {
      format.setInteger(
        MediaFormat.KEY_BITRATE_MODE,
        MediaCodecInfo.EncoderCapabilities.BITRATE_MODE_VBR,
      )
    }
    return format
  }

  private fun releaseCodec(codec: MediaCodec, surface: Surface) {
    try {
      try {
        codec.stop()
      } finally {
        codec.release()
      }
    } finally {
      surface.release()
    }
  }

  private fun writeThumbnail(bitmap: Bitmap, file: File) {
    try {
      FileOutputStream(file).use { output ->
        if (!bitmap.compress(Bitmap.CompressFormat.PNG, 100, output)) {
          throw encodeFailed("Couldn't write the thumbnail.")
        }
      }
    } finally {
      bitmap.recycle()
    }
  }

  /**
   * Wraps `MediaMuxer`. Output timestamps come from the TypeScript schedule. [EncoderImageInput]
   * already gives the encoder those timestamps, but taking them from the schedule keeps the MP4
   * exact even if an encoder adjusts them; Constrained Baseline has no B-frames, so encoder output
   * order matches input order.
   */
  private class Muxer(
    outputFile: File,
    private val scheduled: List<ScheduledFrame>,
  ) {
    private val muxer = MediaMuxer(
      outputFile.absolutePath,
      MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4,
    )
    private var trackIndex = -1
    private var closed = false
    private var writtenFrames = 0

    var started = false
      private set

    fun onFormat(format: MediaFormat) {
      if (closed) {
        throw encodeFailed("The muxer is already closed.")
      }
      if (started) {
        throw encodeFailed("The encoder changed its output format after muxing started.")
      }
      trackIndex = muxer.addTrack(format)
      if (trackIndex < 0) {
        throw encodeFailed("The muxer couldn't add the video track.")
      }
      muxer.start()
      started = true
    }

    fun write(
      buffer: ByteBuffer,
      info: MediaCodec.BufferInfo,
      presentationTimeUs: Long,
    ) {
      if (!started) {
        throw encodeFailed("The muxer has no output track.")
      }
      if (writtenFrames >= scheduled.size) {
        throw encodeFailed("The encoder produced more frames than requested.")
      }
      info.presentationTimeUs = presentationTimeUs
      muxer.writeSampleData(trackIndex, buffer, info)
      writtenFrames += 1
    }

    fun finish() {
      if (closed) {
        return
      }
      closed = true
      try {
        if (started) {
          writeEndOfStream()
          muxer.stop()
          started = false
        }
      } finally {
        muxer.release()
      }
    }

    fun discard() {
      if (closed) {
        return
      }
      closed = true
      try {
        if (started) {
          muxer.stop()
          started = false
        }
      } catch (_: Exception) {
      } finally {
        muxer.release()
      }
    }

    /**
     * Ends the track where the last scheduled frame ends. Without it `MediaMuxer` gives the last
     * frame the duration of the one before it, and a single frame none at all.
     */
    private fun writeEndOfStream() {
      val last = scheduled.last()
      val info = MediaCodec.BufferInfo()
      info.set(0, 0, last.timestampUs + last.durationUs, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
      muxer.writeSampleData(trackIndex, ByteBuffer.allocate(0), info)
    }
  }
}
