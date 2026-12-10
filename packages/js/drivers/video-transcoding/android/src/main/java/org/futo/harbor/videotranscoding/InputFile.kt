package org.futo.harbor.videotranscoding

import android.content.Context
import android.net.Uri
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.IOException

/**
 * A source file resolved from a `file://` or `content://` URI. Content URIs are copied into the
 * cache first; [close] deletes that temporary copy.
 */
class InputFile private constructor(
  val file: File,
  private val temporary: Boolean,
) : AutoCloseable {
  fun readAllBytes(maxSourceBytes: Long): ByteArray = readBytes(file, maxSourceBytes)

  override fun close() {
    if (temporary) {
      file.delete()
    }
  }

  companion object {
    /**
     * Resolves [uri] into a readable file, enforcing [maxSourceBytes] before reading. Content URIs
     * are copied into `cacheDir/video-transcoding` with a bounded copy.
     */
    fun open(context: Context, uri: String, maxSourceBytes: Long): InputFile {
      if (uri.isBlank()) {
        throw decodeFailed("The source URI is empty.")
      }
      if (uri.startsWith("content:")) {
        return copyContentUri(context, uri, maxSourceBytes)
      }

      val file = when {
        uri.startsWith("file:") -> {
          val path = Uri.parse(uri).path
            ?: throw decodeFailed("Couldn't read $uri.")
          File(path)
        }
        uri.startsWith("/") -> File(uri)
        else -> throw decodeFailed("Couldn't read $uri (unsupported URI scheme).")
      }
      if (!file.isFile) {
        throw decodeFailed("Couldn't read $uri.")
      }
      if (file.length() > maxSourceBytes) {
        throw sourceTooLarge(file.length(), maxSourceBytes)
      }
      return InputFile(file, temporary = false)
    }

    /** Opens [uri] and closes the resolved file (deleting temporary copies) when [block] returns. */
    fun <T> withOpen(
      context: Context,
      uri: String,
      maxSourceBytes: Long,
      block: (InputFile) -> T,
    ): T {
      val input = open(context, uri, maxSourceBytes)
      try {
        return block(input)
      } finally {
        input.close()
      }
    }

    /** Reads [file] in full, rejecting files larger than [maxSourceBytes]. */
    fun readBytes(file: File, maxSourceBytes: Long): ByteArray {
      val length = file.length()
      if (length > maxSourceBytes) {
        throw sourceTooLarge(length, maxSourceBytes)
      }
      if (length > Int.MAX_VALUE) {
        throw sourceTooLarge(length, maxSourceBytes)
      }
      val bytes = ByteArray(length.toInt())
      FileInputStream(file).use { input ->
        var offset = 0
        while (offset < bytes.size) {
          val read = input.read(bytes, offset, bytes.size - offset)
          if (read < 0) {
            break
          }
          offset += read
        }
        if (offset != bytes.size) {
          throw decodeFailed("Couldn't read ${file.name}.")
        }
      }
      return bytes
    }

    private fun copyContentUri(
      context: Context,
      uri: String,
      maxSourceBytes: Long,
    ): InputFile {
      val directory = File(context.cacheDir, "video-transcoding").apply { mkdirs() }
      val temp = try {
        File.createTempFile("video-transcoding-", ".gif", directory)
      } catch (error: IOException) {
        throw decodeFailed("Couldn't create a temporary file for $uri.", error)
      }
      try {
        val parsed = Uri.parse(uri)
        val input = context.contentResolver.openInputStream(parsed)
          ?: throw decodeFailed("Couldn't read $uri.")
        input.use { source ->
          FileOutputStream(temp).use { sink ->
            val buffer = ByteArray(64 * 1024)
            var total = 0L
            while (true) {
              val read = source.read(buffer)
              if (read < 0) {
                break
              }
              total += read
              if (total > maxSourceBytes) {
                throw sourceTooLarge(total, maxSourceBytes)
              }
              sink.write(buffer, 0, read)
            }
          }
        }
        val length = temp.length()
        if (length > maxSourceBytes) {
          throw sourceTooLarge(length, maxSourceBytes)
        }
        return InputFile(temp, temporary = true)
      } catch (error: TranscodeException) {
        temp.delete()
        throw error
      } catch (error: Exception) {
        temp.delete()
        throw decodeFailed("Couldn't read $uri.", error)
      }
    }
  }
}
