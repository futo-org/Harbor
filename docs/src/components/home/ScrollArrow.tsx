import { Icon } from './Icon';

type ScrollArrowProps = {
  direction: 'up' | 'down';
  label: string;
  className: string;
  // Fades out when there is nowhere to go in this direction
  disabled: boolean;
  onClick: () => void;
};

// A round arrow button at one end of the scroll track
export function ScrollArrow({
  direction,
  label,
  className,
  disabled,
  onClick,
}: ScrollArrowProps) {
  return (
    <button
      type="button"
      className={`absolute flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border-0 bg-white/10 text-white transition-[opacity,background-color] duration-300 hover:bg-white/25 ${
        disabled ? 'pointer-events-none opacity-0' : 'pointer-events-auto'
      } ${className}`}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon
        name={direction === 'up' ? 'chevronUp' : 'chevronDown'}
        className="h-4 w-4"
      />
      <span className="sr-only">{label}</span>
    </button>
  );
}
