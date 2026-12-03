import { hexToBytes } from '@/src/common/lib/polycentric-hooks/helpers';
import { useCurrentIdentity } from '@/src/common/lib/polycentric-hooks/PolycentricProvider';
import useBlocks from '@/src/features/block/hooks/useBlocks';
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
  /** False on your own content or someone already blocked. */
  canBlock: boolean;
} {
  const { identityKey: self } = useCurrentIdentity();
  const author = eventId ? eventAuthor(eventId) : null;
  const alreadyBlocked = useBlocks((s) => s.isBlocked(author ?? ''));

  return {
    author,
    canBlock: !!author && author !== self && !alreadyBlocked,
  };
}
