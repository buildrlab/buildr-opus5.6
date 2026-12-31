import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

const inline = (name: string, type: string) => `data:${type};base64,${readFileSync(new URL(`src/ui/opening/${name}`, import.meta.url)).toString('base64')}`;

/**
 * The page is one long file, and a browser draws nothing until it has read as far as the body.
 * So a picture of the island goes at the very top, to be seen while the rest is still on its way, and the game goes last.
 */
function opening(): Plugin {
  return {
    name: 'opening',
    enforce: 'post',
    transformIndexHtml: {
      order: 'pre',
      handler: (html) => html
        .replace('%WIDE%', inline('wide.webp', 'image/webp'))
        .replace('%TALL%', inline('tall.webp', 'image/webp'))
        .replace('%TITLE%', inline('title.woff2', 'font/woff2')),
    },
    generateBundle: { order: 'post', handler(_, bundle) {
      const page = bundle['index.html'];
      if (page?.type !== 'asset') return;
      let html = String(page.source);
      const late: string[] = [];
      for (const [from, to] of [['<style rel="stylesheet"', '</style>'], ['<script type="module"', '</script>']]) {
        const start = html.indexOf(from);
        const end = html.indexOf(to, start) + to.length;
        if (start < 0 || end < to.length) this.error(`No ${from} to move`);
        late.push(html.slice(start, end));
        html = html.slice(0, start) + html.slice(end);
      }
      const foot = html.lastIndexOf('</body>');
      page.source = `${html.slice(0, foot)}${late.join('\n')}\n${html.slice(foot)}`;
    } },
  };
}

const passes = [...readFileSync(new URL('ROUNDS.md', import.meta.url), 'utf8').matchAll(/^\| (\d+) \|/gm)];

export default defineConfig({
  define: { __PASS__: JSON.stringify(passes.at(-1)?.[1] ?? '?') },
  plugins: [viteSingleFile(), opening()],
  build: { target: 'es2022', assetsInlineLimit: 1e8, chunkSizeWarningLimit: 6000 },
});
