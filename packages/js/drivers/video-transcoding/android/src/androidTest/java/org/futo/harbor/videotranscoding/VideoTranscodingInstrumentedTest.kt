package org.futo.harbor.videotranscoding

import android.content.Context
import android.graphics.BitmapFactory
import android.graphics.Color
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMetadataRetriever
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.io.File
import java.nio.ByteBuffer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeFalse
import org.junit.Assume.assumeTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class VideoTranscodingInstrumentedTest {
  private lateinit var context: Context
  private lateinit var directory: File

  @Before
  fun setUp() {
    context = InstrumentationRegistry.getInstrumentation().targetContext
    directory = File(context.cacheDir, "video-transcoding-instrumented").apply {
      deleteRecursively()
      mkdirs()
    }
  }

  @After
  fun tearDown() {
    directory.deleteRecursively()
  }

  @Test
  fun readsTheFixtureHeader() {
    val header = GifHeaderReader.parse(fixtureBytes("four-colors.gif"), 500)

    assertEquals(489L, header.byteSize)
    assertEquals(64, header.canvasWidth)
    assertEquals(48, header.canvasHeight)
    assertEquals(listOf(100, 100, 200, 100), header.frames.map { it.delayMs })
    assertEquals(4, header.frames.size)
  }

  @Test
  fun encodesTheFixtureToAnMp4WithScheduledTimestamps() {
    val result = encodeFixture("four-colors.gif", fourColorFrames())
    assertTrue(result.file.isFile)
    assertTrue(result.thumbnailFile.isFile)

    val extractor = MediaExtractor()
    try {
      extractor.setDataSource(result.file.absolutePath)
      assertEquals(1, extractor.trackCount)

      val format = extractor.getTrackFormat(0)
      assertEquals(MediaFormat.MIMETYPE_VIDEO_AVC, format.getString(MediaFormat.KEY_MIME))
      assertEquals(64, format.getInteger(MediaFormat.KEY_WIDTH))
      assertEquals(48, format.getInteger(MediaFormat.KEY_HEIGHT))
      assertEquals(500_000L, format.getLong(MediaFormat.KEY_DURATION))

      extractor.selectTrack(0)
      assertEquals(
        listOf(0L, 100_000L, 200_000L, 400_000L),
        readSampleTimes(extractor),
      )
    } finally {
      extractor.release()
    }

    val options = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeFile(result.thumbnailFile.absolutePath, options)
    assertEquals(64, options.outWidth)
    assertEquals(48, options.outHeight)

    val thumbnail = BitmapFactory.decodeFile(result.thumbnailFile.absolutePath)
      ?: error("The thumbnail couldn't be decoded.")
    try {
      val pixel = thumbnail.getPixel(thumbnail.width / 2, thumbnail.height / 2)
      assertTrue("Thumbnail should show the red first frame", Color.red(pixel) > 230)
      assertTrue(Color.green(pixel) < 25)
      assertTrue(Color.blue(pixel) < 25)
    } finally {
      thumbnail.recycle()
    }
  }

  @Test
  fun givesASingleFrameItsDuration() {
    val result = encodeFixture("four-colors.gif", listOf(ScheduledFrame(0, 0L, 100_000L)))

    val extractor = MediaExtractor()
    try {
      extractor.setDataSource(result.file.absolutePath)
      assertEquals(100_000L, extractor.getTrackFormat(0).getLong(MediaFormat.KEY_DURATION))
    } finally {
      extractor.release()
    }
  }

  @Test
  fun preservesFrameColors() {
    val result = encodeFixture("four-colors.gif", fourColorFrames())
    val expected = listOf(
      intArrayOf(255, 0, 0),
      intArrayOf(0, 255, 0),
      intArrayOf(0, 0, 255),
      intArrayOf(255, 255, 255),
    )
    val retriever = MediaMetadataRetriever()
    try {
      retriever.setDataSource(result.file.absolutePath)
      fourColorFrames().forEachIndexed { index, frame ->
        val bitmap = retriever.getFrameAtTime(
          frame.timestampUs,
          MediaMetadataRetriever.OPTION_CLOSEST,
        ) ?: error("The video has no frame at ${frame.timestampUs}us.")
        try {
          val pixel = bitmap.getPixel(bitmap.width / 2, bitmap.height / 2)
          val actual = intArrayOf(Color.red(pixel), Color.green(pixel), Color.blue(pixel))
          for (channel in 0..2) {
            assertTrue(
              "Frame $index is $actual, expected near ${expected[index]}",
              kotlin.math.abs(actual[channel] - expected[index][channel]) < 24,
            )
          }
        } finally {
          bitmap.recycle()
        }
      }
    } finally {
      retriever.release()
    }
  }

  @Test
  fun flattensTransparentPixelsToBlack() {
    val result = encodeFixture("transparent.gif", transparentFrames())
    val retriever = MediaMetadataRetriever()
    try {
      retriever.setDataSource(result.file.absolutePath)
      val frame = retriever.getFrameAtTime(
        0,
        MediaMetadataRetriever.OPTION_CLOSEST_SYNC,
      ) ?: error("The video has no first frame.")
      try {
        assertNearBlack(frame.getPixel(0, 0))
        assertNearBlack(frame.getPixel(frame.width - 1, frame.height - 1))
      } finally {
        frame.recycle()
      }
    } finally {
      retriever.release()
    }
  }

  @Test
  fun repeatedEncodesSucceed() {
    repeat(2) {
      val result = encodeFixture("four-colors.gif", fourColorFrames())
      assertTrue(result.file.isFile)
      assertTrue(result.thumbnailFile.isFile)
    }
  }

  @Test
  fun rejectsAndroidBelow10() {
    assumeFalse("Only runs below API 29", EncoderImageInput.isSupported)
    val error = assertThrows(TranscodeException::class.java) {
      H264Mp4Encoder.encode(
        outputDirectory = directory,
        sourceFile = copyAsset("four-colors.gif"),
        outputWidth = 64,
        outputHeight = 48,
        bitrate = 500_000,
        frames = fourColorFrames(),
      )
    }
    assertEquals("unsupported", error.code)
  }

  @Test
  fun rejectsOversizedSources() {
    val file = copyAsset("four-colors.gif")
    val error = assertThrows(TranscodeException::class.java) {
      InputFile.readBytes(file, 10)
    }
    assertEquals("source-too-large", error.code)
  }

  @Test
  fun rejectsNonGifs() {
    val file = File(directory, "not-a-gif.gif")
    file.writeBytes(byteArrayOf(0, 1, 2, 3, 4, 5))

    val error = assertThrows(TranscodeException::class.java) {
      GifHeaderReader.parse(InputFile.readBytes(file, 50_000_000), 500)
    }
    assertEquals("decode-failed", error.code)
  }

  private fun encodeFixture(
    asset: String,
    frames: List<ScheduledFrame>,
  ): EncodeResult {
    assumeTrue("Encoding requires API 29", EncoderImageInput.isSupported)
    return H264Mp4Encoder.encode(
      outputDirectory = directory,
      sourceFile = copyAsset(asset),
      outputWidth = 64,
      outputHeight = 48,
      bitrate = 500_000,
      frames = frames,
    )
  }

  private fun fixtureBytes(asset: String): ByteArray {
    val file = copyAsset(asset)
    return InputFile.readBytes(file, 50_000_000)
  }

  private fun copyAsset(name: String): File {
    val file = File(directory, name)
    InstrumentationRegistry.getInstrumentation().context.assets.open(name).use { input ->
      file.outputStream().use { output ->
        input.copyTo(output)
      }
    }
    return file
  }

  private fun readSampleTimes(extractor: MediaExtractor): List<Long> {
    val buffer = ByteBuffer.allocate(1 shl 20)
    val times = mutableListOf<Long>()
    while (true) {
      val size = extractor.readSampleData(buffer, 0)
      if (size < 0) {
        break
      }
      times += extractor.sampleTime
      extractor.advance()
    }
    return times
  }

  private fun assertNearBlack(color: Int) {
    assertTrue(
      "Expected black, got ${Integer.toHexString(color)}",
      Color.red(color) < 24 && Color.green(color) < 24 && Color.blue(color) < 24,
    )
  }

  private fun fourColorFrames(): List<ScheduledFrame> = listOf(
    ScheduledFrame(0, 0L, 100_000L),
    ScheduledFrame(1, 100_000L, 100_000L),
    ScheduledFrame(2, 200_000L, 200_000L),
    ScheduledFrame(3, 400_000L, 100_000L),
  )

  private fun transparentFrames(): List<ScheduledFrame> = listOf(
    ScheduledFrame(0, 0L, 150_000L),
    ScheduledFrame(1, 150_000L, 150_000L),
  )
}
