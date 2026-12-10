package org.futo.harbor.videotranscoding

import android.net.Uri
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import expo.modules.kotlin.types.OptimizedRecord
import java.io.File
import java.util.concurrent.Executors
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.asCoroutineDispatcher
import kotlinx.coroutines.cancel

/** JS-facing limits used by the header pass. */
@OptimizedRecord
class SourceLimitsRecord : Record {
  @Field var maxSourceBytes: Double = 0.0
  @Field var maxSourceFrames: Double = 0.0
}

/** JS-facing frame metadata returned by `readHeader`. */
@OptimizedRecord
class SourceFrameInfoRecord : Record {
  @Field var left: Int = 0
  @Field var top: Int = 0
  @Field var width: Int = 0
  @Field var height: Int = 0
  @Field var delayMs: Int = 0
}

/** JS-facing header returned by `readHeader`. */
@OptimizedRecord
class SourceHeaderRecord : Record {
  @Field var byteSize: Double = 0.0
  @Field var canvasWidth: Int = 0
  @Field var canvasHeight: Int = 0
  @Field var frames: List<SourceFrameInfoRecord> = emptyList()
}

/** JS-facing scheduled frame passed to `encode`. */
@OptimizedRecord
class ScheduledFrameRecord : Record {
  @Field var sourceFrameIndex: Double = 0.0
  @Field var timestampMicroseconds: Double = 0.0
  @Field var durationMicroseconds: Double = 0.0
}

/** JS-facing encode request. */
@OptimizedRecord
class EncodeRequestRecord : Record {
  @Field var uri: String = ""
  @Field var outputWidth: Double = 0.0
  @Field var outputHeight: Double = 0.0
  @Field var bitrate: Double = 0.0
  @Field var frames: List<ScheduledFrameRecord> = emptyList()
}

/** JS-facing encode result. */
@OptimizedRecord
class EncodeResultRecord : Record {
  @Field var uri: String = ""
  @Field var thumbnailUri: String = ""
  @Field var byteSize: Double = 0.0
}

class VideoTranscodingModule : Module() {
  private val encodeExecutor = Executors.newSingleThreadExecutor { runnable ->
    Thread(runnable, "video-transcoding")
  }
  private val encodeScope = CoroutineScope(
    encodeExecutor.asCoroutineDispatcher() + SupervisorJob(),
  )

  override fun definition() = ModuleDefinition {
    Name("HarborVideoTranscoding")

    AsyncFunction("readHeader") { uri: String, limits: SourceLimitsRecord ->
      val context = appContext.reactContext
        ?: throw decodeFailed("No Android context is available.")
      val maxSourceBytes = limits.maxSourceBytes.toLong()
      InputFile.withOpen(context, uri, maxSourceBytes) { input ->
        GifHeaderReader.parse(
          input.readAllBytes(maxSourceBytes),
          limits.maxSourceFrames.toInt(),
        ).toRecord()
      }
    }

    AsyncFunction("encode") { request: EncodeRequestRecord ->
      val context = appContext.reactContext
        ?: throw encodeFailed("No Android context is available.")
      if (request.uri.isBlank()) {
        throw encodeFailed("The request has no source URI.")
      }
      val frames = request.frames.map { frame ->
        ScheduledFrame(
          sourceFrameIndex = frame.sourceFrameIndex.toInt(),
          timestampUs = frame.timestampMicroseconds.toLong(),
          durationUs = frame.durationMicroseconds.toLong(),
        )
      }
      InputFile.withOpen(context, request.uri, Long.MAX_VALUE) { input ->
        H264Mp4Encoder.encode(
          outputDirectory = File(context.cacheDir, "video-transcoding"),
          sourceFile = input.file,
          outputWidth = request.outputWidth.toInt(),
          outputHeight = request.outputHeight.toInt(),
          bitrate = request.bitrate.toInt(),
          frames = frames,
        ).toRecord()
      }
    }.runOnQueue(encodeScope)

    OnDestroy {
      encodeScope.cancel()
      encodeExecutor.shutdown()
    }
  }
}

private fun SourceHeader.toRecord(): SourceHeaderRecord {
  val header = this
  return SourceHeaderRecord().apply {
    byteSize = header.byteSize.toDouble()
    canvasWidth = header.canvasWidth
    canvasHeight = header.canvasHeight
    frames = header.frames.map { frame ->
      SourceFrameInfoRecord().apply {
        left = frame.left
        top = frame.top
        width = frame.width
        height = frame.height
        delayMs = frame.delayMs
      }
    }
  }
}

private fun EncodeResult.toRecord(): EncodeResultRecord {
  val result = this
  return EncodeResultRecord().apply {
    uri = Uri.fromFile(result.file).toString()
    thumbnailUri = Uri.fromFile(result.thumbnailFile).toString()
    byteSize = result.byteSize.toDouble()
  }
}
