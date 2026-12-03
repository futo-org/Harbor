jest.mock('@/src/common/theme/provider', () => ({
  useTheme: () => ({
    theme: {
      scheme: 'light',
      colors: {
        accent: '#000',
        success: '#000',
        muted: '#000',
        box: new Proxy({}, { get: () => ({ bg_subtle: '#000' }) }),
      },
      atoms: {
        box: new Proxy({}, { get: () => new Proxy({}, { get: () => ({}) }) }),
      },
    },
  }),
}));
jest.mock('@/src/common/theme/tokens', () => ({
  Atoms: new Proxy({}, { get: () => ({}) }),
  Spacing: new Proxy({}, { get: () => 8 }),
}));

jest.mock('@/src/common/components/primitives/Text', () => {
  const react = require('react');
  const { Text } = require('react-native');
  return {
    Text: ({ children }: { children?: unknown }) =>
      react.createElement(Text, null, children),
  };
});
jest.mock('@/src/common/components/primitives/Button', () => {
  const react = require('react');
  const { Text } = require('react-native');
  return {
    Button: ({
      title,
      onPress,
      disabled,
    }: {
      title: string;
      onPress?: () => void;
      disabled?: boolean;
    }) =>
      react.createElement(
        Text,
        { onPress: disabled ? undefined : onPress },
        title,
      ),
  };
});

jest.mock('@/src/common/components/Icon', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('@/src/common/components/composites/ImageDropOverlay', () => ({
  ImageDropOverlay: () => null,
}));

jest.mock('@/src/common/components/sheet/Sheet', () => {
  const react = require('react');
  const { Text, View } = require('react-native');
  const Sheet = ({
    open,
    header,
    children,
  }: {
    open?: boolean;
    header?: unknown;
    children?: unknown;
  }) =>
    open === false ? null : react.createElement(View, null, header, children);
  Sheet.Header = ({
    title,
    onClose,
  }: {
    title?: string;
    onClose: () => void;
  }) =>
    react.createElement(
      View,
      null,
      react.createElement(Text, { testID: 'sheet-title' }, title),
      react.createElement(
        Text,
        { testID: 'sheet-back', onPress: onClose },
        '<',
      ),
    );
  Sheet.Content = ({ children }: { children?: unknown }) =>
    react.createElement(View, null, children);
  return { Sheet };
});

const mockToast = { success: jest.fn(), error: jest.fn() };
jest.mock('@/src/common/components/toast/useToast', () => ({
  useToast: () => mockToast,
}));

const mockNavigate = jest.fn();
jest.mock('expo-router', () => ({
  router: { navigate: (...args: unknown[]) => mockNavigate(...args) },
}));

jest.mock('react-native-reanimated', () => {
  const { View } = require('react-native');
  const chain: Record<string, unknown> = {};
  chain.duration = () => chain;
  chain.delay = () => chain;
  return { __esModule: true, default: { View }, FadeInDown: chain };
});

jest.mock('@/src/common/lib/polycentric-hooks/PolycentricProvider', () => ({
  useCurrentIdentity: () => ({ identityKey: 'me' }),
}));

import type { DecodedClaim } from '../../hooks/useClaimById';

const EXISTING_CLAIM: DecodedClaim = {
  id: 'aabb',
  schemaName: 'Freeform',
  fields: [],
  images: [],
  identity: 'me',
  keyFingerprint: 'fp',
  sequence: 7n,
  createdAt: 0n,
};

jest.mock('../../hooks/useClaimsList', () => ({
  useClaimsList: () => ({
    claims: [EXISTING_CLAIM],
    isLoading: false,
    refresh: jest.fn(),
  }),
}));

const mockRequestSubmit = jest.fn(async () => undefined);
jest.mock('../../hooks/useRequestVerification', () => ({
  __esModule: true,
  default: () => ({ isPending: false, submit: mockRequestSubmit }),
}));

jest.mock('../../hooks/useCreateClaim', () => ({
  __esModule: true,
  default: undefined,
}));

type FormProps = {
  onSubmitted: (ref: {
    identity: string;
    keyFingerprint: string;
    sequence: string;
  }) => void;
  alsoRequestFrom?: string[];
  initialValues?: Record<string, string>;
};
let mockFormProps: FormProps | null = null;
jest.mock('./ClaimCreateForm', () => ({
  ClaimCreateForm: (props: FormProps) => {
    mockFormProps = props;
    return null;
  },
}));

jest.mock('@/src/features/calendar-events/card/CalendarEventCard', () => ({
  CalendarEventCard: () => null,
}));
let mockOnScanned: ((link: unknown) => void) | null = null;
jest.mock('./ClaimCreateScan', () => ({
  ClaimCreateScan: ({ onScanned }: { onScanned: (link: unknown) => void }) => {
    mockOnScanned = onScanned;
    return null;
  },
}));
jest.mock('./ClaimCreateLinkEvent', () => ({
  ClaimCreateLinkEvent: () => null,
}));
jest.mock('./ClaimCreateEventPicker', () => ({
  ClaimCreateEventPicker: () => null,
}));
jest.mock('./ClaimCreateEventNew', () => ({
  ClaimCreateEventNew: () => null,
}));
jest.mock('./ClaimCreatePlatformPicker', () => ({
  ClaimCreatePlatformPicker: () => null,
}));
jest.mock('./ClaimCreatePlatformLink', () => ({
  ClaimCreatePlatformLink: () => null,
}));
jest.mock('./ClaimCreatePlatformOAuth', () => ({
  ClaimCreatePlatformOAuth: () => null,
}));

jest.mock('../ClaimListItem', () => {
  const react = require('react');
  const { Text } = require('react-native');
  return {
    ClaimListItem: ({
      claim,
      onPress,
    }: {
      claim: DecodedClaim;
      onPress?: () => void;
    }) =>
      react.createElement(
        Text,
        { testID: `claim-${claim.sequence}`, onPress },
        claim.schemaName,
      ),
  };
});

import { act, fireEvent, render } from '@testing-library/react-native';
import * as React from 'react';
import { ClaimCreateSheet } from './ClaimCreateSheet';

const onClose = jest.fn();

function renderSheet(requestFrom?: string) {
  // RNTL v14 render is async.
  return render(
    <ClaimCreateSheet open onClose={onClose} requestFrom={requestFrom} />,
  );
}

const CLAIM_REF = { identity: 'me', keyFingerprint: 'fp', sequence: '1' };

beforeEach(() => {
  jest.clearAllMocks();
  mockFormProps = null;
});

describe('ClaimCreateSheet without a verifier', () => {
  it('starts at the claim type step', async () => {
    const screen = await renderSheet();
    expect(screen.getByTestId('sheet-title')).toHaveTextContent(
      'Create a claim',
    );
  });

  it('offers attendance claims, which start by choosing the event', async () => {
    const screen = await renderSheet();
    await fireEvent.press(screen.getByText('Attendance'));

    expect(screen.getByTestId('sheet-title')).toHaveTextContent(
      'Choose the event',
    );
  });

  it('navigates to the claim view with the share prompt after creating', async () => {
    const screen = await renderSheet();
    await fireEvent.press(screen.getByText('Occupation'));
    expect(screen.getByTestId('sheet-title')).toHaveTextContent('Occupation');

    await act(async () => mockFormProps!.onSubmitted(CLAIM_REF));

    expect(mockToast.success).toHaveBeenCalledWith('Claim created');
    expect(onClose).toHaveBeenCalled();
    expect(mockNavigate).toHaveBeenCalledWith(
      '/me/verifications/fp/1?requestVerification=1',
    );
  });
});

describe('ClaimCreateSheet with a verifier', () => {
  it('starts at the new/existing chooser', async () => {
    const screen = await renderSheet('them');
    expect(screen.getByTestId('sheet-title')).toHaveTextContent(
      'Request a verification',
    );
    expect(screen.getByText('New claim')).toBeTruthy();
    expect(screen.getByText('Existing claim')).toBeTruthy();
  });

  it('requests verification of an existing claim without navigating', async () => {
    const screen = await renderSheet('them');
    await fireEvent.press(screen.getByText('Existing claim'));
    expect(screen.getByTestId('sheet-title')).toHaveTextContent(
      'Choose a claim',
    );

    await fireEvent.press(screen.getByTestId('claim-7'));

    expect(mockRequestSubmit).toHaveBeenCalledWith({
      claimId: 'aabb',
      identity: 'them',
    });
    expect(mockToast.success).toHaveBeenCalledWith('Verification requested');
    expect(onClose).toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('creates a new claim without navigating', async () => {
    const screen = await renderSheet('them');
    await fireEvent.press(screen.getByText('New claim'));
    await fireEvent.press(screen.getByText('Occupation'));

    await act(async () => mockFormProps!.onSubmitted(CLAIM_REF));

    expect(mockToast.success).toHaveBeenCalledWith(
      'Claim created — verification requested',
    );
    expect(onClose).toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('stays open and shows an error when the request fails', async () => {
    mockRequestSubmit.mockRejectedValueOnce(new Error('offline'));
    const screen = await renderSheet('them');
    await fireEvent.press(screen.getByText('Existing claim'));

    await fireEvent.press(screen.getByTestId('claim-7'));

    expect(mockToast.error).toHaveBeenCalledWith('offline');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('back retraces the steps, then closes', async () => {
    const screen = await renderSheet('them');
    await fireEvent.press(screen.getByText('Existing claim'));
    expect(screen.getByTestId('sheet-title')).toHaveTextContent(
      'Choose a claim',
    );

    await fireEvent.press(screen.getByTestId('sheet-back'));
    expect(screen.getByTestId('sheet-title')).toHaveTextContent(
      'Request a verification',
    );

    await fireEvent.press(screen.getByTestId('sheet-back'));
    expect(onClose).toHaveBeenCalled();
  });
});

describe('ClaimCreateSheet for a calendar event', () => {
  const calendarEvent = {
    id: 'ab12',
    identity: 'alice',
    keyFingerprint: 'cafe',
    sequence: '3',
    title: 'Harbor meetup',
    startAt: 0,
    allDay: false,
    hosts: ['alice', 'me'],
  };

  it('asks the hosts to verify, but not ourselves', async () => {
    await render(
      <ClaimCreateSheet open onClose={onClose} calendarEvent={calendarEvent} />,
    );

    expect(mockFormProps!.alsoRequestFrom).toEqual(['alice']);

    await act(async () => mockFormProps!.onSubmitted(CLAIM_REF));

    expect(mockToast.success).toHaveBeenCalledWith(
      'Claim created — verification requested',
    );
    // No share prompt, as the hosts have been asked
    expect(mockNavigate).toHaveBeenCalledWith(
      expect.not.stringContaining('requestVerification'),
    );
  });
});

describe('ClaimCreateSheet with a claim link', () => {
  it('starts on the form with the values filled in', async () => {
    const { CLAIM_TYPES } = jest.requireActual('../../utils/forms');
    const claimType = CLAIM_TYPES.find(
      (type: { name: string }) => type.name === 'Skill',
    );

    const screen = await render(
      <ClaimCreateSheet
        open
        onClose={onClose}
        link={{ claimType, values: { skill: 'Welding' } }}
      />,
    );

    expect(screen.getByTestId('sheet-title')).toHaveTextContent('Skill');
    expect(mockFormProps?.initialValues).toEqual({ skill: 'Welding' });
  });
});

describe('ClaimCreateSheet scanning a code', () => {
  it('opens the scanned claim prefilled and asks who the code says', async () => {
    const { CLAIM_TYPES } = jest.requireActual('../../utils/forms');
    const claimType = CLAIM_TYPES.find(
      (type: { name: string }) => type.name === 'Skill',
    );

    const screen = await renderSheet();
    await fireEvent.press(screen.getByText('Scan a code'));
    expect(screen.getByTestId('sheet-title')).toHaveTextContent('Scan a code');

    await act(async () =>
      mockOnScanned?.({
        claimType,
        values: { skill: 'Welding' },
        requestFrom: 'verifier',
      }),
    );

    expect(screen.getByTestId('sheet-title')).toHaveTextContent('Skill');
    expect(mockFormProps?.initialValues).toEqual({ skill: 'Welding' });

    await act(async () => mockFormProps?.onSubmitted(CLAIM_REF));

    expect(mockToast.success).toHaveBeenCalledWith(
      'Claim created — verification requested',
    );
  });
});
