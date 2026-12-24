import { type SheetDetent, TrueSheet } from '@lodev09/react-native-true-sheet';
import { Portal, PortalHost } from '@rn-primitives/portal';
import { router, useNavigation, usePreventRemove } from 'expo-router';
import {
  createContext,
  type ReactElement,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
  type ViewInstance,
  type ViewProps,
} from 'react-native';
import Reanimated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { RemoveScroll } from 'react-remove-scroll';
import { useTheme } from '@/src/common/theme/provider';
import {
  Atoms,
  BorderRadius,
  Breakpoints,
  Spacing,
  ZIndex,
} from '@/src/common/theme/tokens';
import { isWeb } from '@/src/common/util/platform';
import Icon, { type IconProps } from '../Icon';
import Topbar from '../layout/Topbar';
import { SheetPortalHostContext } from './useSheetPortalHost';

const FADE_IN_MS = 150;
const FADE_OUT_MS = 120;
// Native sheets at this detent or taller get the left/right safe-area insets
// (iPhone Duo); shorter ones stay clear of the cutouts.
const SIDE_INSETS_MIN_DETENT = 0.9;

/** Exported for viewport-aware content sizing. */
export const SHEET_OVERLAY_PADDING = 16;

// True when a native sheet sizes itself to its content (`'auto'` detent).
// `flex: 1` content has no height of its own, so it'd measure as zero there.
const SheetSizesToContentContext = createContext(false);

type CommonProps = {
  children: ReactNode;
  /** With `'auto'`, the content is measured at its natural height, so it
   * won't stretch to fill a taller detent in the same list. */
  detents?: SheetDetent[];
  dismissible?: boolean;
  /** Dim the background; tapping the dim area dismisses the sheet (native).
   * Set to `false` to allow interacting with the screen behind instead. */
  dimmed?: boolean;
  /** Pins the first ScrollView in the content so it fits the sheet and
   * insets for the keyboard (native). Defaults to `true`. */
  scrollable?: boolean;
  /** Web only: overrides the modal card's default 600px max width. */
  maxWidth?: number;
  /** Web only: fixed card height instead of content sizing; the viewport
   * still caps it. */
  height?: number;
  header?: ReactElement;
  /** Pinned footer element — bottom of the sheet (native) / card (web). */
  footer?: ReactElement;
  /** Web only: a layer over the card's body and footer, below the header. */
  overlay?: ReactElement;
  /** Fired once the sheet has finished presenting. */
  onPresented?: () => void;
};

export type SheetProps =
  | (CommonProps & { open?: undefined; onClose?: undefined })
  | (CommonProps & { open: boolean; onClose?: () => void });

export function Sheet(props: SheetProps) {
  const portalId = useId();
  const navigation = useSheetNavigation();
  const routeRemoval = useDismissBeforeRouteRemoval(
    !isWeb && props.open === undefined,
  );
  // Web hides instantly, but Native should stay mounted so that the dismiss
  // animation can play before teardown
  if (isWeb && props.open === false) return null;
  return (
    <Portal name={`sheet-${portalId}`}>
      {isWeb ? (
        <WebModal {...props} />
      ) : (
        <NativeSheet
          {...props}
          navigation={navigation}
          routeRemoval={routeRemoval}
        />
      )}
    </Portal>
  );
}

type SheetContentProps = Omit<ViewProps, 'onScroll'> & {
  /** Set to `false` when the content brings its own scroll container
   * (list or ScrollView) so TrueSheet pins that one instead. */
  scrollable?: boolean;
};

function SheetContent({
  children,
  style,
  scrollable = true,
  ...props
}: SheetContentProps) {
  const sizesToContent = useContext(SheetSizesToContentContext);
  // Web scrolls in the modal card body already; native needs a ScrollView
  // here for TrueSheet to pin and inset when the keyboard shows.
  if (isWeb || !scrollable) {
    return (
      <View
        style={[
          Atoms.p_lg,
          // Web's card body is the scroller here: grow past it rather than
          // shrink to it, or overflowing children spill past the bottom padding.
          !sizesToContent && (scrollable ? Atoms.flex_grow_1 : Atoms.flex_1),
          { minHeight: 50 },
          style,
        ]}
        {...props}
      >
        {children}
      </View>
    );
  }
  return (
    <ScrollView
      style={!sizesToContent && Atoms.flex_1}
      contentContainerStyle={[Atoms.p_lg, { minHeight: 50 }, style]}
      keyboardShouldPersistTaps="handled"
      alwaysBounceVertical={false}
      {...props}
    >
      {children}
    </ScrollView>
  );
}

export type SheetHeaderProps = {
  title?: string;
  closeIcon?: IconProps['name'];
  onClose: () => void;
  left?: ReactNode;
  right?: ReactNode;
  disabled?: boolean;
};

function SheetHeader({
  title,
  closeIcon = 'close',
  onClose,
  left,
  right,
  disabled,
}: SheetHeaderProps) {
  // Native sheets dismiss by swiping down, so the close button is redundant
  // there — hide it. Web modals keep it, and back chevrons show everywhere.
  const hideDefault = !isWeb && closeIcon === 'close';
  left =
    left ??
    (hideDefault ? (
      <View style={{ width: 40, height: 40 }} />
    ) : (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Go back"
        onPress={onClose}
        hitSlop={Spacing['lg']}
        disabled={disabled}
        style={({ pressed }) => [(disabled || pressed) && Atoms.faded]}
      >
        <Icon name={closeIcon} size={24} color="primary" />
      </Pressable>
    ));
  right = right ?? <View style={{ width: 40, height: 40 }} />;

  return (
    <Topbar
      title={title}
      center={title ? undefined : <></>}
      left={left}
      right={right}
    />
  );
}

type SheetFooterProps = {
  left?: ReactElement;
  right?: ReactElement;
  fadeTop?: boolean;
  onLayout?: ViewProps['onLayout'];
};

export function SheetFooter({
  left,
  right,
  fadeTop,
  onLayout,
}: SheetFooterProps) {
  const { theme } = useTheme();

  const insets = useSafeAreaInsets();
  const padding = Spacing.lg;

  return (
    <View
      onLayout={onLayout}
      style={[
        Atoms.flex_row,
        { padding, paddingBottom: insets.bottom + padding },
        !fadeTop && theme.atoms.box.primary.bg,
        // The web footer sits below the scrolling body instead of over it, so
        // pull it up over the body's bottom padding for the fade to overlap.
        fadeTop && isWeb && { marginTop: -padding },
      ]}
    >
      {fadeTop && (
        <FooterFadeBackground
          color={theme.colors.box.primary.bg}
          height={padding}
        />
      )}
      <View style={Atoms.flex_1}>{left}</View>
      <View style={Atoms.self_end}>{right}</View>
    </View>
  );
}

function FooterFadeBackground({
  color,
  height,
}: {
  color: string;
  height: number;
}) {
  // SVG ids need to be document-global on web, so keep them unique per instance.
  const gradientId = `footer-fade-${useId()}`;

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient
            id={gradientId}
            // Spans just the given height; below it the last stop stays solid.
            gradientUnits="userSpaceOnUse"
            x1="0"
            y1="0"
            x2="0"
            y2={height}
          >
            <Stop offset="0" stopColor={color} stopOpacity={0} />
            <Stop offset="1" stopColor={color} stopOpacity={1} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${gradientId})`} />
      </Svg>
    </View>
  );
}

Sheet.Header = SheetHeader;
Sheet.Content = SheetContent;
Sheet.Footer = SheetFooter;

// `ReturnType` can't see a generic hook's default type; the non-generic
// wrapper pins it down without importing react-navigation's types.
const useSheetNavigation = () => useNavigation();
type Navigation = ReturnType<typeof useSheetNavigation>;

type NativeInternalProps = SheetProps & {
  navigation: Navigation;
  routeRemoval: ReturnType<typeof useDismissBeforeRouteRemoval>;
};

function NativeSheet({
  open,
  onClose,
  children,
  detents = [0.5],
  dismissible = true,
  dimmed = true,
  scrollable = true,
  navigation,
  routeRemoval: { sheetRef, animatedDismissRef, allowRemoval },
  ...props
}: NativeInternalProps) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();

  const isInline = open !== undefined;

  const [mounted, setMounted] = useState(!!open);
  const [sheetKey, setSheetKey] = useState(0);
  const sheetKeyRef = useRef(0);
  const openRef = useRef(open);
  openRef.current = open;
  // TrueSheet warns when asked to present or dismiss redundantly, so we track state
  const presentedRef = useRef(!!open);
  const dismissingRef = useRef<Promise<void> | null>(null);
  // Set from dismiss() until onDidDismiss, which can arrive after dismiss() resolves
  const dismissRequestedRef = useRef(false);

  // Inline mode: drive the native sheet from the `open` prop.
  useEffect(() => {
    if (!isInline) return;
    if (open) {
      // Mounting presents the sheet by itself.
      if (!mounted) {
        presentedRef.current = true;
        setMounted(true);
        return;
      }
      if (presentedRef.current) return;
      // Mounted but down (reopened while dismiss was still running).
      presentedRef.current = true;
      // Remounted after the dismiss instead of present(), which can hang on
      // Android: a new TrueSheet presents itself
      void (dismissingRef.current ?? Promise.resolve()).then(() => {
        // The old sheet's onDidDismiss is ignored, so it won't reset this
        dismissRequestedRef.current = false;
        // Bumped right away: the old sheet's late events arrive before the rerender
        sheetKeyRef.current += 1;
        setSheetKey(sheetKeyRef.current);
      });

      return;
    }
    if (!mounted) return;
    // If marked down, complete tear down
    if (!presentedRef.current) {
      setMounted(false);
      return;
    }
    // Otherwise stay mounted until the dismiss animation finishes.
    presentedRef.current = false;
    dismissRequestedRef.current = true;
    dismissingRef.current =
      sheetRef.current
        ?.dismiss()
        .catch(() => {})
        .finally(() => {
          dismissingRef.current = null;
          if (openRef.current) return;
          // Unmounted, so onDidDismiss won't arrive to reset it
          dismissRequestedRef.current = false;
          setMounted(false);
        }) ?? null;
  }, [isInline, open, mounted, sheetRef]);

  const [detentIndex, setDetentIndex] = useState(0);
  const [sheetWidth, setSheetWidth] = useState(0);
  const portalHostName = `sheet-content-${useId()}`;
  const portalHostRef = useRef<ViewInstance>(null);
  const portalHost = useMemo(
    () => ({ name: portalHostName, ref: portalHostRef }),
    [portalHostName],
  );
  const { width: windowWidth } = useWindowDimensions();

  const sizesToContent = detents.includes('auto');
  const detent = detents[detentIndex];
  // The sheet is horizontally centered: a few points off the screen edges in
  // compact width, a narrower page in regular width (iPhone Duo unfolded).
  const sheetMargin = (windowWidth - sheetWidth) / 2;
  const sideInsets = typeof detent === 'number' &&
    detent >= SIDE_INSETS_MIN_DETENT && {
      paddingLeft: Math.max(0, insets.left - sheetMargin),
      paddingRight: Math.max(0, insets.right - sheetMargin),
    };

  if (isInline && !mounted) return null;

  return (
    <TrueSheet
      key={sheetKey}
      ref={sheetRef}
      dimmed={dimmed}
      backgroundColor={theme.colors.box.primary.bg}
      detents={detents}
      initialDetentIndex={0}
      dismissible={dismissible}
      scrollable={scrollable}
      onWillPresent={(event) => setDetentIndex(event.nativeEvent.index)}
      onDetentChange={(event) => setDetentIndex(event.nativeEvent.index)}
      onDidPresent={() => {
        presentedRef.current = true;
        props.onPresented?.();
      }}
      onDidDismiss={() => {
        // A replaced sheet's late dismissal
        if (sheetKey !== sheetKeyRef.current) return;

        const dismissRequested = dismissRequestedRef.current;

        presentedRef.current = false;
        dismissRequestedRef.current = false;
        if (isInline) {
          // Report only a dismissal the caller doesn't already know about: if
          // the sheet wasn't asked to dismiss, this was the user swiping it away.
          if (openRef.current && !dismissRequested) onClose?.();
          return;
        }
        if (animatedDismissRef.current) return;
        animatedDismissRef.current = true;
        allowRemoval();
        if (navigation.canGoBack()) navigation.goBack();
      }}
      header={props.header && <View style={sideInsets}>{props.header}</View>}
      footer={props.footer && <View style={sideInsets}>{props.footer}</View>}
      // Prevents the inset from applying when the keyboard is up (footer rises with it)
      footerOptions={{ keyboardOffset: -insets.bottom }}
    >
      <View
        onLayout={(event) => setSheetWidth(event.nativeEvent.layout.width)}
        style={[
          Atoms.w_full,
          !sizesToContent && Atoms.flex_1,
          theme.atoms.box.primary.bg,
          sideInsets,
        ]}
      >
        <SheetSizesToContentContext.Provider value={sizesToContent}>
          <SheetPortalHostContext.Provider value={portalHost}>
            {children}
          </SheetPortalHostContext.Provider>
        </SheetSizesToContentContext.Provider>
        <View
          ref={portalHostRef}
          pointerEvents="box-none"
          style={StyleSheet.absoluteFill}
        >
          <PortalHost name={portalHostName} />
        </View>
      </View>
    </TrueSheet>
  );
}

// Route mode: when the screen is being removed, play TrueSheet's dismiss
// animation first, then let the navigation action through. Runs in `Sheet`,
// since the portal renders `NativeSheet` outside the screen's navigator.
function useDismissBeforeRouteRemoval(isRouteSheet: boolean) {
  const sheetRef = useRef<TrueSheet>(null);
  /** Once the sheet's dismiss animation has run (or is running) we
   * shouldn't loop it again on the follow-up navigation dispatch. */
  const animatedDismissRef = useRef(false);
  const [isDismissed, setIsDismissed] = useState(false);

  const disablePrevention = usePreventRemove(
    isRouteSheet && !isDismissed,
    ({ repeat }) => {
      if (animatedDismissRef.current) return;
      animatedDismissRef.current = true;
      void sheetRef.current
        ?.dismiss()
        .catch(() => {})
        .finally(() => {
          setIsDismissed(true);
          repeat();
        });
    },
  );

  // For a sheet that already animated away by itself (swiped down), so the
  // navigation that follows isn't blocked.
  const allowRemoval = () => {
    setIsDismissed(true);
    disablePrevention();
  };

  return { sheetRef, animatedDismissRef, allowRemoval };
}

function WebModal({
  open,
  onClose,
  children,
  dismissible = true,
  maxWidth,
  height,
  header,
  footer,
  overlay,
  onPresented,
}: SheetProps) {
  const { theme } = useTheme();
  const { width } = useWindowDimensions();
  const compact = width < Breakpoints.sm;

  const isInline = open !== undefined;

  // Mirror native's `onPresented` once the modal has mounted.
  // biome-ignore lint/correctness/useExhaustiveDependencies: fire once on mount
  useEffect(() => {
    onPresented?.();
  }, []);

  const close = useCallback(() => {
    if (isInline) onClose?.();
    else if (router.canGoBack()) router.back();
  }, [isInline, onClose]);

  // Escape to dismiss.
  useEffect(() => {
    if (!dismissible) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    document.addEventListener('keydown', onKey, {
      // So Escape still closes the sheet while a TextInput is focused:
      // RN-web's TextInput stops keydown from bubbling to document.
      capture: true,
    });
    return () =>
      document.removeEventListener('keydown', onKey, { capture: true });
  }, [dismissible, close]);

  return (
    <Reanimated.View
      entering={FadeIn.duration(FADE_IN_MS)}
      exiting={FadeOut.duration(FADE_OUT_MS)}
      style={[
        // Reanimated fades a copy attached to the `offsetParent`, which a
        // fixed element doesn't have, so this is absolute in the root view.
        StyleSheet.absoluteFill,
        // Sit above expo-router's transparentModal drawer, which mounts to
        // document.body via vaul and would otherwise eat backdrop clicks.
        { zIndex: ZIndex.modal },
      ]}
      pointerEvents="box-none"
    >
      <RemoveScroll>
        <View
          style={[
            // Fixed so it stays relative to the viewport; the fade only animates opacity.
            Atoms.fixed,
            Atoms.inset_0,
            { padding: SHEET_OVERLAY_PADDING },
          ]}
          pointerEvents="box-none"
        >
          <Pressable
            accessibilityLabel="Dismiss"
            style={[Atoms.fixed, Atoms.inset_0, theme.atoms.backdrop.modal]}
            onPress={dismissible ? close : undefined}
          />
          <View
            style={[
              Atoms.w_full,
              // Content-sized up to the viewport; taller content scrolls inside
              // the card body so the modal itself never exceeds the screen.
              Atoms.max_h_full,
              height !== undefined && { height },
              Atoms.overflow_hidden,
              Atoms.flex_col,
              {
                maxWidth: 600,
                marginVertical: 'auto',
                marginHorizontal: 'auto',
              },
              compact && Atoms.max_w_full,
              maxWidth !== undefined && { maxWidth },
              theme.atoms.box.primary.bg,
              { borderRadius: BorderRadius.xl },
            ]}
          >
            {header}
            <View style={Atoms.flex_1}>
              {/* The scroll container between the pinned header and footer. A
                scroll container's automatic minimum size is 0, so it shrinks to
                the space the card has left instead of forcing the card past its
                max height, and grows to fill a fixed-height card. */}
              <View style={[Atoms.flex_1, Atoms.overflow_auto]}>
                {children}
              </View>
              {footer}
              {overlay}
            </View>
          </View>
        </View>
      </RemoveScroll>
    </Reanimated.View>
  );
}
