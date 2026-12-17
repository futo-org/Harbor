import type { v2 } from '@polycentric/react-native-sdk';
import { useCallback, useEffect, useState } from 'react';
import { toast } from '@/src/common/components/toast/useToast';
import { formatImageImportErrorOrFallback } from '@/src/common/lib/images/ImageImportError';
import { usePolycentric } from '@/src/common/lib/polycentric-hooks/context';
import { invalidateQuery } from '@/src/common/query/hooks/useQuery';
import { forceResolveAlias } from '../alias/useAliasResolutionStore';
import { updateProfile } from '../lib/updateProfile';
import { profileQueryKey } from './useProfile';

interface ProfileRef {
  description: string | null;
  alias: string | null;
  avatar: v2.ImageSet | null;
  banner: v2.ImageSet | null;
}

export type BannerDraft =
  | { kind: 'unchanged' }
  | { kind: 'picked'; uri: string }
  | { kind: 'removed' };

export type ProfileEditState = {
  editing: boolean;
  setEditing: (value: boolean) => void;
  nameDraft: string;
  setNameDraft: (value: string) => void;
  descriptionDraft: string;
  setDescriptionDraft: (value: string) => void;
  aliasDraft: string;
  setAliasDraft: (value: string) => void;
  avatarUri: string | null;
  setAvatarUri: (value: string | null) => void;
  bannerDraft: BannerDraft;
  setBannerDraft: (value: BannerDraft) => void;
  saving: boolean;
  /** Set when a save was rejected because the alias failed verification. */
  aliasError: string | null;
  /** Resolves to true if the profile was committed, false if it was rejected. */
  handleSave: () => Promise<boolean>;
  handleCancel: () => void;
};

export function useProfileEdit(
  username: string,
  profile: ProfileRef,
  identityKey: string,
): ProfileEditState {
  const { client, requireActor } = usePolycentric();

  const [editing, setEditing] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [descriptionDraft, setDescriptionDraft] = useState('');
  const [aliasDraft, setAliasDraft] = useState('');
  const [avatarUri, setAvatarUri] = useState<string | null>(null);
  const [bannerDraft, setBannerDraft] = useState<BannerDraft>({
    kind: 'unchanged',
  });
  const [saving, setSaving] = useState(false);
  const [aliasError, setAliasError] = useState<string | null>(null);

  useEffect(() => {
    setNameDraft(username);
  }, [username]);

  useEffect(() => {
    setDescriptionDraft(profile.description ?? '');
  }, [profile.description]);

  useEffect(() => {
    setAliasDraft(profile.alias ?? '');
  }, [profile.alias]);

  // Editing the alias clears any stale verification error.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `aliasDraft` is the reset trigger, not a capture
  useEffect(() => {
    setAliasError(null);
  }, [aliasDraft]);

  const handleSave = useCallback(async (): Promise<boolean> => {
    setSaving(true);

    try {
      const actor = requireActor();

      // Verify a non-empty alias actually points back to this identity before
      // committing — otherwise the saved alias would never verify on view, and
      // we'd be publishing an unusable alias. An empty
      // alias just clears it, no verification needed.
      const alias = aliasDraft.trim();
      const original = (profile.alias ?? '').trim();

      if (alias && alias !== original) {
        // Forced: the user may have just published their polycentric.json.
        const resolved = await forceResolveAlias(alias);

        if (!resolved || resolved.toLowerCase() !== identityKey.toLowerCase()) {
          setAliasError("This alias isn't linked to your profile.");
          return false;
        }
      }

      await updateProfile(actor, {
        name: nameDraft,
        description: descriptionDraft,
        avatarUri,
        avatar: profile.avatar,
        bannerUri: bannerDraft.kind === 'picked' ? bannerDraft.uri : null,
        banner: bannerDraft.kind === 'removed' ? null : profile.banner,
        alias: aliasDraft,
      });
      await actor.sync();
      invalidateQuery(client, profileQueryKey(actor.identity));
      setEditing(false);

      return true;
    } catch (err) {
      console.error('Failed to save profile:', err);
      toast.error(
        formatImageImportErrorOrFallback(err, 'Failed to save profile'),
      );

      return false;
    } finally {
      setSaving(false);
    }
  }, [
    client,
    requireActor,
    identityKey,
    nameDraft,
    descriptionDraft,
    aliasDraft,
    avatarUri,
    bannerDraft,
    profile,
  ]);

  const handleCancel = useCallback(() => {
    setNameDraft(username);
    setDescriptionDraft(profile.description ?? '');
    setAliasDraft(profile.alias ?? '');
    setAvatarUri(null);
    setBannerDraft({ kind: 'unchanged' });
    setEditing(false);
  }, [username, profile.description, profile.alias]);

  return {
    editing,
    setEditing,
    nameDraft,
    setNameDraft,
    descriptionDraft,
    setDescriptionDraft,
    aliasDraft,
    setAliasDraft,
    avatarUri,
    setAvatarUri,
    bannerDraft,
    setBannerDraft,
    saving,
    aliasError,
    handleSave,
    handleCancel,
  };
}
