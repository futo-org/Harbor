import { act, render } from '@testing-library/react-native';
import { createElement } from 'react';
import { Text, type ViewInstance } from 'react-native';
import { useOnScreen } from './useOnScreen.web';

it('tracks visibility independently for two components', async () => {
  const descriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'IntersectionObserver',
  );
  let notify: IntersectionObserverCallback;
  Object.defineProperty(globalThis, 'IntersectionObserver', {
    configurable: true,
    value: jest.fn((callback: IntersectionObserverCallback) => {
      notify = callback;
      return { observe: jest.fn(), unobserve: jest.fn() };
    }),
  });

  const firstRef = { current: {} as ViewInstance };
  const secondRef = { current: {} as ViewInstance };
  function First() {
    const onScreen = useOnScreen(firstRef);
    return createElement(
      Text,
      null,
      onScreen ? 'first visible' : 'first hidden',
    );
  }
  function Second() {
    const onScreen = useOnScreen(secondRef);
    return createElement(
      Text,
      null,
      onScreen ? 'second visible' : 'second hidden',
    );
  }

  try {
    const first = await render(createElement(First));
    const second = await render(createElement(Second));
    expect(first.getByText('first hidden')).toBeTruthy();
    expect(second.getByText('second hidden')).toBeTruthy();

    await act(async () => {
      notify(
        [
          {
            target: firstRef.current,
            isIntersecting: true,
            intersectionRatio: 1,
          },
        ] as unknown as IntersectionObserverEntry[],
        {} as IntersectionObserver,
      );
    });
    expect(first.getByText('first visible')).toBeTruthy();
    expect(second.getByText('second hidden')).toBeTruthy();

    await act(async () => {
      notify(
        [
          {
            target: firstRef.current,
            isIntersecting: false,
            intersectionRatio: 0,
          },
          {
            target: secondRef.current,
            isIntersecting: true,
            intersectionRatio: 1,
          },
        ] as unknown as IntersectionObserverEntry[],
        {} as IntersectionObserver,
      );
    });
    expect(first.getByText('first hidden')).toBeTruthy();
    expect(second.getByText('second visible')).toBeTruthy();
  } finally {
    if (descriptor)
      Object.defineProperty(globalThis, 'IntersectionObserver', descriptor);
    else Reflect.deleteProperty(globalThis, 'IntersectionObserver');
  }
});
