import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
// fs.allow '..' lets the dev server read the voice list shared with demo/fish-agent.
export default defineConfig({ plugins: [react()], base: './', server: { fs: { allow: ['..'] } }, optimizeDeps: { include: ['react-gaze-tracker', '@tensorflow/tfjs', 'long'] } });
