// Vite configuration.
//
// `npm run dev`       → http://localhost:5173 (fine for the Mac; localhost counts as secure)
// `npm run dev:ipad`  → https://<your-mac-ip>:5173 with a throwaway self-signed certificate,
//                       so the iPad can use the microphone (getUserMedia needs HTTPS).
import { defineConfig } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';

export default defineConfig(({ mode }) => ({
  // Relative asset paths so the built site works from any sub-folder,
  // e.g. https://<user>.github.io/<repo>/ on GitHub Pages.
  base: './',
  plugins: mode === 'ipad' ? [basicSsl()] : [],
  // Tone.js + abcjs make one ~800 kB bundle; that's fine for an app you load once.
  build: { chunkSizeWarningLimit: 1200 },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js'],
  },
}));
