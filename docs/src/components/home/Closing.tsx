import Link from '@docusaurus/Link';
import { JoinButton } from '../landing/JoinButton';

const LINK_CLASS = 'font-bold text-primary-500 hover:text-primary-500';

export function Closing() {
  return (
    <section className="mx-auto max-w-6xl px-6 pb-20 md:pb-28">
      <div className="flex flex-col gap-8 border-0 border-t border-solid border-white/10 pt-16 md:flex-row md:items-end md:pt-20">
        <div className="flex-1">
          <h2 className="mt-0 mb-4 text-3xl font-extrabold md:text-[2.6rem] md:leading-[1.2]">
            Built in the open.
          </h2>
          <p className="m-0 max-w-2xl text-lg text-neutral-300">
            Harbor runs on the{' '}
            <Link className={LINK_CLASS} to="/docs/protocol/overview">
              Polycentric Protocol
            </Link>
            . Run your own server, build your own client, or{' '}
            <Link className={LINK_CLASS} to="/docs/protocol/verifiers">
              verify identities
            </Link>{' '}
            across platforms.
          </p>
          <p className="mt-4 mb-0 max-w-2xl text-lg text-neutral-300">
            FUTO pays for Harbor and currently treats it as a loss leader. We
            would like you to think well of us, and that is{' '}
            <Link
              className={LINK_CLASS}
              to="/docs/faq#how-will-harbor-make-money"
            >
              the whole business model for now
            </Link>
            .
          </p>
        </div>

        <JoinButton className="self-start md:self-auto" />
      </div>
    </section>
  );
}
