package org.futo.harbor.videotranscoding

import org.junit.Assert.assertEquals
import org.junit.Test

class AvcLevelTest {
  @Test
  fun selectsALowLevelForSmallFrames() {
    assertEquals(0x1e, AvcLevel.requiredLevelIdc(64, 48, 10.0))
  }

  @Test
  fun selectsLevel31For720pAt30Fps() {
    assertEquals(0x1f, AvcLevel.requiredLevelIdc(1280, 720, 30.0))
  }

  @Test
  fun selectsLevel40For1080pAt30Fps() {
    assertEquals(0x28, AvcLevel.requiredLevelIdc(1920, 1080, 30.0))
  }

  @Test
  fun fallsBackToTheHighestLevelFor4K() {
    assertEquals(0x33, AvcLevel.requiredLevelIdc(3840, 2160, 60.0))
  }
}
