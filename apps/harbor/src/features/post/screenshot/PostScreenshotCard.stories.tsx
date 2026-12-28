import { COLLECTION, v2 } from '@polycentric/react-native-sdk';
import type { Meta, StoryObj } from '@storybook/react-native';
import { useState } from 'react';
import { View } from 'react-native';
import {
  bytesToHex,
  type PostData,
} from '@/src/common/lib/polycentric-hooks/helpers';
import { useCurrentIdentity } from '@/src/common/lib/polycentric-hooks/PolycentricProvider';
import { createThemedStyles } from '@/src/common/theme/createThemedStyles';
import { themes } from '@/src/common/theme/themes';
import { Atoms } from '@/src/common/theme/tokens';
import { PostScreenshotCard } from './PostScreenshotCard';

type StoryArgs = Pick<PostData, 'content' | 'links'> & {
  quotedContent?: string;
  isReply?: boolean;
};

const meta = {
  title: 'Post/PostScreenshotCard',
  args: {
    content:
      'Spent the weekend moving my notes off three different apps into one folder of plain text files. Search is instant, sync is boring, and nothing is going to shut down on me.',
    links: [],
  },
  argTypes: {
    content: { control: 'text' },
    quotedContent: { control: 'text' },
    isReply: { control: 'boolean' },
  },
  decorators: [
    (Story) => {
      const styles = useStyles();

      return (
        <View style={styles.story}>
          <Story />
        </View>
      );
    },
  ],
  render: (args) => <SampleCard {...args} />,
} satisfies Meta<StoryArgs>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Text: Story = {};

export const LinkPreview: Story = {
  args: {
    content: 'Good read on why local-first software ages better.',
    links: [
      {
        title: 'Local-first software: you own your data, in spite of the cloud',
        description:
          'Cloud apps make collaboration easy, but they take ownership of your data away from you.',
        url: 'https://www.inkandswitch.com/essay/local-first/',
      },
    ],
  },
};

export const Quote: Story = {
  args: {
    content: 'A year later and this still holds up.',
    quotedContent:
      'Hot take: the best feature an app can have is an export button that gives you files you can open without the app.',
  },
};

export const Reply: Story = {
  args: {
    content:
      'Same here. The only thing I miss is backlinks, and a grep alias covers most of that.',
    isReply: true,
  },
};

function SampleCard({ content, links, quotedContent, isReply }: StoryArgs) {
  const { identityKey } = useCurrentIdentity();
  const [pendingImages] = useState(() => new Set<string>());

  // Signed out, the posts have no author
  const identity = identityKey ?? '';
  const post: PostData = {
    ...buildSamplePost('story-post', identity, Date.UTC(2026, 11, 17, 14, 32)),
    content,
    links,
    replyCount: 12,
    upvoteCount: 48,
    repostCount: 5,
    quoteCount: 2,
    reactionTallies: [
      { emoji: '❤️', positive: true, count: 21 },
      { emoji: '👍', positive: true, count: 14 },
      { emoji: '😂', positive: true, count: 9 },
      { emoji: '😮', positive: true, count: 4 },
    ],
    ...(isReply && {
      reply: {
        parentId: bytesToHex(
          v2.EventKey.toBinary(
            v2.EventKey.create({
              collection: COLLECTION.FEED,
              identity,
              sequence: 1n,
            }),
          ),
        ),
      },
    }),
    ...(quotedContent && {
      quoteId: 'story-quoted-post',
      quotePost: {
        ...buildSamplePost(
          'story-quoted-post',
          identity,
          Date.UTC(2025, 10, 3, 9, 15),
        ),
        content: quotedContent,
      },
    }),
  };

  return <PostScreenshotCard post={post} pendingImages={pendingImages} />;
}

function buildSamplePost(
  id: string,
  identity: string,
  createdAt: number,
): PostData {
  return {
    id,
    identity,
    signedBy: { keyType: 0, key: new Uint8Array() },
    sequence: '1',
    content: '',
    createdAt,
    images: [],
    links: [],
    signedEvent: { signature: new Uint8Array(), eventBytes: new Uint8Array() },
  };
}

const useStyles = createThemedStyles((theme, define) =>
  define({
    // The other theme's page background, so the card's edges show
    story: [
      Atoms.flex_1,
      Atoms.items_center,
      Atoms.justify_center,
      Atoms.p_xl,
      themes[theme.scheme === 'dark' ? 'light' : 'dark'].atoms.box.primary.bg,
    ],
  }),
);
