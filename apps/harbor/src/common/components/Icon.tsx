// Per-set imports: the package index bundles every icon set and its fonts.
import Ionicons from '@expo/vector-icons/Ionicons';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import type { ComponentProps, ComponentType, ReactNode } from 'react';
import type { TextColor } from '@/src/common/theme/colors';
import { useTheme } from '@/src/common/theme/provider';
import { HarborSvg, type HarborSvgName } from './HarborSvg';

function defineIcon<G extends string>(
  IconSet: ComponentType<any> & { glyphMap: Record<G, number | string> },
  name: NoInfer<G>,
) {
  return {
    iconSet: IconSet,
    name,
    render: (p: object) => <IconSet name={name} {...p} />,
  };
}

function defineHarborIcon(name: HarborSvgName) {
  return {
    iconSet: HarborSvg,
    name,
    render: (p: object) => <HarborSvg name={name} {...p} />,
  };
}

/**
 * Map of icon names to their icon set definitions
 */
export const IconsMap = {
  accountSwitch: defineIcon(MaterialCommunityIcons, 'account-switch-outline'),
  add: defineIcon(Ionicons, 'add'),
  addCircleOutline: defineIcon(MaterialCommunityIcons, 'plus-circle-outline'),
  addOutline: defineIcon(Ionicons, 'add-circle-outline'),
  airplane: defineIcon(MaterialCommunityIcons, 'airplane'),
  alertCircle: defineIcon(Ionicons, 'alert-circle-outline'),
  arrowBack: defineIcon(Ionicons, 'arrow-back'),
  arrowUp: defineIcon(Ionicons, 'arrow-up'),
  at: defineIcon(Ionicons, 'at'),
  ban: defineIcon(Ionicons, 'ban'),
  basketball: defineIcon(MaterialCommunityIcons, 'basketball'),
  bookOutline: defineIcon(MaterialCommunityIcons, 'book-open-outline'),
  briefcaseOutline: defineIcon(MaterialCommunityIcons, 'briefcase-outline'),
  calendar: defineIcon(Ionicons, 'calendar-outline'),
  camera: defineIcon(Ionicons, 'camera-outline'),
  cardOutline: defineIcon(
    MaterialCommunityIcons,
    'card-account-details-outline',
  ),
  certificateOutline: defineIcon(MaterialCommunityIcons, 'certificate-outline'),
  checkmark: defineIcon(Ionicons, 'checkmark'),
  checkmarkCircle: defineIcon(Ionicons, 'checkmark-circle'),
  checkmarkSharp: defineIcon(Ionicons, 'checkmark-sharp'),
  chevronBack: defineIcon(Ionicons, 'chevron-back'),
  chevronDown: defineIcon(Ionicons, 'chevron-down'),
  chevronForward: defineIcon(Ionicons, 'chevron-forward'),
  close: defineIcon(Ionicons, 'close'),
  closeCircle: defineIcon(Ionicons, 'close-circle'),
  closeSharp: defineIcon(Ionicons, 'close-sharp'),
  contrast: defineIcon(Ionicons, 'contrast'),
  copy: defineIcon(Ionicons, 'copy-outline'),
  document: defineIcon(Ionicons, 'document-outline'),
  dotsVertical: defineIcon(MaterialCommunityIcons, 'dots-vertical'),
  download: defineIcon(Ionicons, 'download-outline'),
  edit: defineIcon(MaterialCommunityIcons, 'pencil-outline'),
  emoji: defineIcon(MaterialIcons, 'emoji-emotions'),
  emoticonHappy: defineIcon(MaterialCommunityIcons, 'emoticon-happy-outline'),
  flag: defineIcon(Ionicons, 'flag-outline'),
  flagAlt: defineIcon(MaterialCommunityIcons, 'flag-outline'),
  foodApple: defineIcon(MaterialCommunityIcons, 'food-apple-outline'),
  form: defineIcon(MaterialCommunityIcons, 'form-select'),
  globe: defineIcon(Ionicons, 'globe-outline'),
  handWave: defineIcon(MaterialCommunityIcons, 'hand-wave-outline'),
  home: defineIcon(Ionicons, 'home-outline'),
  image: defineIcon(Ionicons, 'image-outline'),
  images: defineIcon(Ionicons, 'images-outline'),
  infoOutline: defineIcon(MaterialCommunityIcons, 'information-outline'),
  key: defineIcon(MaterialIcons, 'vpn-key'),
  lightbulb: defineIcon(MaterialCommunityIcons, 'lightbulb-variant-outline'),
  location: defineIcon(Ionicons, 'location-outline'),
  menu: defineIcon(Ionicons, 'menu'),
  more: defineIcon(Ionicons, 'ellipsis-horizontal'),
  notification: defineIcon(MaterialCommunityIcons, 'bell-outline'),
  openExternal: defineIcon(Ionicons, 'open-outline'),
  people: defineIcon(Ionicons, 'people'),
  pause: defineIcon(Ionicons, 'pause'),
  paw: defineIcon(MaterialCommunityIcons, 'paw'),
  personAdd: defineIcon(MaterialCommunityIcons, 'account-plus'),
  personAddOutline: defineIcon(MaterialCommunityIcons, 'account-plus-outline'),
  personCheck: defineIcon(MaterialCommunityIcons, 'account-check'),
  personOutline: defineIcon(MaterialCommunityIcons, 'account-outline'),
  personRemove: defineIcon(MaterialCommunityIcons, 'account-minus'),
  play: defineIcon(Ionicons, 'play'),
  pound: defineIcon(MaterialCommunityIcons, 'pound'),
  qrCode: defineIcon(Ionicons, 'qr-code-outline'),
  quote: defineHarborIcon('quote'),
  reaction: defineHarborIcon('reaction'),
  reactionOutline: defineHarborIcon('reactionOutline'),
  remove: defineIcon(Ionicons, 'remove-circle-outline'),
  reply: defineHarborIcon('reply'),
  repost: defineHarborIcon('repost'),
  rocket: defineIcon(Ionicons, 'rocket-outline'),
  search: defineIcon(Ionicons, 'search'),
  searchOutline: defineIcon(Ionicons, 'search-outline'),
  settings: defineIcon(Ionicons, 'settings-outline'),
  share: defineHarborIcon('share'),
  shieldAccount: defineIcon(MaterialCommunityIcons, 'shield-account-outline'),
  star: defineIcon(Ionicons, 'star-outline'),
  themeDark: defineIcon(Ionicons, 'moon'),
  themeLight: defineIcon(Ionicons, 'sunny'),
  time: defineIcon(Ionicons, 'time-outline'),
  trash: defineIcon(Ionicons, 'trash-outline'),
  trashBin: defineIcon(Ionicons, 'trash-bin'),
  verify: defineIcon(MaterialCommunityIcons, 'check-decagram-outline'),
  warning: defineIcon(Ionicons, 'warning-outline'),
};

export type IconName = keyof typeof IconsMap;

export type IconProps = Omit<
  ComponentProps<typeof Ionicons>,
  'name' | 'color' | 'size'
> & {
  name: IconName;
  size?: number;
  color?: TextColor;
  // A color outside the text tokens, e.g. a verification platform's tint;
  // takes precedence over `color`.
  customColor?: string;
};

// For components that draw an icon at their own size and color: a function
// draws something other than a plain `Icon` (a wrapped glyph, a logo).
export type IconRenderFn = (props: {
  size: number;
  color: TextColor;
}) => ReactNode;

export default function Icon({
  name,
  size = 16,
  color = 'primary',
  customColor,
  ...rest
}: IconProps): ReactNode {
  const { theme } = useTheme();

  return IconsMap[name].render({
    size,
    color: customColor ?? theme.colors[color],
    ...rest,
  });
}

export function renderIcon(
  icon: IconName | IconRenderFn,
  props: { size: number; color: TextColor },
): ReactNode {
  return typeof icon === 'function' ? (
    icon(props)
  ) : (
    <Icon name={icon} {...props} />
  );
}
