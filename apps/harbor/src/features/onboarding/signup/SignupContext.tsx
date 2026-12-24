import {
  type PolycentricActor,
  type PolycentricClient,
  SyncStrategy,
} from '@polycentric/react-native-sdk';
import { router } from 'expo-router';
import { useState } from 'react';
import { create } from 'zustand';
import { usePolycentric } from '@/src/common/lib/polycentric-hooks/context';
import { invalidateQuery } from '@/src/common/query/hooks/useQuery';
import { useOnboardingLinks } from '@/src/features/onboarding/hooks/useOnboardingLinks';
import { profileQueryKey } from '@/src/features/profile/hooks/useProfile';
import { draftProfileUpdate } from '@/src/features/profile/lib/updateProfile';

interface SignupStore {
  displayName: string;
  setDisplayName: (displayName: string) => void;
  reset: () => void;
}

const useSignupStore = create<SignupStore>((set) => ({
  displayName: '',
  setDisplayName: (displayName) => set({ displayName }),
  reset: () => set({ displayName: '' }),
}));

export function useSignup() {
  const [submitting, setSubmitting] = useState(false);
  const links = useOnboardingLinks();
  const { client } = usePolycentric();
  const { displayName, setDisplayName, reset } = useSignupStore();

  const finish = async () => {
    if (!client) {
      console.error('Client not available');
      return;
    }

    setSubmitting(true);

    try {
      const actor = await initializeIdentity(client, displayName);

      await actor.sync(SyncStrategy.FULL_PUSH);

      invalidateQuery(client, profileQueryKey(actor.identity));

      // Navigate back to the intended landing page logged in as the newly
      // created identity.
      await client.loginAs(actor);
      router.dismissTo(links.landing);
      reset();
    } catch (error) {
      console.error('Failed to create identity:', error);
      setSubmitting(false);
    }
  };

  return {
    displayName,
    setDisplayName,
    finish,
    submitting,
  };
}

/** Locally create a new identity along with its initial profile. */
async function initializeIdentity(
  client: PolycentricClient,
  displayName: string,
): Promise<PolycentricActor> {
  // Generate new identity
  const { login, genesisEvent, identityContent, serializedContent, actor } =
    await client.loginManager.beginSignup();

  // Persist genesis identity event
  await actor.commitEvent({
    signedEvent: genesisEvent,
    content: identityContent,
    contentBytes: serializedContent.contentBytes,
  });

  // Create and persist initial profile event
  const initialProfile = await draftProfileUpdate(client, {
    name: displayName,
    description: '',
  });

  const { event, contentBytes } = await actor.buildEvent({
    collection: initialProfile.collection,
    content: initialProfile.content,
  });

  const signedEvent = await actor.signEvent(event);

  await actor.commitEvent({
    signedEvent,
    content: initialProfile.content,
    contentBytes,
  });

  // Use the new identity
  await client.loginManager.finishSignup(login);

  return actor;
}
