import { fireEvent, render } from '@testing-library/react-native';
import { Linking, Text } from 'react-native';
import { useActionMenuSheetStore } from './ActionMenu/ActionMenuSheet';
import { ExternalLinkPressable } from './ExternalLinkPressable';

let mockIsWeb = false;
jest.mock('@/src/common/util/platform', () => ({
  get isWeb() {
    return mockIsWeb;
  },
}));

const mockCopyToClipboard = jest.fn();
jest.mock('@/src/common/lib/useCopyToClipboard', () => ({
  useCopyToClipboard: () => ({ copyToClipboard: mockCopyToClipboard }),
}));

const mockNativeShareUrl = jest.fn();
jest.mock('@/src/common/util/nativeShareUrl', () => ({
  nativeShareUrl: (url: string) => mockNativeShareUrl(url),
}));

// Not rendered here, and TrueSheet ships ESM that Jest can't load.
jest.mock('@/src/common/components/sheet/Sheet', () => ({}));

const URL = 'https://example.com/path';

describe('ExternalLinkPressable', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockIsWeb = false;
    useActionMenuSheetStore.setState({ items: [], open: false });
  });

  it('on web, renders an anchor that opens the url in a new tab', async () => {
    mockIsWeb = true;

    const { toJSON } = await render(
      <ExternalLinkPressable url={URL}>
        <Text>link</Text>
      </ExternalLinkPressable>,
    );

    expect(toJSON()).toMatchObject({
      props: { href: URL, hrefAttrs: { target: '_blank' } },
    });
  });

  it('on native, opens the url when pressed', async () => {
    const openURL = jest
      .spyOn(Linking, 'openURL')
      .mockResolvedValue(true as never);
    const { getByText } = await render(
      <ExternalLinkPressable url={URL}>
        <Text>link</Text>
      </ExternalLinkPressable>,
    );

    await fireEvent.press(getByText('link'));
    expect(openURL).toHaveBeenCalledWith(URL);
  });

  it('on native, a long press opens a sheet to open, copy or share the url', async () => {
    const openURL = jest
      .spyOn(Linking, 'openURL')
      .mockResolvedValue(true as never);
    const { getByText } = await render(
      <ExternalLinkPressable url={URL}>
        <Text>link</Text>
      </ExternalLinkPressable>,
    );

    await fireEvent(getByText('link'), 'longPress');

    const { open, items } = useActionMenuSheetStore.getState();

    expect(open).toBe(true);
    expect(items).toMatchObject([
      { label: 'Open link' },
      { label: 'Copy link' },
      { label: 'Share link' },
    ]);
    expect(openURL).not.toHaveBeenCalled();

    for (const item of items) if (item) item.onPress();

    expect(openURL).toHaveBeenCalledWith(URL);
    expect(mockCopyToClipboard).toHaveBeenCalledWith(URL);
    expect(mockNativeShareUrl).toHaveBeenCalledWith(URL);
  });
});
