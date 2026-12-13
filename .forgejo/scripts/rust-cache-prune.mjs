#!/usr/bin/env node
// Before a Rust cache save (rust-cache-save): drop from the target dir what
// the next build compiles again anyway, so the tarball holds the third-party
// dependencies and little else. The workspace's own crates change in nearly
// every PR, so their artifacts, fingerprints and build script output go, as
// do incremental data, examples and each profile's final outputs (binaries,
// cdylibs, .d files).
//
// Env: CARGO_TARGET_DIR (default target).

import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const target = process.env.CARGO_TARGET_DIR || 'target';
if (!existsSync(target)) process.exit(0);

const metadata = JSON.parse(
  execFileSync(
    'cargo',
    ['metadata', '--no-deps', '--format-version', '1', '--offline'],
    { encoding: 'utf8', maxBuffer: 64 << 20 },
  ),
);
// .fingerprint/ and build/ are named after packages, deps/ after targets
// (lib, bins, tests, benches) with - as _.
const packages = new Set(metadata.packages.map((p) => p.name));
const crates = new Set(
  metadata.packages.flatMap((p) =>
    p.targets.map((t) => t.name.replaceAll('-', '_')),
  ),
);

let removed = 0;
const remove = (path) => {
  rmSync(path, { recursive: true, force: true });
  removed++;
};

// <name>-<16 hex>[.ext]: the unit hash cargo appends.
const hashed = /^(.+)-[0-9a-f]{16}(\..+)?$/;
const entries = (dir) => (existsSync(dir) ? readdirSync(dir) : []);

// Profile dirs, target/<profile> and target/<triple>/<profile>, hold cargo's
// .cargo-lock.
const profiles = [];
for (const a of entries(target)) {
  const dir = join(target, a);
  if (!lstatSync(dir).isDirectory()) continue;
  if (existsSync(join(dir, '.cargo-lock'))) profiles.push(dir);
  else
    for (const b of entries(dir)) {
      const sub = join(dir, b);
      if (existsSync(join(sub, '.cargo-lock'))) profiles.push(sub);
    }
}

for (const profile of profiles) {
  for (const name of entries(profile)) {
    const path = join(profile, name);
    if (name === 'incremental' || name === 'examples') remove(path);
    // Final outputs; dotfiles are cargo's locks.
    else if (!name.startsWith('.') && !lstatSync(path).isDirectory()) remove(path);
  }
  // Cargo's older layout has .fingerprint/<package>-<hash> and
  // build/<package>-<hash> beside deps/; the newer one keeps each unit's
  // fingerprint and output in build/<package>/<hash>.
  for (const dir of ['.fingerprint', 'build']) {
    for (const name of entries(join(profile, dir))) {
      const m = hashed.exec(name);
      if (packages.has(name) || (m && packages.has(m[1])))
        remove(join(profile, dir, name));
    }
  }
  for (const name of entries(join(profile, 'deps'))) {
    const m = hashed.exec(name);
    if (!m) continue;
    const crate = m[1];
    if (
      crates.has(crate) ||
      (crate.startsWith('lib') && crates.has(crate.slice(3)))
    )
      remove(join(profile, 'deps', name));
  }
}
for (const name of ['cargo-timings', 'tmp']) {
  if (existsSync(join(target, name))) remove(join(target, name));
}

console.log(
  `rust-cache-prune: removed ${removed} workspace entries from ${profiles.length} profile dirs (${profiles.join(', ')})`,
);
