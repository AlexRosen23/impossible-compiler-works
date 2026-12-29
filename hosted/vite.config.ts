// Builds the public site into dist/site: its own front page (hosted/) and both wings, all static. The front page's compiler,
// checker and pass-order search are the project's own code, bundled for the browser. Usage: npm run build:site
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { works } from './works.ts';

const HERE = import.meta.dirname;
const ORIGIN = 'https://compiler-works.alextrosen.dev';
const MARK = '<svg viewBox="0 0 32 32" aria-hidden="true"><path fill="#ffd08a" d="M16 3 28 10 16 17 4 10z"/><path fill="#ef5b4c" d="M4 10 16 17V30L4 23z"/><path fill="#b53a48" d="M28 10 16 17V30L28 23z"/><path fill="#ffe3a8" d="M7 15 13 18.5V24L7 20.5z"/></svg>';

const PARTS: Record<string, () => string> = {
  HEADER: () => `<a class="skip" href="#main">Skip to the page</a>\n<header class="bar wide"><a class="brand" href="/">${MARK}The Impossible Compiler Works</a><nav aria-label="Pages"><a href="/compiler/">Compiler</a><a href="/witness/">Checker</a><a href="/#kit">Lab kit</a><a href="/about/">About</a></nav></header>`,
  FOOTER: () => '<footer><div class="wide">© 2026 Alex T. Rosen · <a href="/pricing/">Pricing</a> · <a href="/about/">About, privacy and terms</a> · <a href="https://alextrosen.dev/services/">Services for small businesses</a></div></footer>',
  SHARE: () => `<meta property="og:type" content="website">
<meta property="og:image" content="${ORIGIN}/share.jpg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Factory blocks joined in an impossible loop, against a coral sky">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#ffb9a0">
<link rel="icon" href="/icon.svg" type="image/svg+xml">`,
  WORKS: works,
  PROGRAM: () => readFileSync(join(HERE, 'program.folio'), 'utf8').trimEnd().replaceAll('&', '&amp;').replaceAll('<', '&lt;'),
};

const licence = (name: string): string => {
  const dir = join(HERE, '../node_modules', name);
  const { version, license } = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as { version: string; license: string };
  return `${name} ${version} (${license})\n\n${readFileSync(join(dir, 'LICENSE'), 'utf8').trim()}`;
};

const pages = (): Plugin => ({
  name: 'hosted-pages',
  transformIndexHtml: {
    order: 'pre',
    handler: (html, { path }) => html.replace(/<!--(HEADER|FOOTER|SHARE|WORKS|PROGRAM)-->/g, (_, part: string) => PARTS[part]()).replaceAll('__ORIGIN__', ORIGIN)
      .replace(`<a href="${path.replace('index.html', '')}">`, (link) => link.replace('>', ' aria-current="page">')),
  },
  // Every npm package that ends up in the built files must be named in licenses.txt.
  generateBundle(_, bundle) {
    const used = new Set<string>();
    for (const part of Object.values(bundle)) if (part.type === 'chunk') for (const id of part.moduleIds) {
      const name = /node_modules\/((?:@[^/]+\/)?[^/]+)\/(?!.*node_modules\/)/.exec(id)?.[1];
      if (name) used.add(name);
    }
    const text = [readFileSync(join(HERE, '../LICENSE'), 'utf8').trim(), ...[...used].sort().map(licence), readFileSync(join(HERE, 'static-src/fonts/LICENSES.txt'), 'utf8')];
    this.emitFile({ type: 'asset', fileName: 'licenses.txt', source: text.join('\n\n----------------------------------------\n\n') });
  },
});

export default defineConfig({
  root: join(HERE, 'pages'),
  publicDir: join(HERE, 'static'),
  define: { 'import.meta.env.VITE_DEMO': '"1"', 'import.meta.env.VITE_SITE': '"1"' },
  plugins: [react(), pages()],
  worker: { format: 'es' },
  build: {
    outDir: join(HERE, '../dist/site'), emptyOutDir: true, assetsInlineLimit: 0, modulePreload: false, target: 'es2022', chunkSizeWarningLimit: 1200,
    rollupOptions: { input: ['index.html', 'about/index.html', 'compiler/index.html', 'witness/index.html', 'pricing/index.html', '404.html'].map((p) => join(HERE, 'pages', p)) },
  },
});
