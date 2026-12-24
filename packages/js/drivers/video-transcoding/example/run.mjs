/**
 * Builds the example app, runs it on an iOS simulator, and copies what it transcoded to
 * `../conformance-output/ios` for `pnpm test:conformance`. Pick the simulator with
 * `$IOS_SIMULATOR` (the default is `iPhone 17`).
 */
import { execFileSync, spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(fileURLToPath(import.meta.url));
const APP_NAME = 'VideoTranscodingExample';
const BUNDLE_ID = 'org.futo.harbor.videotranscoding.example';
const OUTPUT_DIR =
  process.env.CONFORMANCE_OUTPUT_DIR ?? join(ROOT, '..', 'conformance-output');
const TIMEOUT_MS = 5 * 60 * 1000;

function run(command, args) {
  console.log(`$ ${command} ${args.join(' ')}`);
  const { status } = spawnSync(command, args, { cwd: ROOT, stdio: 'inherit' });
  if (status !== 0) {
    throw new Error(`${command} exited with ${status}.`);
  }
}

function read(command, args) {
  return execFileSync(command, args, { cwd: ROOT, encoding: 'utf8' }).trim();
}

function findSimulator() {
  const wanted = process.env.IOS_SIMULATOR ?? 'iPhone 17';
  const { devices } = JSON.parse(
    read('xcrun', ['simctl', 'list', 'devices', 'available', '-j']),
  );
  const iphones = Object.entries(devices)
    .filter(([runtime]) => runtime.includes('iOS'))
    .sort(([a], [b]) => b.localeCompare(a, undefined, { numeric: true }))
    .flatMap(([, list]) => list);
  const device = iphones.find((candidate) => candidate.name === wanted);
  if (!device) {
    throw new Error(`No available iOS simulator is named ${wanted}.`);
  }
  return device;
}

async function waitForResult(directory) {
  const resultPath = join(directory, 'result.json');
  const deadline = Date.now() + TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (existsSync(resultPath)) {
      return JSON.parse(readFileSync(resultPath, 'utf8'));
    }
    await sleep(1000);
  }
  throw new Error(`The app wrote no result within ${TIMEOUT_MS / 1000}s.`);
}

async function ios() {
  const device = findSimulator();
  console.log(`Using ${device.name} (${device.udid}).`);

  run('pnpm', ['exec', 'expo', 'prebuild', '--platform', 'ios']);
  run('xcodebuild', [
    '-workspace',
    `ios/${APP_NAME}.xcworkspace`,
    '-scheme',
    APP_NAME,
    '-configuration',
    'Release',
    '-destination',
    `platform=iOS Simulator,id=${device.udid}`,
    '-derivedDataPath',
    'ios/build',
    'CODE_SIGNING_ALLOWED=NO',
    'build',
  ]);

  const wasBooted = device.state === 'Booted';
  if (!wasBooted) {
    run('xcrun', ['simctl', 'boot', device.udid]);
  }
  try {
    run('xcrun', ['simctl', 'bootstatus', device.udid]);
    spawnSync('xcrun', ['simctl', 'uninstall', device.udid, BUNDLE_ID]);
    run('xcrun', [
      'simctl',
      'install',
      device.udid,
      `ios/build/Build/Products/Release-iphonesimulator/${APP_NAME}.app`,
    ]);
    run('xcrun', ['simctl', 'launch', device.udid, BUNDLE_ID]);

    const container = read('xcrun', [
      'simctl',
      'get_app_container',
      device.udid,
      BUNDLE_ID,
      'data',
    ]);
    const produced = join(container, 'Documents', 'conformance');
    const { checks } = await waitForResult(produced);

    const destination = join(OUTPUT_DIR, 'ios');
    rmSync(destination, { recursive: true, force: true });
    mkdirSync(destination, { recursive: true });
    for (const file of readdirSync(produced)) {
      if (file.endsWith('.mp4') || file.endsWith('.png')) {
        copyFileSync(join(produced, file), join(destination, file));
      }
    }
    return checks;
  } finally {
    spawnSync('xcrun', ['simctl', 'terminate', device.udid, BUNDLE_ID]);
    if (!wasBooted) {
      spawnSync('xcrun', ['simctl', 'shutdown', device.udid]);
    }
  }
}

const platform = process.argv[2];
if (platform !== 'ios') {
  console.error('Usage: node run.mjs ios');
  process.exit(2);
}

const checks = await ios();
for (const check of checks) {
  console.log(`${check.ok ? 'PASS' : 'FAIL'} ${check.name}: ${check.detail}`);
}
const failed = checks.filter((check) => !check.ok);
if (failed.length > 0) {
  console.error(`${failed.length} of ${checks.length} checks failed.`);
  process.exit(1);
}
console.log(`All ${checks.length} checks passed.`);
