// Stroke glyphs on a 24×24 grid. The post actions are the app's own
// (apps/harbor/src/common/components/HarborSvg.tsx).
const GLYPHS = {
  arrowRight: ['M5 12h14', 'M13 6l6 6-6 6'],
  chevronDown: ['M6 9l6 6 6-6'],
  chevronUp: ['M6 15l6-6 6 6'],
  close: ['M6 6l12 12', 'M18 6L6 18'],
  reaction: [
    'M12 5.3C13 3.5 15 2.3 17 2.3C20.5 2.3 23 4.9 23 8.1C23 12.5 15.5 21.7 12 21.7C8.5 21.7 1 12.5 1 8.1C1 4.9 3.5 2.3 7 2.3C9 2.3 11 3.5 12 5.3Z',
  ],
  reply: [
    'M1 11.4a10.2 10.2 0 0 0 1.1 4.6 10.4 10.4 0 0 0 9.3 5.7 10.2 10.2 0 0 0 4.6-1.1L22 22.7q1.2.5.7-.7L20.7 16a10.2 10.2 0 0 0 1.1-4.6 10.4 10.4 0 0 0-5.7-9.3 10.2 10.2 0 0 0-4.6-1.1h-.6a10.4 10.4 0 0 0-9.8 9.8v.6z',
  ],
  repost: [
    'M1 8.65l3.3-3.3q.7-.7 1.4 0L9 8.65',
    'M12 19h-3a4 4 0 0 1-4-4V5.4',
    'M23 15.35l-3.3 3.3q-.7.7-1.4 0L15 15.35',
    'M12 5h3a4 4 0 0 1 4 4v9.6',
  ],
};

export type IconName = keyof typeof GLYPHS;

type IconProps = {
  name: IconName;
  strokeWidth?: number;
  className?: string;
};

export function Icon({ name, strokeWidth = 3, className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {GLYPHS[name].map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}
