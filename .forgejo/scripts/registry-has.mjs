#!/usr/bin/env node
// Exits 0 when <repo>:<tag> is in the registry, no login needed.
// Usage: registry-has.mjs <repo> <tag>. Env: REGISTRY.
import { digest } from './registry-helpers.mjs';

const [repo, tag] = process.argv.slice(2);
process.exit((await digest(repo, tag)) ? 0 : 1);
