import useBaseUrl from '@docusaurus/useBaseUrl';
import { Icon } from './Icon';

export type PostIntent = 'react' | 'reply' | 'repost' | 'follow';

// As in the app: the icon stays muted and hover adds a tinted pill
// (neutral for react, accent for reply, success for repost).
const ACTION_CLASS =
  'flex cursor-pointer items-center gap-2 rounded-full border-0 bg-transparent px-3 py-1.5 text-sm text-neutral-100/70 transition-colors';

// The app's toolbar icon size
const ICON_CLASS = 'h-[18px] w-[18px]';

type PostToolbarProps = {
  // Twemoji file names in static/img/emoji
  emojis: string[];
  onIntent: (intent: PostIntent) => void;
};

export function PostToolbar({ emojis, onIntent }: PostToolbarProps) {
  const emojiBase = useBaseUrl('/img/emoji/');

  return (
    <div className="-ml-3 flex items-center gap-1">
      <button
        type="button"
        className={`${ACTION_CLASS} hover:bg-[#7f899f]/20`}
        aria-label="React"
        onClick={() => onIntent('react')}
      >
        <Icon name="reaction" strokeWidth={2} className={ICON_CLASS} />
      </button>

      <button
        type="button"
        className={`${ACTION_CLASS} hover:bg-[#ff6a00]/20`}
        aria-label="Reply"
        onClick={() => onIntent('reply')}
      >
        <Icon name="reply" strokeWidth={2} className={ICON_CLASS} />
      </button>

      <button
        type="button"
        className={`${ACTION_CLASS} hover:bg-[#34ae2f]/20`}
        aria-label="Repost"
        onClick={() => onIntent('repost')}
      >
        <Icon name="repost" strokeWidth={2} className={ICON_CLASS} />
      </button>

      <div className="flex-1" />

      <button
        type="button"
        className="group flex cursor-pointer items-center border-0 bg-transparent p-0"
        aria-label="Reactions"
        onClick={() => onIntent('react')}
      >
        {emojis.map((code, i) => (
          <img
            key={code}
            src={`${emojiBase}${code}.svg`}
            alt=""
            className={`relative ${ICON_CLASS} transition-[margin] ${i > 0 ? '-ml-1.5 group-hover:ml-0.5' : ''}`}
            style={{ zIndex: emojis.length - i }}
          />
        ))}
      </button>
    </div>
  );
}
