import useBaseUrl from '@docusaurus/useBaseUrl';
import { useEffect, useRef } from 'react';
import { JoinButton } from '../landing/JoinButton';
import { Icon } from './Icon';
import type { PostIntent } from './PostToolbar';

type JoinDialogProps = {
  // What the visitor tried on a sample post; the dialog is open while set
  intent: PostIntent | undefined;
  onClose: () => void;
};

export function JoinDialog({ intent, onClose }: JoinDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const logo = useBaseUrl('/img/logo.png');

  useEffect(() => {
    if (intent) ref.current?.showModal();
    else ref.current?.close();
  }, [intent]);

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: Escape already closes a modal dialog
    <dialog
      ref={ref}
      className="join-dialog w-[calc(100%-3rem)] max-w-md rounded-2xl border border-solid border-white/10 bg-neutral-975/75 p-0 text-white shadow-2xl backdrop-blur-xl backdrop:bg-neutral-975/60 backdrop:backdrop-blur-[2px]"
      onClose={onClose}
      // The padding lives on the inner box, so a click on the dialog itself
      // is a click on the backdrop
      onClick={(event) => {
        if (event.target === ref.current) onClose();
      }}
    >
      <div className="p-6 md:p-8">
        <div className="mb-4 flex items-center gap-3 pr-8">
          <img src={logo} alt="" className="h-10 w-10 shrink-0 rounded-full" />
          <h2 className="m-0 text-2xl leading-tight font-extrabold">
            Join Harbor to {intent}
          </h2>
        </div>

        <p className="mt-0 mb-6 text-neutral-100">
          These are sample posts. On Harbor you can post, reply and react for
          real. Joining takes a few seconds, with no email address or phone
          number.
        </p>

        <div className="flex flex-wrap items-center gap-2">
          <JoinButton />
          <button
            type="button"
            className="cursor-pointer rounded-full border-0 bg-transparent px-5 py-3 text-base font-bold text-neutral-100/70 hover:bg-white/10 hover:text-white"
            onClick={onClose}
          >
            Not now
          </button>
        </div>
      </div>

      <button
        type="button"
        className="absolute top-5 right-5 flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent text-neutral-100/70 hover:bg-white/10 hover:text-white"
        onClick={onClose}
      >
        <Icon name="close" strokeWidth={2.5} className="h-5 w-5" />
        <span className="sr-only">Close</span>
      </button>
    </dialog>
  );
}
