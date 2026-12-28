import type { ReactNode } from 'react';

type SplashOverlayProps = {
  className?: string;
  children: ReactNode;
};

// An SVG layer in a splash artwork's 2048×2048 coordinates. The slice viewBox
// lines it up with the bg-cover background behind it.
export function SplashOverlay({
  className = '',
  children,
}: SplashOverlayProps) {
  return (
    <svg
      viewBox="0 0 2048 2048"
      preserveAspectRatio="xMidYMid slice"
      className={`absolute inset-0 h-full w-full ${className}`}
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}
