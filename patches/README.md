# Patches

## `@bsky.app/react-native-uitextview@2.7.1`

Drops `#import "RCTBridge.h"` from `RNUITextViewManager.mm`: the quoted import doesn't resolve against the prebuilt React Native core (`RCT_USE_PREBUILT_RNCORE`) used since the Expo 58 upgrade. `<React/RCTUIManager.h>` already imports the bridge. Not fixed upstream as of 2.7.1.

Only copies `letterSpacing` into the text attributes in `RNUITextViewShadowNode.cpp` when it's non-zero. Codegen defaults the optional prop to `0` instead of NaN, so every selectable `Text` got `NSKern = 0`, which turns off the font's kerning pairs: on iOS, text rendered slightly wider with `selectable` on than off. Not fixed upstream as of 2.7.3.

Runs `RCTApplyBaselineOffset` on the attributed string in `RNUITextView.mm`, as RN Text does before drawing. Without it, text whose `lineHeight` exceeds the font's line height (`title`, `subtitle`) sat at the bottom of the line instead of centered, slightly lower than with `selectable` off. Upstream issue #37, open as of 2.7.3.

## `@rn-primitives/hooks@1.5.2`

Makes `useAccessibilityFocus` a no-op on web, where it calls `findNodeHandle`, which react-native-web throws on. Not fixed upstream as of 1.5.2.

## `expo-image-manipulator@58.0.16`

Stops the web resize reading one row (or column) past the end of the source image, which left a black line along the bottom of roughly 1 in 20 resized images. Web only. Not fixed upstream as of 58.0.16.

## `react-native-safe-area-context@5.10.1`

Backport of upstream [#776](https://github.com/AppAndFlow/react-native-safe-area-context/pull/776), released in 5.11.0. Since 5.9.0 the web provider measures its own rect, so with window scrolling the scroll offset became extra top inset. On iOS Safari the address bar resizes the window while scrolling, so the layout kept jumping. Remove once Expo pins 5.11.0 or later.

## `react-remove-scroll@2.7.2`

Limits the "allow drag selection (iOS)" check in `shouldCancelEvent` to touch events with a non-collapsed selection. Unpatched, it lets through any wheel or touch event whose target sits inside the selection's `anchorNode`, even a collapsed caret. Picking a dropdown item leaves that caret on `body` once the dropdown's portal unmounts, so a web `Sheet` opened from a menu didn't block page scroll. Not fixed upstream as of 2.7.2.
