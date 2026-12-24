package org.futo.harbor.videotranscoding

import java.io.File
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test

class InputFileTest {
  @Test
  fun readsTheWholeFile() {
    val file = temporaryFile(byteArrayOf(1, 2, 3, 4, 5))
    try {
      assertArrayEquals(byteArrayOf(1, 2, 3, 4, 5), InputFile.readBytes(file, 5))
    } finally {
      file.delete()
    }
  }

  @Test
  fun rejectsFilesOverTheLimit() {
    val file = temporaryFile(ByteArray(11))
    try {
      val error = assertThrows(TranscodeException::class.java) {
        InputFile.readBytes(file, 10)
      }
      assertEquals("source-too-large", error.code)
    } finally {
      file.delete()
    }
  }

  private fun temporaryFile(bytes: ByteArray): File {
    val file = File.createTempFile("video-transcoding-test-", ".gif")
    file.writeBytes(bytes)
    return file
  }
}
