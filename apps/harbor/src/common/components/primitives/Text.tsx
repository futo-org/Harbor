import { UITextView } from '@bsky.app/react-native-uitextview';
import { Children, type ReactNode } from 'react';
import { type TextProps as RNTextProps, StyleSheet } from 'react-native';
import { twemojiFontFamily } from '@/src/common/assets/twemojiFontFamily';
import { splitEmoji } from '@/src/common/emoji/splitEmoji';
import type { TextColor } from '@/src/common/theme/colors';
import { useTheme } from '@/src/common/theme/provider';
import {
  type FontSizeToken,
  type FontWeightToken,
  type LineHeightToken,
  typography,
} from '@/src/common/theme/tokens';
import { isWeb } from '@/src/common/util/platform';

// Twemoji draws the emoji (see `app/+html.tsx`).
export const WEB_FONT_STACK =
  'NotoSans, Twemoji, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

export const WEB_MONOSPACE_FONT_STACK = 'NotoSansMono, monospace';

// Each weight is its own family on native, named after the variable fonts'
// instances (see `app.config.ts`). Keyed by every weight the theme can
// produce, so adding a token without a family fails to compile.
type FontWeightValue = (typeof typography.fontWeight)[FontWeightToken];
export const NATIVE_FONTS: Record<FontWeightValue, string> = {
  '400': 'NotoSans-Regular',
  '600': 'NotoSans-SemiBold',
  '700': 'NotoSans-Bold',
};
export const NATIVE_MONOSPACE_FONTS: Record<FontWeightValue, string> = {
  '400': 'NotoSansMono-Regular',
  '600': 'NotoSansMono-SemiBold',
  '700': 'NotoSansMono-Bold',
};

// Native text has no font fallback list, so emoji runs get the Twemoji
// family themselves.
function withTwemoji(text: string): ReactNode {
  const parts = splitEmoji(text);
  if (parts.length === 1) return text;
  return parts.map((part, i) =>
    i % 2 ? (
      // UITextView, so a selectable parent UITextView renders it as native text.
      // biome-ignore lint/suspicious/noArrayIndexKey: runs are positional, derived from the string
      <UITextView key={i} style={styles.twemoji}>
        {part}
      </UITextView>
    ) : (
      part
    ),
  );
}

/** Gives emoji runs the Twemoji font on native; web's font stack has it. */
export function renderWithTwemoji(children: ReactNode): ReactNode {
  if (isWeb) return children;
  if (typeof children === 'string') return withTwemoji(children);
  if (!Array.isArray(children)) return children;
  return Children.map(children, (child) =>
    typeof child === 'string' ? withTwemoji(child) : child,
  );
}

export type TextVariant = 'title' | 'subtitle' | 'body' | 'small';

interface TextProps extends RNTextProps {
  variant?: TextVariant;
  color?: TextColor;
  fontWeight?: FontWeightToken;
  fontSize?: FontSizeToken | number;
  lineHeight?: LineHeightToken | number;
  monospace?: boolean;
}

export function Text({
  variant = 'body',
  color = 'primary',
  fontWeight,
  fontSize,
  lineHeight,
  monospace = false,
  style,
  children,
  ...props
}: TextProps) {
  const { theme } = useTheme();

  const config = VARIANT_CONFIG[variant];

  const resolvedFontSize = fontSize
    ? typeof fontSize === 'number'
      ? fontSize
      : typography.fontSize[fontSize]
    : typography.fontSize[config.size];

  const resolvedLineHeight = lineHeight
    ? typeof lineHeight === 'number'
      ? lineHeight
      : typography.lineHeight[lineHeight]
    : typography.lineHeight[config.size];

  const resolvedFontWeight = fontWeight
    ? typography.fontWeight[fontWeight]
    : typography.fontWeight[config.defaultWeight];

  const fontFamily = isWeb
    ? monospace
      ? WEB_MONOSPACE_FONT_STACK
      : WEB_FONT_STACK
    : (monospace ? NATIVE_MONOSPACE_FONTS : NATIVE_FONTS)[resolvedFontWeight];

  return (
    <UITextView
      // iOS `selectable` Text only offers the copy callout; UITextView gives
      // real range selection. Everywhere else this renders the base Text.
      uiTextView={!!props.selectable}
      style={[
        {
          fontFamily,
          fontSize: resolvedFontSize,
          lineHeight: resolvedLineHeight,
          ...(isWeb ? { fontWeight: resolvedFontWeight } : {}),
        },
        theme.atoms[color],
        style,
      ]}
      {...props}
    >
      {renderWithTwemoji(children)}
    </UITextView>
  );
}

export const VARIANT_CONFIG = {
  title: { size: 'lg', defaultWeight: 'bold' },
  subtitle: { size: 'lg', defaultWeight: 'semibold' },
  body: { size: 'md', defaultWeight: 'regular' },
  small: { size: 'xs', defaultWeight: 'semibold' },
} as const satisfies Record<
  TextVariant,
  { size: FontSizeToken; defaultWeight: FontWeightToken }
>;

export type TextVariantSize = (typeof VARIANT_CONFIG)[TextVariant]['size'];

const styles = StyleSheet.create({
  twemoji: { fontFamily: twemojiFontFamily },
});
