import Link from '@docusaurus/Link';
import { LearnMore } from './LearnMore';

// The three points from the docs introduction (content/intro.md)
const ANSWERS = [
  {
    title: 'Your account is yours.',
    body: 'No company holds it, so no company can suspend it or take it away.',
    to: '/docs/how-it-works#your-identity-is-a-set-of-keys',
  },
  {
    title: 'No single server.',
    body: 'If one server shuts down or bans you, people still see your posts from the others.',
    to: '/docs/how-it-works#your-posts-go-to-several-servers',
  },
  {
    title: 'Your feed, your rules.',
    body: 'You choose what gets hidden, and nothing is quietly hidden for you.',
    to: '/docs/features/moderation',
  },
];

export function Why() {
  return (
    // Pulled up over the sea so the cards start just below the boats
    <section className="relative mx-auto -mt-[max(12vh,calc(50vh-22vmax))] grid max-w-6xl gap-6 px-6 pb-20 md:grid-cols-3 md:pb-28">
      {ANSWERS.map((answer) => (
        <Link
          key={answer.title}
          className="group flex flex-col rounded-2xl bg-neutral-975/20 p-6 text-white shadow-xl backdrop-blur-xl transition-colors hover:bg-neutral-975/40 hover:text-white hover:no-underline"
          to={answer.to}
        >
          <h3 className="mt-0 mb-2 text-2xl font-extrabold">{answer.title}</h3>
          <p className="mt-0 mb-4 flex-1">{answer.body}</p>

          <LearnMore />
        </Link>
      ))}
    </section>
  );
}
