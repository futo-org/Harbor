import { Fragment } from 'react';
import { InlineLink } from '@/src/common/components/primitives/InlineLink';
import { Text } from '@/src/common/components/primitives/Text';
import { Routes } from '@/src/common/constants/routes';
import { markReturnAvailable } from '@/src/common/lib/navigation/openWithReturn';
import {
  getKeyFingerprint,
  type PostData,
} from '@/src/common/lib/polycentric-hooks/helpers';

export function PostStatsRow({ post }: { post: PostData }) {
  const fingerprint = getKeyFingerprint(post.signedBy);

  if (!fingerprint) return null;

  const sequence = String(post.sequence);
  const quoteCount = post.quoteCount ?? 0;
  const repostCount = post.repostCount ?? 0;

  const stats = [
    {
      count: quoteCount,
      label: quoteCount === 1 ? 'Quote' : 'Quotes',
      route: Routes.tabs.postQuotes(post.identity, fingerprint, sequence),
    },
    {
      count: repostCount,
      label: repostCount === 1 ? 'Repost' : 'Reposts',
      route: Routes.tabs.postReposts(post.identity, fingerprint, sequence),
    },
  ].filter(({ count }) => count > 0);

  if (stats.length === 0) return null;

  return (
    <Text color="muted">
      {stats.map(({ count, label, route }, index) => (
        <Fragment key={label}>
          {index > 0 ? ' · ' : null}
          <InlineLink
            href={route}
            underlineOnHover={false}
            onPress={markReturnAvailable}
          >
            <Text fontWeight="semibold">{count}</Text> {label}
          </InlineLink>
        </Fragment>
      ))}
    </Text>
  );
}
