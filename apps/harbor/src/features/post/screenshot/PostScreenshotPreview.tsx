import { ConcentricRectangle, EdgeCornerStyle, Host } from '@expo/ui/swift-ui';
import { foregroundStyle } from '@expo/ui/swift-ui/modifiers';
import { Image } from 'expo-image';
import { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { createThemedStyles } from '@/src/common/theme/createThemedStyles';
import { useTheme } from '@/src/common/theme/provider';
import { Atoms, BorderRadius } from '@/src/common/theme/tokens';
import { isIOS } from '@/src/common/util/platform';
import type { PostScreenshot } from './capturePostScreenshot';

// SwiftUI's ConcentricRectangle draws nothing before iOS 26
const drawIOSConcentricCorners =
  isIOS && Number.parseInt(Platform.Version as string, 10) >= 26;

export function PostScreenshotPreview({
  screenshot,
}: {
  screenshot: PostScreenshot;
}) {
  const styles = useStyles();
  const { theme } = useTheme();
  const [aspectRatio, setAspectRatio] = useState<number>();

  return (
    <View style={styles.area}>
      <View style={[styles.box, !drawIOSConcentricCorners && styles.boxFill]}>
        {drawIOSConcentricCorners && (
          // Rounded to the sheet's corners minus the gap: iOS doesn't expose
          // the sheet's corner radius, which follows the screen's
          <Host style={StyleSheet.absoluteFill}>
            <ConcentricRectangle
              corners={{
                // static bottom corners for balance
                bottomLeadingCorner: EdgeCornerStyle.fixed(BorderRadius.xl),
                bottomTrailingCorner: EdgeCornerStyle.fixed(BorderRadius.xl),
              }}
              modifiers={[foregroundStyle(theme.colors.box.secondary.bg)]}
            />
          </Host>
        )}
        <Image
          source={screenshot}
          contentFit="contain"
          // Each capture of a post overwrites the same file
          cachePolicy="none"
          onLoad={(event) =>
            setAspectRatio(event.source.width / event.source.height)
          }
          style={[
            styles.screenshot,
            aspectRatio === undefined
              ? styles.screenshotLoading
              : [
                  // Sized to the image, so the rounded corners are the image's
                  { aspectRatio },
                  aspectRatio < 1 ? Atoms.h_full : Atoms.w_full,
                ],
          ]}
        />
      </View>
    </View>
  );
}

const useStyles = createThemedStyles((theme, define) =>
  define({
    area: [
      Atoms.pb_md,
      // tuned for equal-sized padding from the sheet (px_sm + sheet px_sm = sheet p_lg on top)
      Atoms.px_sm,
    ],
    box: [
      Atoms.p_md,
      Atoms.items_center,
      Atoms.justify_center,
      { aspectRatio: 1 },
    ],
    boxFill: [Atoms.rounded_md, theme.atoms.box.secondary.bg],
    screenshot: Atoms.rounded_md,
    screenshotLoading: [Atoms.w_full, Atoms.h_full],
  }),
);
