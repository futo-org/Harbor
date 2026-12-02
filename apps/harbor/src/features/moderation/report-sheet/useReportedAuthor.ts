import {
  hexToBytes,
  useCurrentIdentity,
  useUsername,
} from '@/src/common/lib/polycentric-hooks';
import useBlocks from '@/src/features/block/hooks/useBlocks';
import { useProfileModeration } from '@/src/features/profile/hooks/useProfileModeration';
import { v2 } from '@polycentric/react-native-sdk';

/** Whoever published the reported event, or null if the id does not decode. */
function eventAuthor(eventId: string): string | null {
  try {
    return v2.EventKey.fromBinary(hexToBytes(eventId)).identity || null;
  } catch {
    return null;
  }
}

/** The user behind a reported event, and whether a block can be offered. */
export function useReportedAuthor(eventId: string | null): {
  author: string | null;
  name: string;
  /** False on your own content or someone already blocked. */
  canBlock: boolean;
} {
  const { identityKey: self } = useCurrentIdentity();
  const author = eventId ? eventAuthor(eventId) : null;
  const alreadyBlocked = useBlocks((s) => s.isBlocked(author ?? ''));
  const { obscured } = useProfileModeration(author);
  const username = useUsername(author);
  // A name hidden behind a moderation label stays hidden here too.
  const name = obscured ? 'user' : username;

  return {
    author,
    name,
    canBlock: !!author && author !== self && !alreadyBlocked,
  };
}
