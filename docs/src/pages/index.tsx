import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import Layout from '@theme/Layout';
import { useState } from 'react';
import { Closing } from '../components/home/Closing';
import { Different } from '../components/home/Different';
import { FEATURES } from '../components/home/features';
import { Hero } from '../components/home/Hero';
import { JoinDialog } from '../components/home/JoinDialog';
import type { PostIntent } from '../components/home/PostToolbar';
import { Why } from '../components/home/Why';

export default function Home() {
  const { siteConfig } = useDocusaurusContext();
  // The action last tried on a sample post
  const [intent, setIntent] = useState<PostIntent>();

  return (
    <Layout description={siteConfig.tagline}>
      <div className="landing-page bg-neutral-900 text-white">
        <Hero onIntent={setIntent} />

        <main>
          <Why />

          <Different features={FEATURES} />

          <Closing />

          <JoinDialog intent={intent} onClose={() => setIntent(undefined)} />
        </main>
      </div>
    </Layout>
  );
}
