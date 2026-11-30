package org.futo.harbor.videotranscoding

import android.media.MediaCodecInfo
import kotlin.math.ceil
import kotlin.math.sqrt

/** H.264 level selection, ported from the web backend's `constrainedBaselineCodecString`. */
object AvcLevel {
  private data class Level(
    val levelIdc: Int,
    val maxFrameMacroblocks: Int,
    val maxMacroblocksPerSecond: Int,
  )

  /**
   * Levels used by the web backend. Values are (level_idc, max macroblocks per frame, max
   * macroblocks per second).
   */
  private val LEVELS = listOf(
    Level(0x1e, 1_620, 40_500), // 3.0
    Level(0x1f, 3_600, 108_000), // 3.1
    Level(0x20, 5_120, 216_000), // 3.2
    Level(0x28, 8_192, 245_760), // 4.0
    Level(0x2a, 8_704, 522_240), // 4.2
    Level(0x32, 22_080, 589_824), // 5.0
    Level(0x33, 36_864, 983_040), // 5.1
  )

  /** Returns the lowest H.264 `level_idc` that fits the dimensions and frame rate. */
  fun requiredLevelIdc(width: Int, height: Int, frameRate: Double): Int {
    val widthMacroblocks = ceil(width / 16.0).toInt()
    val heightMacroblocks = ceil(height / 16.0).toInt()
    val frameMacroblocks = widthMacroblocks * heightMacroblocks
    val level = LEVELS.firstOrNull {
      frameMacroblocks <= it.maxFrameMacroblocks &&
        frameMacroblocks * frameRate <= it.maxMacroblocksPerSecond &&
        // Keep the longest side under the formula described by the H.264 spec.
        maxOf(widthMacroblocks, heightMacroblocks) <= sqrt(8.0 * it.maxFrameMacroblocks)
    }
    return level?.levelIdc ?: 0x33
  }

  /** Maps an H.264 `level_idc` to the corresponding `CodecProfileLevel` constant. */
  fun codecLevelConstant(levelIdc: Int): Int = when (levelIdc) {
    0x1e -> MediaCodecInfo.CodecProfileLevel.AVCLevel3
    0x1f -> MediaCodecInfo.CodecProfileLevel.AVCLevel31
    0x20 -> MediaCodecInfo.CodecProfileLevel.AVCLevel32
    0x28 -> MediaCodecInfo.CodecProfileLevel.AVCLevel4
    0x2a -> MediaCodecInfo.CodecProfileLevel.AVCLevel42
    0x32 -> MediaCodecInfo.CodecProfileLevel.AVCLevel5
    else -> MediaCodecInfo.CodecProfileLevel.AVCLevel51
  }
}
