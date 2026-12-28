import { readFileSync } from 'node:fs';

const env = process.env;
export const registry = env.REGISTRY || 'oci.futo.org/harbor';
const [host, ...path] = registry.split('/');
const base = `https://${host}/v2/${path.join('/')}`;

const accept = [
  'application/vnd.oci.image.manifest.v1+json',
  'application/vnd.oci.image.index.v1+json',
  'application/vnd.docker.distribution.manifest.v2+json',
].join(', ');

// Harbor challenges even anonymous pulls: fetch a pull token per repo.
const tokens = new Map();
const pullToken = async (challenge, repo) => {
  const params = Object.fromEntries(
    [...challenge.matchAll(/(\w+)="([^"]*)"/g)].map(([, k, v]) => [k, v]),
  );
  const url = new URL(params.realm);
  if (params.service) url.searchParams.set('service', params.service);
  url.searchParams.set('scope', `repository:${[...path, repo].join('/')}:pull`);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`token ${repo}: ${response.status}`);
  const { token, access_token } = await response.json();
  tokens.set(repo, token ?? access_token);
  return tokens.get(repo);
};

const request = async (route, method = 'GET') => {
  const repo = route.replace(/\/(manifests|blobs)\/.*$/, '');
  const send = (token) =>
    fetch(`${base}/${route}`, {
      method,
      headers: token
        ? { accept, authorization: `Bearer ${token}` }
        : { accept },
    });
  let response = await send(tokens.get(repo));
  const challenge = response.headers.get('www-authenticate');
  if (response.status === 401 && challenge?.startsWith('Bearer ')) {
    tokens.delete(repo);
    response = await send(await pullToken(challenge, repo));
  }
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`${method} ${route}: ${response.status}`);
  return response;
};

export const digest = async (repo, tag) =>
  (await request(`${repo}/manifests/${tag}`, 'HEAD'))?.headers.get(
    'docker-content-digest',
  );

// The chart's config blob is its Chart.yaml: appVersion is the commit.
export const chartAt = async (name, tag) => {
  const manifest = await (
    await request(`charts/${name}/manifests/${tag}`)
  )?.json();
  if (!manifest) return null;
  const config = await (
    await request(`charts/${name}/blobs/${manifest.config.digest}`)
  ).json();
  return {
    version: config.version,
    commit: config.appVersion,
    built: manifest.annotations?.['org.opencontainers.image.created'] ?? '',
  };
};

// The image a chart of ours deploys, null when it is someone else's.
export const imageOf = (chart) => {
  const values = readFileSync(`deploy/charts/${chart}/values.yaml`, 'utf8');
  const repository = values.match(/^\s*repository:\s*(\S+)/m)?.[1] ?? '';

  return repository.startsWith(`${registry}/`)
    ? repository.slice(registry.length + 1)
    : null;
};
