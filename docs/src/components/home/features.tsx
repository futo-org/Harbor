import type { Feature } from './Different';

// The answers to "What makes Harbor different". Line art on a 220×160
// viewBox; opacity carries the depth.
export const FEATURES: Feature[] = [
  {
    phrase: 'sovereign identity',
    body: 'Your identity is made of cryptographic keypairs that you create for free and keep yourself. It is not an account that a company can suspend. Nobody else can post as you, and nobody can take your name, your history, or your followers.',
    to: '/docs/protocol/overview#identities-and-keys',
    icon: (
      <>
        {/* Profile card */}
        <rect x="24" y="28" width="116" height="84" rx="12" />
        <circle cx="56" cy="60" r="14" />
        <path d="M84 52h40" opacity="0.6" />
        <path d="M84 68h28" opacity="0.6" />
        <path d="M40 96h64" opacity="0.35" />
        {/* Verified badge */}
        <circle cx="132" cy="40" r="11" />
        <path d="M127 40l4 4 7-8" />
        {/* Key held by the owner */}
        <circle cx="154" cy="112" r="16" />
        <path d="M166 100L200 66" />
        <path d="M184 82l9 9" />
        <path d="M192 74l7 7" />
      </>
    ),
  },
  {
    phrase: 'verifications',
    body: 'Verifications let you prove things about yourself in a way anyone can check. You publish a claim, and either an automated verifier or a person you choose confirms it by publishing a signed verification.',
    to: '/docs/features/verifications',
    icon: (
      <>
        {/* A profile and its claims, each confirmed */}
        <rect x="34" y="16" width="152" height="128" rx="14" />
        <circle cx="62" cy="46" r="12" />
        <path d="M86 40h48" opacity="0.6" />
        <path d="M86 54h30" opacity="0.35" />
        <path d="M52 84h70" opacity="0.6" />
        <circle className="viz-dot" cx="160" cy="84" r="9" />
        <path d="M156 84l3 3.5 5.5-6.5" />
        <path d="M52 116h54" opacity="0.6" />
        <circle
          className="viz-dot"
          cx="160"
          cy="116"
          r="9"
          style={{ animationDelay: '0.6s' }}
        />
        <path d="M156 116l3 3.5 5.5-6.5" />
      </>
    ),
  },
  {
    phrase: 'a web of trust',
    body: 'Build your own web of trust from your network. The people you trust, and the people they trust, help you tell real accounts from fakes without relying on a central authority.',
    to: '/docs/features/web-of-trust',
    icon: (
      <>
        {/* You */}
        <circle cx="110" cy="70" r="13" />
        <path d="M86 112c4-14 14-20 24-20s20 6 24 20" />
        {/* People who vouch for you */}
        <circle cx="34" cy="38" r="9" />
        <path d="M18 66c3-9 9-13 16-13s13 4 16 13" opacity="0.6" />
        <circle cx="186" cy="38" r="9" />
        <path d="M170 66c3-9 9-13 16-13s13 4 16 13" opacity="0.6" />
        <circle cx="46" cy="118" r="9" />
        <path d="M30 146c3-9 9-13 16-13s13 4 16 13" opacity="0.6" />
        <circle cx="176" cy="118" r="9" />
        <path d="M160 146c3-9 9-13 16-13s13 4 16 13" opacity="0.6" />
        {/* Their vouches */}
        <path className="viz-flow" d="M48 46l44 16" />
        <path
          className="viz-flow"
          d="M172 46l-44 16"
          style={{ animationDelay: '0.4s' }}
        />
        <path
          className="viz-flow"
          d="M60 116l24-14"
          style={{ animationDelay: '0.8s' }}
        />
        <path
          className="viz-flow"
          d="M162 116l-24-14"
          style={{ animationDelay: '1.2s' }}
        />
      </>
    ),
  },
  {
    phrase: 'no silos',
    body: 'You post to the world, not to a server. Every post goes to all the servers you use. If one shuts down or bans you, your audience can still reach you through the rest.',
    to: '/docs/guides/running-a-server',
    icon: (
      <>
        {/* The world */}
        <circle cx="62" cy="80" r="30" />
        <path d="M32 80h60" opacity="0.6" />
        <path d="M62 50c-12 11-12 49 0 60" opacity="0.6" />
        <path d="M62 50c12 11 12 49 0 60" opacity="0.6" />
        <path d="M37 65h50" opacity="0.35" />
        <path d="M37 95h50" opacity="0.35" />
        {/* Servers it reaches */}
        <rect x="154" y="22" width="46" height="26" rx="6" />
        <circle cx="165" cy="35" r="2.5" />
        <path d="M174 35h18" opacity="0.6" />
        <rect x="154" y="66" width="46" height="26" rx="6" />
        <circle cx="165" cy="79" r="2.5" />
        <path d="M174 79h18" opacity="0.6" />
        <rect x="154" y="110" width="46" height="26" rx="6" />
        <circle cx="165" cy="123" r="2.5" />
        <path d="M174 123h18" opacity="0.6" />
        {/* Fan-out with posts in flight */}
        <path className="viz-flow" d="M92 66c22-16 38-27 60-31" />
        <path
          className="viz-flow"
          d="M94 80h58"
          style={{ animationDelay: '0.5s' }}
        />
        <path
          className="viz-flow"
          d="M92 94c22 16 38 27 60 31"
          style={{ animationDelay: '1s' }}
        />
        <circle className="viz-dot" cx="122" cy="46" r="3.5" />
        <circle
          className="viz-dot"
          cx="122"
          cy="80"
          r="3.5"
          style={{ animationDelay: '0.45s' }}
        />
        <circle
          className="viz-dot"
          cx="122"
          cy="114"
          r="3.5"
          style={{ animationDelay: '0.9s' }}
        />
      </>
    ),
  },
  {
    phrase: 'moderation you choose',
    body: 'No single company decides what you see. Each server sets its own policy, and you pick the servers whose moderation you trust. You can change your mind at any time without losing anything.',
    to: '/docs/guides/running-a-server#content-moderation--removal',
    icon: (
      <>
        {/* Shield */}
        <path d="M58 20l38 14v28c0 24-16 41-38 52-22-11-38-28-38-52V34z" />
        <path d="M42 66l12 12 22-28" />
        {/* Policy switches you flip */}
        <rect x="120" y="40" width="72" height="20" rx="10" />
        <circle className="viz-knob-off" cx="180" cy="50" r="11" />
        <rect x="120" y="76" width="72" height="20" rx="10" />
        <circle
          className="viz-knob-on"
          cx="132"
          cy="86"
          r="11"
          style={{ animationDelay: '0.4s' }}
        />
        <rect x="120" y="112" width="72" height="20" rx="10" />
        <circle
          className="viz-knob-off"
          cx="180"
          cy="122"
          r="11"
          style={{ animationDelay: '0.8s' }}
        />
      </>
    ),
  },
  {
    phrase: 'a feed that answers to you',
    body: 'Your feed is ranked for you, not for advertisers. Harbor is built so that you choose the recommendation engine, see why it recommended something, and tune it or swap it out.',
    to: '/docs/protocol/grpc',
    icon: (
      <>
        {/* Social graph the engine walks */}
        <circle cx="40" cy="40" r="12" />
        <circle cx="96" cy="24" r="9" />
        <circle cx="72" cy="90" r="13" />
        <circle cx="126" cy="60" r="9" />
        <circle cx="44" cy="126" r="9" />
        <circle cx="108" cy="128" r="7" />
        <path d="M48 49l17 30" opacity="0.5" />
        <path d="M84 84l33-19" opacity="0.5" />
        <path d="M100 32l19 20" opacity="0.5" />
        <path d="M50 118l14-18" opacity="0.5" />
        <path d="M84 96l17 26" opacity="0.5" />
        {/* A liked post (app reaction glyph) */}
        <g transform="translate(150 18) scale(0.9)">
          <path
            className="viz-heart"
            d="M12 5.3C13 3.5 15 2.3 17 2.3C20.5 2.3 23 4.9 23 8.1C23 12.5 15.5 21.7 12 21.7C8.5 21.7 1 12.5 1 8.1C1 4.9 3.5 2.3 7 2.3C9 2.3 11 3.5 12 5.3Z"
            vectorEffect="non-scaling-stroke"
          />
        </g>
        {/* Tuning it */}
        <path d="M136 104h64" opacity="0.5" />
        <circle className="viz-slide-rev" cx="172" cy="104" r="8" />
        <path d="M136 130h64" opacity="0.5" />
        <circle
          className="viz-slide"
          cx="152"
          cy="130"
          r="8"
          style={{ animationDelay: '0.6s' }}
        />
      </>
    ),
  },
];
