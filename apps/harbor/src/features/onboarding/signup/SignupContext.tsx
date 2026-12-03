import { router, usePathname } from 'expo-router';
import { useState } from 'react';
import { create } from 'zustand';
import { useOnboardingLinks } from '@/src/features/onboarding/hooks/useOnboardingLinks';
import { redirectIfLoggedIn } from '@/src/features/onboarding/redirectIfLoggedIn';
import type { PolycentricClient } from '@polycentric/react-native-sdk';
import { getNextStep, isLastStep, type SignupRoute } from './flow';
import { usePolycentricContext } from '@/src/common/lib/polycentric-hooks/context';
import { draftProfileUpdate } from '@/src/features/profile/lib/updateProfile';
import { invalidateQuery } from '@/src/common/query/hooks/useQuery';
import { profileQueryKey } from '@/src/features/profile/hooks/useProfile';

type ModerationLevel = 1 | 2 | 3;

interface ModerationSettings {
  violence: ModerationLevel;
  sexuallySuggestive: ModerationLevel;
  hate: ModerationLevel;
}

interface SignupData {
  displayName: string;
  about: string;
  avatarUri: string | null;
  moderation: ModerationSettings;
}

interface SignupStore {
  data: SignupData;
  setDisplayName: (displayName: string) => void;
  setAbout: (about: string) => void;
  setAvatarUri: (uri: string | null) => void;
  setModeration: (moderation: ModerationSettings) => void;
  reset: () => void;
}

const defaultData: SignupData = {
  displayName: '',
  about: '',
  avatarUri: null,
  moderation: {
    violence: 2,
    sexuallySuggestive: 2,
    hate: 2,
  },
};

const useSignupStore = create<SignupStore>((set) => ({
  data: defaultData,
  setDisplayName: (displayName) =>
    set((s) => ({ data: { ...s.data, displayName } })),
  setAbout: (about) => set((s) => ({ data: { ...s.data, about } })),
  setAvatarUri: (avatarUri) => set((s) => ({ data: { ...s.data, avatarUri } })),
  setModeration: (moderation) =>
    set((s) => ({ data: { ...s.data, moderation } })),
  reset: () => set({ data: defaultData }),
}));

export function useSignup() {
  const pathname = usePathname();
  const [submitting, setSubmitting] = useState(false);
  // Where the signup prompt was opened from, carried across the steps.
  const links = useOnboardingLinks();
  const { client, refreshCurrentIdentity } = usePolycentricContext();
  const { data, setDisplayName, setAbout, setAvatarUri, setModeration, reset } =
    useSignupStore();

  const currentStep = pathname as SignupRoute;
  const currentIsLastStep = isLastStep(currentStep);

  const goToNextStep = () => {
    const nextStep = getNextStep(currentStep);
    if (nextStep) {
      router.navigate(links.to(nextStep));
    }
  };

  const close = () => {
    reset();
    router.dismissAll();
    router.back();
  };

  const finish = async () => {
    if (!client) {
      console.error('Client not available');
      return;
    }

    setSubmitting(true);

    try {
      // Bail if the user was logged in between starting the onboarding flow and now
      if (await redirectIfLoggedIn(client)) {
        reset();
        return;
      }

      await initializeIdentity(client, data);
      await client.sync();
      await refreshCurrentIdentity();
      invalidateQuery(client, profileQueryKey(client.activeIdentityKey));
      reset();
      // Back to the screen the signup prompt was opened from, if any.
      router.dismissTo(links.landing);
    } catch (error) {
      console.error('Failed to create identity:', error);
      setSubmitting(false);
    }
  };

  return {
    data,
    setDisplayName,
    setAbout,
    setAvatarUri,
    setModeration,
    currentStep,
    isLastStep: currentIsLastStep,
    goToNextStep,
    close,
    finish,
    submitting,
  };
}

/** Locally create a new identity along with its initial profile. */
async function initializeIdentity(
  client: PolycentricClient,
  initialData: SignupData,
): Promise<void> {
  // Generate new identity
  const { login, keyPair, genesisEvent, identityContent, serializedContent } =
    await client.loginManager.beginSignup();

  // Persist genesis identity event
  await client.commitEvent({
    owner: login.identity,
    signedEvent: genesisEvent,
    content: identityContent,
    contentBytes: serializedContent.contentBytes,
  });

  // Create and persist initial profile event and its blobs
  const initialProfile = await draftProfileUpdate(client, {
    name: initialData.displayName,
    description: initialData.about,
    avatarUri: initialData.avatarUri,
  });

  const { event, contentBytes } = await client.buildEvent({
    identityKey: login.identity,
    collection: initialProfile.collection,
    signer: login.publicKey,
    content: initialProfile.content,
  });

  const signedEvent = await client.signEvent(event, keyPair);

  if (initialProfile.blobs) {
    for (const { digest, bytes } of initialProfile.blobs) {
      await client.fileStore.put(login.identity, digest, bytes);
    }
  }

  await client.commitEvent({
    owner: login.identity,
    signedEvent,
    content: initialProfile.content,
    contentBytes,
  });

  // Use the new identity
  await client.loginManager.finishSignup(login);
  await client.loginAs(login);
}
