import Link from '@docusaurus/Link';
import { type ReactNode, useRef } from 'react';
import { FeatureDrawing } from './FeatureDrawing';
import { useScrollStep } from './hooks/useScrollStep';
import { LearnMore } from './LearnMore';
import { ScrollArrow } from './ScrollArrow';

export type Feature = {
  // Finishes the sentence "What makes Harbor different is …"
  phrase: string;
  body: string;
  to: string;
  icon: ReactNode;
};

// Glow colours from the two splash artworks, one per answer in turn
const GLOWS = [
  'rgba(255, 106, 0, 0.3)',
  'rgba(111, 114, 176, 0.4)',
  'rgba(196, 74, 45, 0.4)',
  'rgba(79, 184, 255, 0.22)',
  'rgba(245, 208, 140, 0.25)',
  'rgba(139, 142, 195, 0.4)',
];

type DifferentProps = {
  features: Feature[];
};

// One screen that stays put while its answer changes as you scroll through
// the section: "What makes Harbor different is …".
export function Different({ features }: DifferentProps) {
  const ref = useRef<HTMLElement>(null);
  const {
    progress,
    step: active,
    scrollToStep,
  } = useScrollStep(ref, features.length);

  return (
    <section
      ref={ref}
      id="different"
      className="relative"
      // Scroll room: about two thirds of a screen per answer
      style={{ height: `${features.length * 65 + 35}vh` }}
    >
      <div className="sticky top-0 flex h-screen items-center overflow-hidden">
        {/* A glow behind the drawing that changes colour with each answer */}
        {GLOWS.map((glow, i) => (
          <div
            key={glow}
            className={`pointer-events-none absolute inset-0 transition-opacity duration-300 ${
              i === active % GLOWS.length ? '' : 'opacity-0'
            }`}
            style={{
              background: `radial-gradient(34rem 22rem at 78% 50%, ${glow}, transparent 70%)`,
            }}
            aria-hidden="true"
          />
        ))}

        {/* A full-height track on the left edge that fills as you scroll,
            with an arrow at each end to step through the answers */}
        <div className="pointer-events-none absolute inset-0 mx-auto max-w-6xl">
          <ScrollArrow
            direction="up"
            label="Previous"
            className="top-6 left-4 xl:-left-10"
            disabled={active === 0}
            onClick={() => scrollToStep(active - 1)}
          />
          <div
            className="absolute inset-y-18 left-8 w-1 overflow-hidden rounded-full bg-white/15 xl:-left-6"
            aria-hidden="true"
          >
            <div
              className="w-full rounded-full bg-primary-500"
              style={{ height: `${progress * 100}%` }}
            />
          </div>
          <ScrollArrow
            direction="down"
            label="Next"
            className="bottom-6 left-4 xl:-left-10"
            disabled={active === features.length - 1}
            onClick={() => scrollToStep(active + 1)}
          />
          {/* Which answer you are on, at the foot of the track */}
          <span
            className="absolute bottom-6 left-15 flex h-9 items-center text-sm font-bold text-neutral-100/60 tabular-nums xl:left-1"
            aria-hidden="true"
          >
            {active + 1} of {features.length}
          </span>
        </div>

        <div className="relative mx-auto w-full max-w-6xl pr-6 pl-18 xl:pl-6">
          <p className="mt-0 mb-2 text-2xl font-extrabold text-neutral-100/70 md:mb-4 md:text-4xl">
            What makes Harbor different
          </p>

          {/* The answers share one grid cell and cross-fade */}
          <div className="grid">
            {features.map((feature, i) => (
              <div
                key={feature.phrase}
                // Waiting answers sit a little below, passed ones a little above
                className={`col-start-1 row-start-1 grid items-start gap-8 transition-[opacity,translate] duration-300 md:grid-cols-[3fr_2fr] md:gap-16 ${
                  i === active ? '' : 'pointer-events-none opacity-0'
                } ${i > active ? 'translate-y-10' : ''} ${
                  i < active ? '-translate-y-10' : ''
                }`}
                aria-hidden={i !== active}
              >
                <div>
                  <h2 className="mt-0 mb-6 text-4xl leading-[1.1] font-extrabold text-balance md:text-[4.25rem]">
                    is {feature.phrase}.
                  </h2>
                  <p className="mt-0 mb-6 max-w-xl text-lg md:text-xl">
                    {feature.body}
                  </p>
                  <Link
                    className="group inline-flex hover:no-underline"
                    to={feature.to}
                    tabIndex={i === active ? undefined : -1}
                  >
                    <LearnMore />
                  </Link>
                </div>

                <FeatureDrawing
                  icon={feature.icon}
                  index={i}
                  // The drawing grows into place as its answer arrives
                  className={`h-40 w-full transition-[scale] duration-300 md:h-72 md:self-center ${
                    i === active ? '' : 'scale-75'
                  }`}
                />
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
