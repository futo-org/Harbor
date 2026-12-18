import Link from '@docusaurus/Link';

type JoinButtonProps = {
  className?: string;
};

// The primary call to action, leading to the apps page
export function JoinButton({ className = '' }: JoinButtonProps) {
  return (
    <Link
      className={`rounded-full bg-primary-500 px-8 py-3 text-lg font-bold text-white shadow-lg hover:bg-primary-400 hover:text-white hover:no-underline ${className}`}
      to="/apps"
    >
      Join Harbor
    </Link>
  );
}
