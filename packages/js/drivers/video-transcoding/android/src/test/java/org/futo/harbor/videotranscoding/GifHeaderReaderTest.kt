package org.futo.harbor.videotranscoding

import java.nio.ByteBuffer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class GifHeaderReaderTest {
  @Test
  fun readsFourColorsFixture() {
    val header = GifHeaderReader.parse(fixtureBytes("four-colors.gif"), 500)

    assertEquals(489L, header.byteSize)
    assertEquals(64, header.canvasWidth)
    assertEquals(48, header.canvasHeight)
    assertEquals(listOf(100, 100, 200, 100), header.frames.map { it.delayMs })
    assertEquals(4, header.frames.size)
    for (frame in header.frames) {
      assertEquals(0, frame.left)
      assertEquals(0, frame.top)
      assertEquals(64, frame.width)
      assertEquals(48, frame.height)
    }
  }

  @Test
  fun readsTransparentFixture() {
    val header = GifHeaderReader.parse(fixtureBytes("transparent.gif"), 500)

    assertEquals(265L, header.byteSize)
    assertEquals(64, header.canvasWidth)
    assertEquals(48, header.canvasHeight)
    assertEquals(listOf(150, 150), header.frames.map { it.delayMs })
    assertEquals(2, header.frames.size)
  }

  @Test
  fun rejectsNonGifSignature() {
    val error = assertThrows(TranscodeException::class.java) {
      GifHeaderReader.parse(ByteBuffer.wrap(byteArrayOf(0, 1, 2, 3, 4, 5)), 500)
    }
    assertEquals("decode-failed", error.code)
  }

  @Test
  fun rejectsATruncatedHeader() {
    val error = assertThrows(TranscodeException::class.java) {
      GifHeaderReader.parse(fixtureBytes("four-colors.gif").copyOfRange(0, 6), 500)
    }
    assertEquals("decode-failed", error.code)
  }

  @Test
  fun rejectsTruncationBeforeTheFirstFrame() {
    val bytes = fixtureBytes("four-colors.gif").copyOfRange(0, 12)
    val error = assertThrows(TranscodeException::class.java) {
      GifHeaderReader.parse(bytes, 500)
    }
    assertEquals("decode-failed", error.code)
  }

  @Test
  fun acceptsTruncationAfterAFrame() {
    val bytes = fixtureBytes("four-colors.gif").copyOfRange(0, 148)
    val header = GifHeaderReader.parse(bytes, 500)

    assertEquals(1, header.frames.size)
    assertEquals(100, header.frames.single().delayMs)
  }

  @Test
  fun rejectsMoreFramesThanTheLimit() {
    val error = assertThrows(TranscodeException::class.java) {
      GifHeaderReader.parse(fixtureBytes("four-colors.gif"), 2)
    }
    assertEquals("source-too-many-frames", error.code)
  }

  @Test
  fun keepsFrameOrderAndGeometry() {
    val frames = GifHeaderReader.parse(fixtureBytes("four-colors.gif"), 500).frames
    assertTrue(frames.all { it.left == 0 && it.top == 0 })
    assertTrue(frames.all { it.width == 64 && it.height == 48 })
  }

  private fun fixtureBytes(name: String): ByteArray {
    val stream = GifHeaderReaderTest::class.java.getResourceAsStream("/$name")
      ?: error("Missing test fixture $name")
    return stream.use { it.readBytes() }
  }
}
