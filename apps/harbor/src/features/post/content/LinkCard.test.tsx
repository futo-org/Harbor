import type { v2 } from '@polycentric/react-native-sdk';
import { fireEvent, render } from '@testing-library/react-native';
import { Linking, StyleSheet } from 'react-native';
import type { ReactTestRendererJSON } from 'react-test-renderer';
import { COMPACT_IMAGE_WIDTH, LinkCard } from './LinkCard';

let mockIsWeb = false;
jest.mock('@/src/common/util/platform', () => ({
  get isWeb() {
    return mockIsWeb;
  },
}));

// Keep font loading out of the rendering tests.
jest.mock('@/src/common/components/Icon', () => ({
  __esModule: true,
  default: () => null,
}));

// ExternalLinkPressable's long-press sheet: not rendered here, and TrueSheet ships ESM
// that Jest can't load.
jest.mock('@/src/common/components/sheet/Sheet', () => ({}));

// The card pulls its colors/atoms from the theme; under test we don't render
// the real ThemeProvider (it blocks on font + storage loads), so stub the
// barrel with just what the card touches.
jest.mock('@/src/common/theme/provider', () => ({
  useTheme: () => ({
    theme: {
      atoms: {
        box: { raised: { bg: {} } },
        outline: {},
        media_control: { bg: {} },
      },
    },
  }),
}));

// Render the themed Text primitive as a plain RN Text so its content is
// queryable without dragging in the primitive's own theming. Uses require()
// inside the factory because jest hoists it above the imports.
jest.mock('@/src/common/components/primitives/Text', () => ({
  Text: ({ children }: { children: unknown }) => {
    const react = require('react');
    const { Text: Native } = require('react-native');
    return react.createElement(Native, null, children);
  },
}));

// The thumbnail is loaded through the server image proxy; capture the call by
// returning a recognizable prefix.
jest.mock('@/src/common/lib/polycentric-hooks/context', () => {
  const snapshot = { client: {}, actor: null };
  return { usePolycentric: () => snapshot };
});
jest.mock('@/src/common/lib/polycentric-hooks/media', () => ({
  proxiedImageUrls: (_source: unknown, url: string) => [`proxy://${url}`],
}));

const makeLink = (overrides: Partial<v2.Link> = {}): v2.Link =>
  ({
    url: 'https://example.com/path',
    title: '',
    description: '',
    image: '',
    ...overrides,
  }) as v2.Link;

describe('LinkCard', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockIsWeb = false;
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('renders the host, title, and description', async () => {
    const { queryByText } = await render(
      <LinkCard
        link={makeLink({ title: 'My Title', description: 'My description' })}
      />,
    );

    // Host is derived from the URL, not the raw URL.
    expect(queryByText('example.com')).not.toBeNull();
    expect(queryByText('My Title')).not.toBeNull();
    expect(queryByText('My description')).not.toBeNull();
  });

  it('falls back to the raw url when it does not parse', async () => {
    const { queryByText } = await render(
      <LinkCard link={makeLink({ url: 'not a url' })} />,
    );
    expect(queryByText('not a url')).not.toBeNull();
  });

  it('loads the thumbnail through the image proxy', async () => {
    const { getByTestId } = await render(
      <LinkCard link={makeLink({ image: 'https://img.test/x.png' })} />,
    );
    // The raw image URL is rewritten through the proxy, not hotlinked.
    // expo-image normalizes `source={{ uri }}` into an array of sources.
    expect(getByTestId('linkPreviewImage').props.source[0].uri).toBe(
      'proxy://https://img.test/x.png',
    );
  });

  it('renders the thumbnail as a fixed-width side image when compact', async () => {
    const { getByTestId } = await render(
      <LinkCard compact link={makeLink({ image: 'https://img.test/x.png' })} />,
    );
    // Compact swaps the full-width banner (sized by aspect ratio) for a
    // fixed-width thumbnail.
    const style = StyleSheet.flatten(
      getByTestId('linkPreviewImage').props.style,
    );

    expect(style.width).toBe(COMPACT_IMAGE_WIDTH);
    expect(style.aspectRatio).toBeUndefined();
  });

  it('uses a proxied YouTube thumbnail when no image is attached', async () => {
    const { getByTestId } = await render(
      <LinkCard link={makeLink({ url: 'https://youtu.be/abc123' })} />,
    );

    expect(getByTestId('videoPreviewImage').props.source[0].uri).toBe(
      'proxy://https://i.ytimg.com/vi/abc123/mqdefault.jpg',
    );
  });

  it('prefers the attached image over the video thumbnail', async () => {
    const { getByTestId } = await render(
      <LinkCard
        link={makeLink({
          url: 'https://youtu.be/abc123',
          image: 'https://img.test/attached.png',
        })}
      />,
    );

    expect(getByTestId('videoPreviewImage').props.source[0].uri).toBe(
      'proxy://https://img.test/attached.png',
    );
  });

  it('keeps compact videos full-width with a reserved player area', async () => {
    const { getByTestId, toJSON } = await render(
      <LinkCard compact link={makeLink({ url: 'https://youtu.be/abc123' })} />,
    );

    expect(
      StyleSheet.flatten(getByTestId('videoPreviewMedia').props.style),
    ).toMatchObject({
      width: '100%',
      aspectRatio: 16 / 9,
    });
    expect(
      StyleSheet.flatten(getByTestId('videoPreviewImage').props.style),
    ).toMatchObject({
      position: 'absolute',
      top: 0,
      bottom: 0,
      left: 0,
      right: 0,
    });
    const card = toJSON() as ReactTestRendererJSON;
    expect(StyleSheet.flatten(card.props.style).flexDirection).not.toBe('row');
  });

  it('keeps Rumble videos without thumbnails as ordinary compact links', async () => {
    const { queryByTestId, getByText } = await render(
      <LinkCard
        compact
        link={makeLink({ url: 'https://rumble.com/v1abc-example.html' })}
      />,
    );

    expect(queryByTestId('videoPreviewMedia')).toBeNull();
    expect(queryByTestId('linkPreviewImage')).toBeNull();
    expect(getByText('rumble.com')).toBeTruthy();
  });

  it('renders Rumble videos with attached thumbnails as video cards', async () => {
    const { getByRole, getByTestId } = await render(
      <LinkCard
        link={makeLink({
          url: 'https://rumble.com/v1abc-example.html',
          image: 'https://img.test/rumble.png',
        })}
      />,
    );

    expect(getByRole('button', { name: 'Open Rumble video' })).toBeTruthy();
    expect(getByTestId('videoPreviewImage').props.source[0].uri).toBe(
      'proxy://https://img.test/rumble.png',
    );
  });

  it('keeps non-video provider pages as ordinary links', async () => {
    const { queryByTestId, getByTestId } = await render(
      <LinkCard
        link={makeLink({
          url: 'https://youtube.com/@channel',
          image: 'https://img.test/channel.png',
        })}
      />,
    );

    expect(queryByTestId('videoPreviewMedia')).toBeNull();
    expect(getByTestId('linkPreviewImage').props.source[0].uri).toBe(
      'proxy://https://img.test/channel.png',
    );
  });

  it('opens native video media separately from its original metadata URL', async () => {
    const openURL = jest
      .spyOn(Linking, 'openURL')
      .mockResolvedValue(true as never);
    const url = 'https://youtu.be/abc123?t=42';
    const { getByRole, getByText } = await render(
      <LinkCard link={makeLink({ url, title: 'Watch this' })} />,
    );
    const stopPropagation = jest.fn();

    await fireEvent.press(getByRole('button', { name: 'Open YouTube video' }), {
      stopPropagation,
    });
    expect(stopPropagation).toHaveBeenCalledTimes(1);
    expect(openURL).toHaveBeenCalledWith(
      'grayjay://video/https://www.youtube.com/watch?v=abc123',
    );
    expect(openURL).toHaveBeenCalledTimes(1);

    await fireEvent.press(getByText('Watch this'), { stopPropagation });
    expect(openURL.mock.calls).toEqual([
      ['grayjay://video/https://www.youtube.com/watch?v=abc123'],
      [url],
    ]);
  });

  it('does not link to the video page when its thumbnail/play button is clicked', async () => {
    mockIsWeb = true;
    const openURL = jest
      .spyOn(Linking, 'openURL')
      .mockResolvedValue(true as never);
    const url = 'https://youtu.be/abc123?t=42';
    const { getByRole, toJSON } = await render(
      <LinkCard link={makeLink({ url })} />,
    );
    const stopPropagation = jest.fn();

    await fireEvent.press(getByRole('button', { name: 'Play YouTube video' }), {
      stopPropagation,
    });
    expect(stopPropagation).toHaveBeenCalledTimes(1);
    expect(openURL).not.toHaveBeenCalled();
    expect(toJSON()).not.toHaveProperty('props.href');
    expect(toJSON()).toMatchObject({
      children: [
        { props: { accessibilityRole: 'button' } },
        { props: { href: url, hrefAttrs: { target: '_blank' } } },
      ],
    });
  });

  it('renders no image and only the host line when optional fields are empty', async () => {
    const { queryByTestId, queryAllByText } = await render(
      <LinkCard link={makeLink()} />,
    );

    expect(queryByTestId('linkPreviewImage')).toBeNull();
    // Title/description are omitted, leaving just the host text.
    expect(queryAllByText(/.+/)).toHaveLength(1);
  });
});
