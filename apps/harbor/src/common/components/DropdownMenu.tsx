import * as DropdownMenuPrimitive from '@rn-primitives/dropdown-menu';
import type { ReactNode, RefAttributes } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme/provider';
import { Atoms } from '../theme/tokens';

function DropdownMenuContent({
  style,
  portalHost,
  ...props
}: DropdownMenuPrimitive.ContentProps &
  RefAttributes<DropdownMenuPrimitive.ContentRef> & {
    // For menus in screens presented above the root PortalHost (iOS modals)
    portalHost?: string;
  }) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <DropdownMenuPrimitive.Portal hostName={portalHost}>
      <DropdownMenuPrimitive.Overlay style={StyleSheet.absoluteFill}>
        <DropdownMenuPrimitive.Content
          // Typed as nullable, but flattening these objects never returns null
          style={
            StyleSheet.flatten([
              theme.atoms.box.secondary.border,
              Atoms.border,
              Atoms.rounded_lg,
              Atoms.outline_none,
              theme.atoms.box.secondary.bg,
              Atoms.overflow_hidden,
              typeof style === 'function' ? undefined : style,
            ]) as ViewStyle
          }
          // Keeps the menu out of the status bar and other screen cutouts
          insets={insets}
          {...props}
        />
      </DropdownMenuPrimitive.Overlay>
    </DropdownMenuPrimitive.Portal>
  );
}

function DropdownMenuItem({
  style,
  children,
  ...props
}: DropdownMenuPrimitive.ItemProps & { children: ReactNode }) {
  const { theme } = useTheme();

  return (
    <DropdownMenuPrimitive.Item style={Atoms.outline_none} {...props}>
      {({ pressed, hovered }) => (
        <View
          style={[
            Atoms.py_md,
            Atoms.px_lg,
            (pressed || hovered) && theme.atoms.box.secondary.bg_hover,
            Atoms.flex_row,
            Atoms.align_center,
            Atoms.gap_lg,
            props.disabled && Atoms.faded,
          ]}
        >
          {children}
        </View>
      )}
    </DropdownMenuPrimitive.Item>
  );
}

// The root is a View around the trigger on native: position the menu with its
// `style`, not the trigger's
function DropdownMenu(props: DropdownMenuPrimitive.RootProps) {
  return <DropdownMenuPrimitive.Root {...props} />;
}
DropdownMenu.Trigger = DropdownMenuPrimitive.Trigger;
DropdownMenu.Content = DropdownMenuContent;
DropdownMenu.Item = DropdownMenuItem;

export default DropdownMenu;
