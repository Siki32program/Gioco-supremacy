// Genera index.html: un unico file con CSS e JavaScript incorporati, che funziona con un doppio clic
// (senza server e senza moduli ES, che il browser blocca sui file locali).
// Sorgenti: src/shell.html, css/style.css, js/**. Uso: npm run build
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

const result = await esbuild.build({
  entryPoints: [path.join(root, 'js', 'main.js')],
  bundle: true,
  format: 'iife',
  target: 'es2020',
  minify: true,
  write: false,
  legalComments: 'none',
});
const js = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const css = read('css/style.css');
const html = read('src/shell.html')
  .split('{{CSS}}').join(css)
  .split('{{JS}}').join(js);

fs.writeFileSync(path.join(root, 'index.html'), html);
console.log(`Scritto index.html (${(html.length / 1024).toFixed(0)} KB).`);
