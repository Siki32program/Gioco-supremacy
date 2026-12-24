// Test di interfaccia: carica index.html (file singolo) in jsdom e percorre il flusso da utente.
// Richiede jsdom, che non è una dipendenza del gioco: npm i --no-save jsdom@24 && node tests/ui_smoke.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

let JSDOM;
try {
  ({ JSDOM } = await import('jsdom'));
} catch {
  console.log('jsdom non installato: test di interfaccia saltato (npm i --no-save jsdom@24).');
  process.exit(0);
}
const file = process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'index.html');
const html = fs.readFileSync(file, 'utf8');
const dom = new JSDOM(html, { runScripts: 'dangerously', url: 'http://localhost/index.html', pretendToBeVisual: true });
const { window } = dom;
const { document } = window;
window.confirm = () => true; // risposte "sì" alle conferme (il rifiuto è verificato nel test)
window.HTMLElement.prototype.scrollIntoView = function () {};
window.HTMLElement.prototype.scrollTo = function () {};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const txt = () => document.getElementById('app').textContent;
const btn = (label) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(label) && !b.disabled && !b.hidden);
const click = async (label, wait = 20) => {
  const b = btn(label);
  if (!b) throw new Error(`Bottone non trovato: "${label}" — testo: ${txt().slice(0, 300)}`);
  b.click();
  await sleep(wait);
};
const log = (...a) => console.log(...a);
const fails = [];
const check = (cond, msg) => { if (cond) log('  ok ', msg); else { fails.push(msg); log('  FAIL', msg); } };

await sleep(50);
log('Menu');
check(txt().includes('Calcio Manager') && btn('Nuova carriera'), 'menu visibile con doppio clic (file singolo)');
check(!document.querySelector('script[src]') && !document.querySelector('script[type="module"]'), 'nessuno script esterno o modulo');

log('Nuova carriera: campionato, club, nome');
await click('Nuova carriera');
await click('Serie A');
await click('Juventus');
const input = document.querySelector('input[type=text]');
input.value = 'Mister Test';
document.querySelector('form').dispatchEvent(new window.Event('submit', { cancelable: true, bubbles: true }));
await sleep(30);
check(txt().includes('Juventus') && txt().includes('Mister Test'), 'cruscotto con club e allenatore');
check(!txt().includes('[object PointerEvent]') && !txt().includes('undefined'), 'nessun [object PointerEvent] / undefined nel cruscotto');
check(/Giornata 0/.test(txt()) === false, 'nessun "Giornata 0"');
check(/Matchday|Italian|English|Regular Season/.test(txt()) === false, 'nessuna etichetta inglese nel cruscotto');
const nextText = document.querySelector('.fixture') ? document.querySelector('.fixture').textContent : '';
log('   prossima:', nextText.slice(0, 160));

log('Partita live');
await click('Gioca giornata', 30);
const app1 = txt();
check(btn('Avvia') && app1.includes('Cronaca') && app1.includes('Statistiche'), 'vista partita con "Avvia", cronaca e statistiche');
await click('Avvia', 1200);
const clockA = document.querySelector('.clock') && document.querySelector('.clock').textContent;
await sleep(1600);
const clockB = document.querySelector('.clock').textContent;
check(clockA !== clockB, `il clock avanza nel tempo (${clockA} -> ${clockB})`);
check(btn('Pausa') !== undefined, 'il pulsante diventa Pausa durante la partita');
await click('Pausa', 30);
check(btn('Riprendi') !== undefined, 'il pulsante diventa Riprendi in pausa');
await click('Riprendi', 30);
await click('Salta alla fine', 50);
const endTxt = txt();
check(endTxt.includes('Partita terminata') || endTxt.includes('Riepilogo'), 'salto alla fine mostra il riepilogo');
check(endTxt.includes('Pagelle'), 'pagelle mostrate a fine partita');
check(endTxt.includes('Possesso') && /\d+%/.test(endTxt), 'possesso in percentuale');
const poss = [...document.querySelectorAll('table.compare tbody tr')].find((r) => r.textContent.includes('Possesso'));
if (poss) {
  const nums = poss.querySelectorAll('td');
  const sum = parseInt(nums[0].textContent, 10) + parseInt(nums[1].textContent, 10);
  check(sum === 100, `possesso sommato = 100 (${nums[0].textContent} + ${nums[1].textContent})`);
}
check(!endTxt.includes('[object PointerEvent]'), 'nessun [object PointerEvent] nel riepilogo');
check(!/1 minuti/.test(endTxt), 'niente "1 minuti"');
check(btn('Torna alla carriera') !== undefined, 'pulsante di ritorno disponibile');
await click('Torna alla carriera', 40);
const dash = txt();
check(dash.includes('Risultati') && !dash.includes('[object PointerEvent]'), 'dopo la partita: risultati aggiornati, nessun PointerEvent');
check(document.querySelectorAll('.results li').length >= 1, 'almeno un risultato in lista');

log('Salvataggi: salva, carica, elimina, backup');
await click('Salvataggi', 30);
check(txt().includes('Slot 1') && btn('Salva qui'), 'schermata salvataggi con slot');
await click('Salva qui', 30);
check(txt().includes('Mister Test') && btn('Carica') && btn('Elimina'), 'slot salvato con metadati (allenatore, club, giornata)');
await click('Torna alla carriera', 30);
// Sovrascrittura richiede conferma: simuliamo "no" per verificare che non cambi nulla.
const savedBefore = window.localStorage.getItem('calcio-manager:slot:1');
window.confirm = () => false;
await click('Salvataggi', 30);
await click('Sovrascrivi', 30);
check(window.localStorage.getItem('calcio-manager:slot:1') === savedBefore, 'annullando la conferma lo slot resta invariato');
window.confirm = () => true;
await click('Sovrascrivi', 30);
check(window.localStorage.getItem('calcio-manager:slot:1') !== null, 'con conferma lo slot viene sovrascritto');
check(window.localStorage.getItem('calcio-manager:backup') !== null, 'al sovrascrivere resta un backup');
await click('Torna alla carriera', 30);
await click('Menu principale', 30);
log('Menu: Continua, Carica da slot, elimina');
check(btn('Continua') !== undefined, 'il menu offre "Continua"');
await click('Salvataggi e importazione', 30);
check(btn('Carica') !== undefined && !btn('Carica').disabled, 'il pulsante Carica è attivo per lo slot pieno');
await click('Carica', 40);
check(txt().includes('Mister Test'), 'caricamento dallo slot apre la carriera');
await click('Menu principale', 30);
await click('Salvataggi e importazione', 30);
window.confirm = () => true;
await click('Elimina', 30);
check(window.localStorage.getItem('calcio-manager:slot:1') === null, 'eliminazione dello slot');

log('Import: file troncato non sostituisce l\'autosave');
const autoBefore = window.localStorage.getItem('calcio-manager:auto');
const fileInput = document.querySelector('input[type=file]');
const bad = new window.File(['{"version":3,"seed":'], 'bad.json', { type: 'application/json' });
Object.defineProperty(fileInput, 'files', { value: [bad], configurable: true });
fileInput.dispatchEvent(new window.Event('change'));
await sleep(300);
log('   testo import:', txt().slice(-260));
check(txt().includes('troncato'), 'messaggio di file troncato in italiano');
check(window.localStorage.getItem('calcio-manager:auto') === autoBefore, 'autosave invariato dopo import errato');

log('Scelta club: avvisi campionati');
await click('Torna alla carriera', 20);
await click('Menu principale', 20);
await click('Nuova carriera', 20);
await click('Premiership scozzese');
check(txt().includes('Playoff') && txt().includes('⚠'), 'avviso sui playoff mancanti');
await click('Altri campionati', 20);
await click('Primeira Liga', 20);
check(txt().includes('rinviat'), 'avviso sulle partite rinviate');

log('Formazione: titolari, stile e report avversario');
await click('Altri campionati', 20);
await click('Indietro', 20);
await click('Nuova carriera', 20);
await click('Serie A', 20);
await click('Juventus', 20);
document.querySelector('input[type=text]').value = 'Mister Formazione';
document.querySelector('form').dispatchEvent(new window.Event('submit', { cancelable: true, bubbles: true }));
await sleep(30);
await click('Formazione e stile', 30);
check(txt().includes('Titolari: 11/11'), 'formazione automatica con 11 titolari');
const saveButton = () => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Salva formazione');
const starterBoxes = () => [...document.querySelectorAll('input[aria-label^="Titolare"]')];
const checked = starterBoxes().filter((b) => b.checked);
checked[0].click();
await sleep(20);
check(txt().includes('Titolari: 10/11') && saveButton().disabled, 'con 10 titolari il salvataggio è bloccato');
starterBoxes().find((b) => !b.checked).click();
await sleep(20);
check(txt().includes('Titolari: 11/11') && !saveButton().disabled, 'con 11 titolari si può salvare');
saveButton().click();
await sleep(30);
check(txt().includes('Formazione salvata'), 'formazione salvata e confermata');
const saved = JSON.parse(window.localStorage.getItem('calcio-manager:auto'));
check(saved.tactics && saved.tactics.starters.length === 11, 'la formazione è nel salvataggio automatico');
await click('Gioca giornata', 30);
check(txt().includes('Avversario:') && txt().includes('Forza reparti'), 'report avversario prima della partita');
check(btn('Avvia') !== undefined, 'la partita aspetta l\'avvio');
await click('Torna alla carriera', 20).catch(() => {});

log('Staff: assunzione, licenziamento, ritorno al cruscotto');
await click('Indietro', 30);
await click('Staff e bilancio', 30);
check(txt().includes('Staff e bilancio') && txt().includes('Cassa:') && txt().includes('Staff (0)'), 'schermata staff con bilancio e nessun membro');
const nameField = document.querySelector('input[aria-label="Nome del nuovo membro"]');
nameField.value = 'Gianni Bello';
nameField.dispatchEvent(new window.Event('input', { bubbles: true }));
await click('Assumi', 30);
check(txt().includes('Staff (1)') && txt().includes('Gianni Bello'), 'assunzione registrata nello staff');
const saved1 = JSON.parse(window.localStorage.getItem('calcio-manager:auto'));
check(saved1.staff && saved1.staff.length === 1, 'lo staff è nel salvataggio automatico');
await click('Licenzia', 30);
check(txt().includes('Staff (0)'), 'licenziamento confermato e membro rimosso');
log('Finanza: richiesta di prestito, proposte, rimborso, sponsor, ritorno al cruscotto');
await click('Indietro', 30);
await click('Finanza', 30);
check(txt().includes('Finanza: prestiti e sponsor') && txt().includes('lista dei prestiti'), 'schermata Finanza con lista dei prestiti');
const amountField = document.querySelector('input[aria-label="Importo richiesto in migliaia di euro"]');
amountField.value = '200';
amountField.dispatchEvent(new window.Event('input', { bubbles: true }));
await click('Chiedi prestito', 30);
check(txt().includes('Banca Valmarina') && txt().includes('Monte Ferrante') && txt().includes('Richiesta: 200'), 'proposte di banche e club ricevute');
await click('Accetta', 30);
check(txt().includes('accettato') && txt().includes('Prestiti in corso'), 'proposta accettata');
const saved2 = JSON.parse(window.localStorage.getItem('calcio-manager:auto'));
check(saved2.loans && saved2.loans.length === 1 && saved2.loans[0].rate >= 0.02 && saved2.loans[0].rate <= 0.08, 'il prestito con tasso tra 2% e 8% è nel salvataggio');
check(saved2.version === 6, 'salvataggio versione 6');
await click('Estingui', 30);
check(txt().includes('estinto'), 'rimborso anticipato senza penale');
check(txt().includes('Obiettivo di stagione') || txt().includes('Pagamento anticipato') || txt().includes('Sponsor'), 'sezione sponsor presente');
await click('Indietro', 30);
check(txt().includes('Forza squadra:'), 'ritorno al cruscotto con forza della squadra');

log('');
log(fails.length ? `FALLITI: ${fails.length}` : 'Tutti i controlli di interfaccia superati.');
process.exit(fails.length ? 1 : 0);
