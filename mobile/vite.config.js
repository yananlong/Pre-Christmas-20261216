import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const appRoot = import.meta.dirname;
const repoRoot = path.resolve(appRoot, '..');
const nodeModulesRoot = realpathSync(path.join(appRoot, 'node_modules'));

export default defineConfig({
  plugins: [react()],
  base: './',
  resolve: {
    // Keep the local file dependency inside this checkout even when a
    // developer's node_modules is symlinked to another worktree.
    alias: [
      { find: 'react-gaze-tracker', replacement: path.join(repoRoot, 'packages/react-gaze/src/index.tsx') },
      // Resolve transitive imports from that linked source through this app's installed dependencies.
      { find: /^react$/, replacement: fileURLToPath(import.meta.resolve('react')) },
      { find: 'react/jsx-runtime', replacement: fileURLToPath(import.meta.resolve('react/jsx-runtime')) },
      { find: 'react/jsx-dev-runtime', replacement: fileURLToPath(import.meta.resolve('react/jsx-dev-runtime')) },
      { find: '@tensorflow/tfjs', replacement: fileURLToPath(import.meta.resolve('@tensorflow/tfjs')) },
      { find: '@mediapipe/tasks-vision', replacement: fileURLToPath(import.meta.resolve('@mediapipe/tasks-vision')) },
      { find: 'ml-matrix', replacement: fileURLToPath(import.meta.resolve('ml-matrix')) },
    ],
  },
  // react-gaze-tracker is shipped as source TSX, so Vite should transform it
  // directly. Its ml-matrix import needs prebundling because the package's
  // browser facade still imports a CommonJS matrix.js implementation.
  optimizeDeps: { include: ['@mediapipe/tasks-vision', '@tensorflow/tfjs', 'long', 'ml-matrix'] },
  server: { fs: { allow: [repoRoot, nodeModulesRoot] } },
});
