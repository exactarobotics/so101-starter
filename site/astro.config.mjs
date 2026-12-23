// @ts-check
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import mdx from '@astrojs/mdx';
import tailwindcss from '@tailwindcss/vite';
import { attachRunner } from './runner/runner.mjs';

// Run buttons: `npm run dev` runs the guide's commands on this computer
// (runner/runner.mjs). Nothing else to install or start.
/** @type {import('vite').Plugin} */
const so101Runner = {
  name: 'so101-runner',
  configureServer(server) {
    attachRunner(/** @type {any} */ (server.httpServer));
  },
};

// Set SITE_URL in your hosting dashboard to your real address.
export default defineConfig({
  site: process.env.SITE_URL || 'https://so101.example.com',
  integrations: [react(), mdx()],
  vite: {
    plugins: [tailwindcss(), so101Runner],
  },
});
