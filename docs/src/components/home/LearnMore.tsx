import { Icon } from './Icon';

// The "Learn more →" label. Put it inside a link with the `group` class so
// the arrow moves on hover.
export function LearnMore() {
  return (
    <span className="flex items-center gap-1.5 font-bold text-primary-500">
      Learn more
      <Icon
        name="arrowRight"
        className="h-4 w-4 transition-transform group-hover:translate-x-1"
      />
    </span>
  );
}
