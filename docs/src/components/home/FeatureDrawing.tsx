import { type ReactNode, useId } from 'react';

// Where each drawing's colour wash starts and ends, on the 220×160 viewBox.
// Cycled by position so neighbours differ, without random values that would
// change between server and browser.
const GRADIENT_DIRECTIONS = [
  { x1: 20, y1: 10, x2: 200, y2: 150 },
  { x1: 200, y1: 20, x2: 20, y2: 140 },
  { x1: 110, y1: 160, x2: 110, y2: 0 },
  { x1: 0, y1: 80, x2: 220, y2: 80 },
  { x1: 200, y1: 150, x2: 20, y2: 10 },
  { x1: 110, y1: 0, x2: 110, y2: 160 },
];

type FeatureDrawingProps = {
  // Line art on a 220×160 viewBox
  icon: ReactNode;
  // Picks the gradient direction
  index: number;
  className?: string;
};

export function FeatureDrawing({
  icon,
  index,
  className,
}: FeatureDrawingProps) {
  const gradientId = useId();

  return (
    <svg
      viewBox="0 0 220 160"
      fill="none"
      stroke={`url(#${gradientId})`}
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`drop-shadow-[0_0_5px_rgba(79,184,255,0.35)] ${className ?? ''}`}
      aria-hidden="true"
    >
      <defs>
        {/* Soft neon blue wash across the whole drawing */}
        <linearGradient
          id={gradientId}
          gradientUnits="userSpaceOnUse"
          {...GRADIENT_DIRECTIONS[index % GRADIENT_DIRECTIONS.length]}
        >
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.5" stopColor="#b4e4ff" />
          <stop offset="1" stopColor="#4fb8ff" />
        </linearGradient>
      </defs>
      {icon}
    </svg>
  );
}
