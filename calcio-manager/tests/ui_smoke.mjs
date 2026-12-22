// Test di fumo dell'interfaccia (opzionale): percorre il flusso principale in un DOM simulato.
// Richiede jsdom, che NON è una dipendenza del gioco:  npm i --no-save jsdom  poi  node tests/ui_smoke.mjs
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

let JSDOM;
try {
  ({ JSDOM } = await import('jsdom'));
} catch {
  console.log('jsdom non installato: test di interfaccia saltato (npm i --no-save jsdom).');
  process.exit(0);
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dom = new JSDOM('<!doctype html><main id="app"></main>', { url: 'http://localhost/', pretendToBeVisual: true });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.localStorage = dom.window.localStorage;
globalThis.Blob = dom.window.Blob;
URL.createObjectURL = () => 'blob:test';
const app = document.getElementById('app');
const btn = (text) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(text));
const click = (text) => {
  const b = btn(text);
  if (!b) throw new Error(`Pulsante non trovato: ${text}`);
  b.click();
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let n = 0;
const check = (cond, msg) => {
  if (!cond) throw new Error(`FALLITO: ${msg}`);
  n += 1;
  console.log('  ok', msg);
};

await import(pathToFileURL(path.join(root, 'js', 'main.js')).href);
check(app.textContent.includes('Calcio Manager'), 'schermata iniziale');
click('Nuova carriera');
click('Italian Serie A');
click('Torino FC');
document.querySelector('input[type=text]').value = 'Mister Test';
document.querySelector('form').dispatchEvent(new window.Event('submit', { cancelable: true, bubbles: true }));
check(document.querySelector('h1')?.textContent === 'Torino FC', 'cruscotto del Torino');
check(document.querySelectorAll('.table tbody tr').length === 20, 'classifica con 20 squadre');
click('Gioca giornata');
click('Salta alla fine');
check(app.querySelector('.log')?.children.length > 5, 'cronaca completa');
click('Continua');
check(app.querySelectorAll('.results li').length === 1, 'risultato in cronologia');
click('Gioca giornata');
const sel = document.querySelector('select');
sel.value = 'veloce';
sel.dispatchEvent(new window.Event('change'));
await wait(600);
click('Esci e salva');
const saved = JSON.parse(localStorage.getItem('calcio-manager:auto'));
check(saved.history.length === 2, 'uscita dalla partita salva il risultato');
console.log(`\nInterfaccia: ${n} controlli superati.`);
process.exit(0);
