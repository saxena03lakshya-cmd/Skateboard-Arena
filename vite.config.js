import { defineConfig } from 'vite';

// Every build gets a stamp. The game compares its own stamp with version.json on the server
// and reloads itself if a newer build has been published (phones cache aggressively).
const build = new Date().toISOString().slice(0, 16).replace('T', ' ');

export default defineConfig({
  // Relative base so the built game works from any folder (e.g. GitHub Pages project sites)
  base: './',
  define: { __BUILD__: JSON.stringify(build) },
  plugins: [
    {
      name: 'version-file',
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ build }) });
      },
    },
  ],
});
