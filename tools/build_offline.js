#!/usr/bin/env node
/* Atlante del Potere — costruisce una versione "tutto in uno" (gioco-offline.html) da aprire con doppio clic */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
let html = read('index.html');
const css = read('css/style.css');
html = html.replace('<link rel="stylesheet" href="css/style.css">', function () { return '<style>\n' + css + '\n</style>'; });
const scripts = ['data/geo.js', 'data/countries.js', 'js/util.js', 'js/data.js', 'js/engine.js', 'js/events.js', 'js/actions.js', 'js/orgs.js', 'js/diplomacy.js', 'js/war.js', 'js/ai.js', 'js/ui.js', 'js/ui2.js'];
for (const s of scripts) {
  const tag = '<script src="' + s + '"></script>';
  if (!html.includes(tag)) { console.error('Tag non trovato: ' + tag); process.exit(1); }
  const code = read(s).replace(/<\/script>/g, '<\\/script>');
  html = html.replace(tag, function () { return '<script>\n/* ' + s + ' */\n' + code + '\n</script>'; });
}
fs.writeFileSync(path.join(ROOT, 'gioco-offline.html'), html);
console.log('gioco-offline.html creato:', (fs.statSync(path.join(ROOT, 'gioco-offline.html')).size / 1024).toFixed(0) + ' KB');
