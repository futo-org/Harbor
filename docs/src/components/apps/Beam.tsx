import { SplashOverlay } from '../landing/SplashOverlay';

// A soft copy of the lighthouse beam in harbor-splash-alt.svg, laid over the
// painted one so it can sway and pulse.
export function Beam() {
  return (
    <SplashOverlay>
      <defs>
        <linearGradient
          id="beam-fade"
          gradientUnits="userSpaceOnUse"
          x1="974"
          y1="820"
          x2="0"
          y2="820"
        >
          <stop offset="0" stopColor="#fff" stopOpacity="0.45" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <radialGradient id="lamp-glow">
          <stop offset="0" stopColor="#fff" stopOpacity="0.9" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
      </defs>

      <path
        className="beam-sweep"
        d="M974 820L0 674V960Z"
        fill="url(#beam-fade)"
      />
      <circle
        className="beam-lamp"
        cx="984"
        cy="826"
        r="34"
        fill="url(#lamp-glow)"
      />
    </SplashOverlay>
  );
}
