import metascraper from 'metascraper';
import metascraperDescription from 'metascraper-description';
import metascraperImage from 'metascraper-image';
import metascraperTitle from 'metascraper-title';
import metascraperUrl from 'metascraper-url';
import type { LinkMetadata } from './scrape.js';

const readMetadata = metascraper([
  metascraperTitle(),
  metascraperDescription(),
  metascraperImage(),
  metascraperUrl(),
]);

export const extractMetadata = async (
  options: metascraper.MetascraperOptions,
): Promise<LinkMetadata> => {
  const { title, description, image, url } = await readMetadata(options);

  // Metascraper returns null for missing fields despite declaring them optional.
  return {
    title: title ?? undefined,
    description: description ?? undefined,
    image: image ?? undefined,
    url: url ?? undefined,
  };
};
