import useBaseUrl from '@docusaurus/useBaseUrl';

type PostAuthorProps = {
  // Opening the author's profile needs the app
  onOpen: () => void;
};

const BUTTON_CLASS =
  'cursor-pointer border-0 bg-transparent p-0 text-left text-white [font:inherit]';

export function PostAvatar({ onOpen }: PostAuthorProps) {
  const logo = useBaseUrl('/img/logo.png');

  return (
    <button
      type="button"
      className={`${BUTTON_CLASS} shrink-0 self-start rounded-full transition-opacity hover:opacity-80`}
      aria-label="Harbor's profile"
      onClick={onOpen}
    >
      <img src={logo} alt="" className="block h-10 w-10 rounded-full" />
    </button>
  );
}

type PostBylineProps = PostAuthorProps & {
  age: string;
};

export function PostByline({ age, onOpen }: PostBylineProps) {
  return (
    <button type="button" className={`${BUTTON_CLASS} group`} onClick={onOpen}>
      <span className="font-bold group-hover:underline">Harbor</span>{' '}
      <span className="text-neutral-100/70">· {age}</span>
    </button>
  );
}
