// The services deploy.yml builds, and the paths a change to each is in.
// A path is a prefix or a regex.

const RUST = [
  'Cargo.toml',
  'Cargo.lock',
  'services/common/',
  '.forgejo/actions/rust-binaries/',
  '.forgejo/actions/rust-env/',
  '.forgejo/actions/r2-cache/',
];
const NODE = [
  'pnpm-lock.yaml',
  '.forgejo/actions/setup-pnpm/',
  '.forgejo/actions/js-build/',
];
const WORKSPACE = [
  ...NODE,
  'pnpm-workspace.yaml',
  'package.json',
  'tools/',
  'patches/',
];
// What builds the SDKs a service imports.
const SDKS = [
  '.forgejo/actions/plan/',
  '.forgejo/actions/ci-images/',
  '.forgejo/actions/wasm-build/',
  '.forgejo/actions/sdk-build/',
  '.forgejo/scripts/',
];
const EVERY = [
  '.forgejo/workflows/deploy.yml',
  '.forgejo/actions/stage-artifact/',
  '.forgejo/actions/service-image/',
  '.forgejo/actions/chart-publish/',
  '.forgejo/actions/deploy-tag/',
  '.forgejo/actions/service-publish/',
];

const rust = (service, { image = service, packages, paths = [] }) => ({
  service,
  kind: 'rust',
  image,
  packages,
  dockerfile: `services/${service}`,
  paths: [`services/${service}/`, ...paths, ...RUST],
});

export const SERVICES = [
  rust('server', {
    packages: ['server', 'server-migration', 'polycentric-identity'],
  }),
  rust('grayjay-migrator', {
    packages: ['grayjay-migrator', 'grayjay-migrator-migration'],
    paths: ['services/moderation/entity/'],
  }),
  rust('moderation', {
    image: 'moderation-service',
    packages: ['moderation-service', 'moderation-migration'],
  }),
  rust('otlp', { image: 'otlp-service', packages: ['otlp-service'] }),
  rust('push-notifications', {
    image: 'push-notifications-service',
    packages: ['push-notifications-service', 'push-notifications-migration'],
  }),
  {
    service: 'scraper',
    kind: 'node',
    paths: ['services/scraper/', 'services/common/log/', ...WORKSPACE],
  },
  {
    service: 'verifier-bot',
    kind: 'node',
    paths: [
      'services/verifier-bot/',
      'services/common/log/',
      'packages/js/js-sdk/',
      'packages/js/node-sdk/',
      /^packages\/js\/drivers\/js-(datastore|filestore)-[^/]*\//,
      'packages/js/drivers/js-wasm/',
      ...WORKSPACE,
      ...SDKS,
    ],
  },
  { service: 'web', kind: 'node', paths: ['apps/', ...NODE, ...SDKS] },
].map((it) => ({
  ...it,
  chart: `harbor-${it.service}`,
  paths: [`deploy/charts/harbor-${it.service}/`, ...it.paths, ...EVERY],
}));

export const touches = (files, paths) =>
  files.some((file) =>
    paths.some((it) =>
      typeof it === 'string' ? file.startsWith(it) : it.test(file),
    ),
  );
