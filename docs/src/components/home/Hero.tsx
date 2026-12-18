import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import { JoinButton } from '../landing/JoinButton';
import { Boats } from './Boats';
import { HeroPost } from './HeroPost';
import { Icon } from './Icon';
import type { PostIntent } from './PostToolbar';

type HeroProps = {
  // Opens the join prompt for an action tried on the sample post
  onIntent: (intent: PostIntent) => void;
};

export function Hero({ onIntent }: HeroProps) {
  const { siteConfig } = useDocusaurusContext();

  return (
    // The minimum heights keep the text clear of the cards on short screens.
    // The art's upward beam is 2 units right of its centre, so the background
    // (and the boats on it) shift 0.1vmax left to put the beam behind the logo.
    <header
      id="homepage-hero"
      className="relative h-svh min-h-[54rem] overflow-hidden md:h-screen md:min-h-[50rem] bg-[url('/img/harbor-scene-splash.svg')] bg-cover bg-[position:calc(50%-0.1vmax)_center] text-white"
    >
      <Boats />

      {/* Fades the sea into the page */}
      <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(26,31,41,0)_78%,#1a1f29_90%)]" />

      {/* Runs down from the navbar at full size, wherever the sun ends up */}
      <div className="absolute inset-x-0 top-0 mx-auto flex max-w-6xl flex-col gap-5 px-6 pt-36 md:gap-6 md:pt-48">
        <h1 className="m-0 max-w-3xl text-5xl text-balance leading-[1.1] font-extrabold text-shadow-sm md:text-[4.25rem]">
          {siteConfig.tagline}
        </h1>

        <HeroPost onIntent={onIntent} />

        <JoinButton className="self-start" />
      </div>

      {/* Shows there is more below the fold. The box is one screen tall, so
          the arrow stays on the first screen when the hero runs taller. */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 h-svh">
        <a
          className="scroll-cue pointer-events-auto absolute right-6 bottom-6 flex h-11 w-11 items-center justify-center rounded-full bg-neutral-975/40 text-white backdrop-blur-xl hover:bg-neutral-975/60 hover:text-white"
          href="#different"
        >
          <Icon name="chevronDown" className="h-5 w-5" />
          <span className="sr-only">Scroll to what makes Harbor different</span>
        </a>
      </div>
    </header>
  );
}
