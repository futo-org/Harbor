import { PostAvatar, PostByline } from './PostAuthor';
import { type PostIntent, PostToolbar } from './PostToolbar';

type HeroPostProps = {
  onIntent: (intent: PostIntent) => void;
};

// The pitch, dressed as a Harbor post.
export function HeroPost({ onIntent }: HeroPostProps) {
  return (
    <div className="flex max-w-[52rem] gap-3 self-start rounded-2xl bg-neutral-975/10 p-4 backdrop-blur-xl md:gap-4 md:p-5">
      <PostAvatar onOpen={() => onIntent('follow')} />

      <div className="min-w-0 flex-1">
        <PostByline age="now" onOpen={() => onIntent('follow')} />

        <p className="mt-1 mb-2 text-base md:text-xl">
          Harbor is a social network that no single company controls. You post,
          follow people, reply and react like you would anywhere else.
        </p>

        <PostToolbar
          emojis={['2764', '1f525', '2693', '1f44f']}
          onIntent={onIntent}
        />
      </div>
    </div>
  );
}
