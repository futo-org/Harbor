import type { v2 } from '@polycentric/react-native-sdk';
import { getKeyFingerprint } from '@/src/common/lib/polycentric-hooks/helpers';
import { useCurrentIdentity } from '@/src/common/lib/polycentric-hooks/PolycentricProvider';
import { useEventContentKind } from '@/src/common/lib/polycentric-hooks/useEventContentKind';
import { CalendarEventEmbed } from '@/src/features/calendar-events/card/CalendarEventEmbed';
import { usePostById } from '@/src/features/post/hooks/usePostById';
import { ClaimEmbed } from '@/src/features/verifications/claims/ClaimEmbed';
import ComposerPostEmbed from './ComposerPostEmbed';

type ComposerQuoteProps = { eventKey: v2.EventKey };

/** Preview of what the post quotes. New kinds go here */
export function ComposerQuote({ eventKey }: ComposerQuoteProps) {
  const { identityKey } = useCurrentIdentity();
  const { kind } = useEventContentKind(eventKey);

  switch (kind) {
    case 'post':
      return <PostQuote eventKey={eventKey} />;

    case 'calendarEvent':
      return <CalendarEventEmbed eventKey={eventKey} linkToEvent={false} />;

    case 'verificationClaim':
      return (
        <ClaimEmbed
          eventKey={eventKey}
          quotedBy={identityKey ?? undefined}
          preview
        />
      );

    default:
      return null;
  }
}

function PostQuote({ eventKey }: ComposerQuoteProps) {
  const { post } = usePostById(
    eventKey.identity,
    getKeyFingerprint(eventKey.signedBy),
    eventKey.sequence,
  );

  return post ? <ComposerPostEmbed post={post} intentText="Quoting" /> : null;
}
