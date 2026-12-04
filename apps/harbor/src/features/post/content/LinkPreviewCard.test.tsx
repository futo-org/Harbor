import type { v2 } from '@polycentric/react-native-sdk';
import { fireEvent, render } from '@testing-library/react-native';
import { Linking, StyleSheet } from 'react-native';
import { COMPACT_IMAGE_WIDTH, LinkPreviewCard } from './LinkPreviewCard';

let mockIsWeb = false;
jest.mock('@/src/common/util/platform', () => ({
  get isWeb() {
    return mockIsWeb;
  },
}));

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
    mockIsWeb = false;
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

  it('on web, renders an anchor that opens the url in a new tab', async () => {
    mockIsWeb = true;
    const { toJSON } = await render(
      <LinkPreviewCard link={makeLink({ url: 'https://example.com/path' })} />,
    );

    expect(toJSON()).toMatchObject({
      props: {
        href: 'https://example.com/path',
        hrefAttrs: { target: '_blank' },
      },
    });
  });

  it('on native, opens the url when pressed', async () => {
    const openURL = jest
      .spyOn(Linking, 'openURL')
      .mockResolvedValue(true as never);
    const { getByText } = await render(
      <LinkPreviewCard link={makeLink({ url: 'https://example.com/path' })} />,
    );

    // Press the card via its host text; the tap bubbles to the card's handler.
    await fireEvent.press(getByText('example.com'));
    expect(openURL).toHaveBeenCalledWith('https://example.com/path');
  });
});
