// @ts-check
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import mdx from '@astrojs/mdx';
import tailwindcss from '@tailwindcss/vite';
import { readFile, writeFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { attachRunner } from './runner/runner.mjs';

// BASE_PATH: set only when the site lives in a sub-folder of an address,
// e.g. GitHub Pages: https://exactarobotics.github.io/so101-starter/ → "/so101-starter/".
// Left unset (npm start, npm run dev), the site is served from "/".
const base = (process.env.BASE_PATH || '/').replace(/\/?$/, '/');

/**
 * Pages and data write links from the root ("/install/"). With a BASE_PATH,
 * prefix every such link in the built HTML once, so they all keep working.
 * @type {import('astro').AstroIntegration}
 */
const prefixLinks = {
  name: 'so101-base-links',
  hooks: {
    'astro:build:done': async ({ dir }) => {
      if (base === '/') return;
      const root = fileURLToPath(dir);
      const attr = /(\s(?:href|src|poster|srcset|action)=["'])\/(?!\/)/g;
      /** @param {string} d */
      const walk = async (d) => {
        for (const e of await readdir(d, { withFileTypes: true })) {
          const p = join(d, e.name);
          if (e.isDirectory()) await walk(p);
          else if (e.name.endsWith('.html')) {
            const html = await readFile(p, 'utf8');
            const out = html.replace(attr, (m, a, i, s) => (s.startsWith(base, i + a.length) ? m : a + base));
            if (out !== html) await writeFile(p, out);
          }
        }
      };
      await walk(root);
    },
  },
};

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
  base,
  integrations: [react(), mdx(), prefixLinks],
  vite: {
    plugins: [tailwindcss(), so101Runner],
  },
});
