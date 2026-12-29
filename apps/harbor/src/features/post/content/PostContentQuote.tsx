import { v2 } from '@polycentric/react-native-sdk';
import { useMemo } from 'react';
import type { PostData } from '@/src/common/lib/polycentric-hooks/helpers';
import { hexToBytes } from '@/src/common/lib/polycentric-hooks/helpers';
import { useEventContentKind } from '@/src/common/lib/polycentric-hooks/useEventContentKind';
import { CalendarEventEmbed } from '@/src/features/calendar-events/card/CalendarEventEmbed';
import { ClaimEmbed } from '@/src/features/verifications/claims/ClaimEmbed';
import { QuotedPost } from './QuotedPost';
import { QuoteUnavailable } from './QuoteUnavailable';

/** Embedded preview of what a post quotes. Rendered inside a parent Post
 *  when its `quoteId` is set. */
export function PostContentQuote({
  quoteId,
  quotePost,
  quotedBy,
}: {
  quoteId: string;
  /** Quoted post already resolved from the feed's `event_hints`;
   *  when set the fetch is skipped and the box renders immediately. */
  quotePost?: PostData;
  quotedBy?: string;
}) {
  const eventKey = useMemo(() => {
    try {
      return v2.EventKey.fromBinary(hexToBytes(quoteId));
    } catch {
      return null;
    }
  }, [quoteId]);

  if (!eventKey) return <QuoteUnavailable />;

  // A hinted quote is already decoded as a post, so it needs no query for its
  // type. `useEventContentKind`, and React hooks in general, shouldn't be called
  // conditionally, so the hook is placed in `QuoteEmbed`.
  if (quotePost) {
    return <QuotedPost eventKey={eventKey} quotePost={quotePost} />;
  }

  return <QuoteEmbed eventKey={eventKey} quotedBy={quotedBy} />;
}

function QuoteEmbed({
  eventKey,
  quotedBy,
}: {
  eventKey: v2.EventKey;
  quotedBy?: string;
}) {
  const { kind, isLoading } = useEventContentKind(eventKey);

  switch (kind) {
    case 'post':
      return <QuotedPost eventKey={eventKey} />;

    case 'calendarEvent':
      return <CalendarEventEmbed eventKey={eventKey} />;

    case 'verificationClaim':
      return <ClaimEmbed eventKey={eventKey} quotedBy={quotedBy} />;

    default:
      return <QuoteUnavailable isLoading={isLoading} />;
  }
}
