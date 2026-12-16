import { spawnSync } from 'node:child_process';
import { mkdir, copyFile, stat } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const manifest = path.join(root, 'core/Cargo.toml');
const output = path.join(root, 'core/target/wasm32-unknown-unknown/release/eyenav_agent_core.wasm');
const bundled = path.join(root, 'public/agent/agent_core.wasm');
const cargo = process.env.CARGO || 'cargo';

const result = spawnSync(cargo, ['build', '--locked', '--manifest-path', manifest, '--target', 'wasm32-unknown-unknown', '--release'], {
  cwd: root,
  stdio: 'inherit',
  env: process.env,
});
if (result.error) throw result.error;
if (result.status !== 0) {
  throw new Error('Rust/WASM build failed. Install Rust and the wasm32-unknown-unknown target; see README-ios.md.');
}

await mkdir(path.dirname(bundled), { recursive: true });
await copyFile(output, bundled);
const { size } = await stat(bundled);
console.log(`Bundled on-device agent core (${(size / 1024).toFixed(0)} KiB).`);
