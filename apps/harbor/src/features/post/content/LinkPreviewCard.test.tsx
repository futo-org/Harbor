import type { v2 } from '@polycentric/react-native-sdk';
import { act, render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { COMPACT_IMAGE_WIDTH, LinkPreviewCard } from './LinkPreviewCard';

jest.mock('@polycentric/react-native-sdk', () => ({ v2: {} }));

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
      },
    },
  }),
}));
jest.mock('@/src/common/theme/tokens', () => ({
  Atoms: new Proxy({}, { get: () => ({}) }),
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
  blobUrls: (_source: unknown, digest: string) => [`blob://${digest}`],
}));

const makeLink = (overrides: Partial<v2.Link> = {}): v2.Link =>
  ({
    url: 'https://example.com/path',
    title: '',
    description: '',
    image: '',
    ...overrides,
  }) as v2.Link;

describe('LinkPreviewCard', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders the host, title, and description', async () => {
    const { queryByText } = await render(
      <LinkPreviewCard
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
      <LinkPreviewCard link={makeLink({ url: 'not a url' })} />,
    );
    expect(queryByText('not a url')).not.toBeNull();
  });

  it('loads the thumbnail through the image proxy', async () => {
    const { getByTestId } = await render(
      <LinkPreviewCard link={makeLink({ image: 'https://img.test/x.png' })} />,
    );
    // The raw image URL is rewritten through the proxy, not hotlinked.
    // expo-image normalizes `source={{ uri }}` into an array of sources.
    expect(getByTestId('linkPreviewImage').props.source[0].uri).toBe(
      'proxy://https://img.test/x.png',
    );
  });

  it('falls back from the thumbnail to the original, then to a text card', async () => {
    const thumbnails = {
      images: [{ width: 512, height: 268, blob: { digest: 'thumbnail' } }],
    } as unknown as v2.ImageSet;
    const { getByTestId, queryByTestId, queryByText, rerender } = await render(
      <LinkPreviewCard
        link={makeLink({
          title: 'My Title',
          image: 'https://img.test/x.png',
          thumbnails,
        })}
      />,
    );
    const getShownUri = () =>
      getByTestId('linkPreviewImage').props.source[0].uri;
    const failShownImage = () =>
      act(() =>
        getByTestId('linkPreviewImage').props.onError({ nativeEvent: {} }),
      );

    expect(getShownUri()).toBe('blob://thumbnail');

    await failShownImage();
    expect(getShownUri()).toBe('proxy://https://img.test/x.png');

    await failShownImage();
    expect(queryByTestId('linkPreviewImage')).toBeNull();
    expect(queryByText('My Title')).not.toBeNull();

    // A recycled card tries again, even if only the original differs.
    await rerender(
      <LinkPreviewCard
        link={makeLink({ image: 'https://img.test/y.png', thumbnails })}
      />,
    );
    await failShownImage();
    expect(getShownUri()).toBe('proxy://https://img.test/y.png');
  });

  it('renders the thumbnail as a fixed-width side image when compact', async () => {
    const { getByTestId } = await render(
      <LinkPreviewCard
        compact
        link={makeLink({ image: 'https://img.test/x.png' })}
      />,
    );
    // Compact swaps the full-width banner (sized by aspect ratio) for a
    // fixed-width thumbnail.
    const style = StyleSheet.flatten(
      getByTestId('linkPreviewImage').props.style,
    );

    expect(style.width).toBe(COMPACT_IMAGE_WIDTH);
    expect(style.aspectRatio).toBeUndefined();
  });

  it('renders no image and only the host line when optional fields are empty', async () => {
    const { queryByTestId, queryAllByText } = await render(
      <LinkPreviewCard link={makeLink()} />,
    );

    expect(queryByTestId('linkPreviewImage')).toBeNull();
    // Title/description are omitted, leaving just the host text.
    expect(queryAllByText(/.+/)).toHaveLength(1);
  });
});
