const mockNavigate = jest.fn();
jest.mock('expo-router', () => ({
  Link: () => null,
  router: { navigate: (href: unknown) => mockNavigate(href) },
}));

jest.mock('@/src/common/theme/provider', () => ({
  useTheme: () => ({
    theme: { atoms: new Proxy({}, { get: () => ({}) }) },
  }),
}));

const mockLinkPress = jest.fn();
jest.mock('@/src/common/components/ExternalLinkPressable', () => ({
  useExternalLinkPress: (url: string) => ({
    onPress: () => mockLinkPress(url),
  }),
}));

import { fireEvent, render } from '@testing-library/react-native';
import { Text } from 'react-native';
import { PostText } from './PostText';

type Json = string | { children?: Json[] | null } | Json[] | null;

function textOf(node: Json): string {
  if (node === null) return '';
  if (typeof node === 'string') return node;
  if (Array.isArray(node)) return node.map(textOf).join('');
  return textOf(node.children ?? null);
}

const LONG = 'word '.repeat(80).trim();
const TEN_LINES = Array.from({ length: 10 }, (_, i) => `line ${i + 1}`).join(
  '\n',
);
const EIGHT_LINES = TEN_LINES.split('\n').slice(0, 8).join('\n');

describe('PostText', () => {
  beforeEach(() => jest.clearAllMocks());

  describe('preview', () => {
    it('shows a short post whole, with no toggle', async () => {
      const screen = await render(
        <PostText content="hello world" expandable />,
      );

      expect(textOf(screen.toJSON())).toBe('hello world');
      expect(screen.queryByText('Show more')).toBeNull();
    });

    it('cuts a long post at 240 characters', async () => {
      const screen = await render(<PostText content={LONG} expandable />);

      expect(textOf(screen.toJSON())).toBe(`${LONG.slice(0, 240)}… Show more`);
    });

    it('cuts a post with many lines after the eighth', async () => {
      const screen = await render(<PostText content={TEN_LINES} expandable />);

      expect(textOf(screen.toJSON())).toBe(`${EIGHT_LINES}… Show more`);
    });

    it('shows a post of exactly eight lines whole', async () => {
      const screen = await render(
        <PostText content={EIGHT_LINES} expandable />,
      );

      expect(textOf(screen.toJSON())).toBe(EIGHT_LINES);
      expect(screen.queryByText('Show more')).toBeNull();
    });

    it('applies whichever limit is reached first', async () => {
      const content = `${'a'.repeat(300)}${'\n'.repeat(9)}end`;
      const screen = await render(<PostText content={content} expandable />);

      expect(textOf(screen.toJSON())).toBe(`${'a'.repeat(240)}… Show more`);
    });

    it('drops a link that does not fit instead of cutting it', async () => {
      const content = `${'a'.repeat(230)} https://example.com/some/long/path`;
      const screen = await render(<PostText content={content} expandable />);

      expect(textOf(screen.toJSON())).toBe(`${'a'.repeat(230)} … Show more`);
    });
  });

  describe('Show more', () => {
    it('sits inside the body text, not below it', async () => {
      const screen = await render(<PostText content={LONG} expandable />);

      const root = screen.toJSON();
      expect(Array.isArray(root)).toBe(false);
      expect(root).toMatchObject({ type: 'Text' });
      expect(
        (root as { children: Json[] }).children.some(
          (child) => typeof child === 'object' && textOf(child) === 'Show more',
        ),
      ).toBe(true);
    });

    it('expands a long post', async () => {
      const screen = await render(<PostText content={LONG} expandable />);

      await fireEvent.press(screen.getByText('Show more'));

      expect(textOf(screen.toJSON())).toBe(LONG);
      expect(screen.queryByText('Show more')).toBeNull();
    });

    it('expands a post with many lines', async () => {
      const screen = await render(<PostText content={TEN_LINES} expandable />);

      await fireEvent.press(screen.getByText('Show more'));

      expect(textOf(screen.toJSON())).toBe(TEN_LINES);
      expect(screen.queryByText('Show more')).toBeNull();
    });

    it('does not pass the press on to the surrounding card', async () => {
      const screen = await render(<PostText content={LONG} expandable />);
      const stopPropagation = jest.fn();

      await fireEvent.press(screen.getByText('Show more'), {
        stopPropagation,
      });

      expect(stopPropagation).toHaveBeenCalled();
    });

    it('comes before the trailing element', async () => {
      const screen = await render(
        <PostText content={LONG} expandable trailing={<Text>pill</Text>} />,
      );

      expect(textOf(screen.toJSON())).toBe(
        `${LONG.slice(0, 240)}… Show more pill`,
      );
    });
  });

  describe('not expandable', () => {
    it('shows a long post whole', async () => {
      const screen = await render(<PostText content={LONG} />);

      expect(textOf(screen.toJSON())).toBe(LONG);
      expect(screen.queryByText('Show more')).toBeNull();
    });

    it('shows every line', async () => {
      const screen = await render(<PostText content={TEN_LINES} />);

      expect(textOf(screen.toJSON())).toBe(TEN_LINES);
    });

    it('caps the text at 2000 characters, with no toggle', async () => {
      const screen = await render(<PostText content={'a'.repeat(2500)} />);

      expect(textOf(screen.toJSON())).toBe(`${'a'.repeat(2000)}…`);
      expect(screen.queryByText('Show more')).toBeNull();
    });
  });

  describe('accessibility label', () => {
    it('is the shown text, without the toggle', async () => {
      const screen = await render(<PostText content={TEN_LINES} expandable />);

      expect(screen.toJSON()).toMatchObject({
        props: { accessibilityLabel: `${EIGHT_LINES}…` },
      });
    });
  });

  describe('links', () => {
    it('opens an external link', async () => {
      const screen = await render(
        <PostText content="see https://example.com now" />,
      );

      await fireEvent.press(screen.getByText('https://example.com'));

      expect(mockLinkPress).toHaveBeenCalledWith('https://example.com');
    });

    it('searches for a hashtag', async () => {
      const screen = await render(<PostText content="hello #world" />);

      await fireEvent.press(screen.getByText('#world'), {
        stopPropagation: jest.fn(),
      });

      expect(mockNavigate).toHaveBeenCalledWith(
        expect.objectContaining({ params: { q: 'world' } }),
      );
    });
  });
});
