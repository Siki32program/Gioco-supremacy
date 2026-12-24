// Interfaccia: menu, scelta del club, cruscotto, partita live e salvataggi.
// Regola: ogni callback chiama una funzione senza argomenti (mai direttamente un evento DOM).
import { LEAGUE_LIST, findClub, findLeague, clubsOfLeague } from './data/clubs.js';
import { createCareer } from './engine/state.js';
import { computeStandings, countPlayed } from './engine/standings.js';
import {
  planRound, commitRound, currentLeague, nextUserFixture, clubResults, openMatchesCount,
} from './engine/season.js';
import { renderLiveMatch } from './ui/matchView.js';
import { fmtDate, fmtDateTime, ROLE_NAMES, roleOrder, plural } from './ui/format.js';
import {
  autosave, loadAutosave, replaceAutosave, listSlots, saveSlot, loadSlot, deleteSlot,
  exportJson, parseImport, loadBackup, backupState,
} from './storage/saves.js';

const app = document.getElementById('app');

// Archiviazione del browser; se bloccata (es. file locali con impostazioni restrittive) si usa la memoria
// della scheda, e il menu lo segnala.
class MemoryStorage {
  constructor() { this.map = new Map(); }
  getItem(k) { return this.map.has(k) ? this.map.get(k) : null; }
  setItem(k, v) { this.map.set(k, String(v)); }
  removeItem(k) { this.map.delete(k); }
}
function pickStorage() {
  try {
    const s = window.localStorage;
    s.setItem('calcio-manager:test', '1');
    s.removeItem('calcio-manager:test');
    return { storage: s, persistent: true };
  } catch {
    return { storage: new MemoryStorage(), persistent: false };
  }
}
const { storage: store, persistent } = pickStorage();
let current = null;

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null && v !== false) node.setAttribute(k, v);
  }
  for (const c of children) if (c) node.append(c);
  return node;
}

function render(...nodes) {
  app.replaceChildren(...nodes);
}

// Lettura di un file come testo (FileReader: funziona anche dove File.text() non esiste).
function readFileText(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Impossibile leggere il file'));
    reader.readAsText(file);
  });
}

// Salvataggio automatico: dopo ogni azione che cambia la carriera.
function persist() {
  if (!current) return;
  try {
    autosave(store, current);
  } catch (err) {
    console.error(err);
  }
}

function menu() {
  const auto = loadAutosave(store);
  const buttons = [
    el('button', { class: 'primary', onclick: () => chooseClub() }, 'Nuova carriera'),
  ];
  if (auto) {
    const club = findClub(auto.clubId);
    buttons.push(el('button', { onclick: () => openCareer(auto) },
      `Continua · ${club.name}, stagione ${auto.season}, giornata ${auto.matchday}`));
  }
  buttons.push(el('button', { onclick: () => saveScreen(true) }, 'Salvataggi e importazione'));
  render(el('section', { class: 'card' },
    el('h1', {}, 'Calcio Manager'),
    el('p', { class: 'muted' }, 'Gestionale di calcio, in locale, per uso personale.'),
    persistent ? null : el('p', { class: 'warn' }, '⚠ Il browser non consente di salvare su questo dispositivo: i salvataggi valgono solo per questa scheda.'),
    el('div', { class: 'stack' }, ...buttons),
    el('p', { class: 'muted small' },
      'Dati: calendari e risultati da openfootball (CC0). Segnalazione aperta sulla provenienza dei dati Premier 2025/26: openfootball/help#81.'),
  ));
}

function chooseClub(leagueId = null) {
  if (!leagueId) {
    render(el('section', { class: 'card wide' },
      el('h2', {}, 'Scegli il campionato'),
      el('div', { class: 'club-grid' }, ...LEAGUE_LIST.map((l) =>
        el('button', { class: 'club', onclick: () => chooseClub(l.id) },
          el('strong', {}, l.name),
          el('span', { class: 'muted' }, `${l.country} · ${l.clubCount} club`),
          l.notes.length ? el('span', { class: 'warn-badge' }, 'con avvisi') : null,
        ))),
      el('button', { onclick: () => menu() }, 'Indietro'),
    ));
    return;
  }
  const league = findLeague(leagueId);
  const info = LEAGUE_LIST.find((l) => l.id === leagueId);
  const list = el('div', { class: 'club-grid' }, ...clubsOfLeague(leagueId).map((club) =>
    el('button', { class: 'club', onclick: () => askManager(club.id) },
      el('strong', {}, club.name),
      el('span', { class: 'muted' },
        `Reputazione ${club.reputation} · ${club.reputationSource === 'classifica' ? 'classifica 2025-26' : 'stima'}`),
    )));
  render(el('section', { class: 'card wide' },
    el('h2', {}, `${league.name} · scegli il club`),
    ...info.notes.map((n) => el('p', { class: 'warn' }, `⚠ ${n}`)),
    el('p', { class: 'muted small' }, 'La reputazione deriva dalla classifica 2025-26 dove i dati sono completi; altrimenti è una stima di base.'),
    list,
    el('button', { onclick: () => chooseClub() }, 'Altri campionati'),
  ));
}

function askManager(clubId) {
  const input = el('input', { type: 'text', maxlength: '40', placeholder: 'Nome dell\'allenatore', required: '' });
  const error = el('p', { class: 'error' });
  const form = el('form', {
    onsubmit: (e) => {
      e.preventDefault();
      try {
        const state = createCareer({ clubId, managerName: input.value });
        openCareer(state);
      } catch (err) {
        error.textContent = err.message;
      }
    },
  },
    el('h2', {}, 'Come ti chiami, mister?'),
    input,
    error,
    el('div', { class: 'stack' },
      el('button', { class: 'primary', type: 'submit' }, 'Inizia'),
      el('button', { type: 'button', onclick: () => chooseClub() }, 'Indietro'),
    ));
  render(el('section', { class: 'card' }, form));
  input.focus();
}

function openCareer(state) {
  current = state;
  persist();
  dashboard();
}

function dashboard(note = '') {
  const club = findClub(current.clubId);
  const league = currentLeague(current);
  const info = LEAGUE_LIST.find((l) => l.id === club.leagueId);
  const next = nextUserFixture(current);
  const open = openMatchesCount(current);
  const played = countPlayed(league);
  const results = clubResults(current).reverse();

  const fixtureBox = next
    ? el('div', { class: 'fixture' },
      el('p', { class: 'muted', text: `${next.roundLabel} · ${fmtDate(next.date)} · ${next.isHome ? 'in casa' : 'in trasferta'}` }),
      el('p', {}, el('strong', { text: `${next.homeName} – ${next.awayName}` })),
      el('button', { class: 'primary', onclick: () => startRound() }, 'Gioca giornata'))
    : el('div', { class: 'fixture' },
      el('p', { text: open
        ? `Il tuo campionato non ha più partite, ma restano ${plural(open, 'partita', 'partite')} di altri club.`
        : 'Il campionato è concluso.' }),
      open ? el('button', { onclick: () => simulateLeftovers() }, 'Simula le partite rimaste') : null);

  const warnings = info.notes.map((n) => el('li', { text: n }));

  render(el('section', { class: 'card wide' },
    el('h1', { text: club.name }),
    el('p', { text: `Allenatore: ${current.manager.name} · Stagione ${current.season} · Reputazione ${club.reputation}` }),
    el('p', { class: 'muted', text: `${league.name} (${league.country}) · ${played} partite giocate su ${league.matches.length}` }),
    warnings.length ? el('ul', { class: 'warnings', 'aria-label': 'Avvisi del campionato' }, ...warnings) : null,
    fixtureBox,
    note ? el('p', { class: 'note', text: note }) : null,
    el('div', { class: 'split' },
      el('div', {}, el('h2', { text: 'Classifica' }), standingsTable(league, club.id)),
      el('div', {},
        el('h2', { text: `Risultati (${results.length})` }),
        results.length
          ? el('ul', { class: 'results' }, ...results.map((r) => el('li', { class: r.isHome ? 'home' : 'away' },
            el('span', { class: 'muted', text: `${fmtDate(r.date)} · ${r.roundLabel}` }),
            el('div', {}, `${r.homeName} ${r.hg}-${r.ag} ${r.awayName}`),
            r.scorers && r.scorers.length ? el('div', { class: 'muted small', text: `Marcatori: ${r.scorers.join(', ')}` }) : null)))
          : el('p', { class: 'muted', text: 'Nessuna partita ancora giocata.' }),
        el('h2', { text: 'Rosa' }),
        squadList(current.squad)),
    ),
    el('div', { class: 'stack' },
      el('button', { onclick: () => saveScreen(false) }, 'Salvataggi'),
      el('button', { onclick: () => exportFile() }, 'Esporta in file'),
      el('button', { onclick: () => menu() }, 'Menu principale'),
    ),
  ));
}

function startRound() {
  const plan = planRound(current);
  if (plan.status !== 'ok') return dashboard('La stagione è conclusa.');
  if (!plan.userMatch) {
    current = commitRound(current, plan);
    persist();
    return dashboard(`${plan.roundLabel} giocata: il tuo club non è impegnato in questa giornata.`);
  }
  const u = plan.userMatch;
  const carried = plan.carried ? ` · con ${plural(plan.carried, 'recupero', 'recuperi')} di giornate precedenti` : '';
  let committed = false;
  renderLiveMatch(app, {
    match: u,
    roundLabel: `${plan.roundLabel}${carried} · ${fmtDate(u.date)} · ${u.home} – ${u.away}`,
    onBack: () => dashboard(),
    onFinish: () => {
      if (committed) return;
      committed = true;
      current = commitRound(current, plan);
      persist();
      dashboard(`${plan.roundLabel}: ${u.home} ${u.hg}-${u.ag} ${u.away}`);
    },
  });
}

function simulateLeftovers() {
  const plan = planRound(current);
  if (plan.status !== 'ok') return dashboard('Nessuna partita da simulare.');
  current = commitRound(current, plan);
  persist();
  dashboard(`Simulate ${plural(plan.matches.length, 'partita rimasta', 'partite rimaste')} di altri club.`);
}

function standingsTable(league, clubId) {
  const rows = computeStandings(league);
  return el('table', { class: 'table' },
    el('thead', {}, el('tr', {},
      ...['#', 'Squadra', 'G', 'V', 'N', 'P', 'Pt'].map((h) => el('th', { text: h })))),
    el('tbody', {}, ...rows.map((r) => el('tr', { class: r.teamId === clubId ? 'mine' : '' },
      el('td', { text: String(r.position) }),
      el('td', { text: r.name }),
      el('td', { text: String(r.played) }),
      el('td', { text: String(r.won) }),
      el('td', { text: String(r.drawn) }),
      el('td', { text: String(r.lost) }),
      el('td', { text: String(r.points) }),
    ))),
  );
}

function squadList(players) {
  const sorted = [...players].sort((a, b) => roleOrder(a.role) - roleOrder(b.role) || b.overall - a.overall);
  return el('ul', { class: 'squad' }, ...sorted.map((p) =>
    el('li', {},
      el('span', { class: 'role' }, ROLE_NAMES[p.role] || p.role),
      ` ${p.name}`,
      el('span', { class: 'muted', text: ` · ${p.age} anni · ${p.overall}` }))));
}

// Schermata salvataggi: slot con metadati, backup, import. Funziona dal menu e dentro la carriera.
function saveScreen(fromMenu) {
  const inCareer = Boolean(current) && !fromMenu;
  const note = el('p', { class: 'error' });
  const back = () => (fromMenu || !current ? menu() : dashboard());

  const rows = listSlots(store).map(({ slot, state, summary }) => {
    const info = state
      ? el('div', {},
        el('strong', { text: `Slot ${slot} · ${summary.club}` }),
        el('div', { class: 'muted small', text: `${summary.manager} · stagione ${summary.season} · giornata ${summary.matchday}` }),
        el('div', { class: 'muted small', text: `Salvato ${fmtDateTime(summary.savedAt)}${summary.lastMatch ? ` · ultima: ${summary.lastMatch}` : ''}` }))
      : el('div', {}, el('strong', { text: `Slot ${slot} · vuoto` }));
    const buttons = [];
    if (inCareer) {
      buttons.push(el('button', { onclick: () => overwriteSlot(slot, note) }, state ? 'Sovrascrivi' : 'Salva qui'));
    }
    if (state) {
      buttons.push(el('button', { onclick: () => loadFromSlot(slot, note) }, 'Carica'));
      buttons.push(el('button', { class: 'danger', onclick: () => removeSlot(slot, note) }, 'Elimina'));
    }
    return el('div', { class: 'row slot' }, info, el('div', { class: 'row-actions' }, ...buttons));
  });

  const backup = loadBackup(store);
  const backupBox = backup
    ? el('div', { class: 'backup' },
      el('p', {}, el('strong', { text: 'Backup dell\'ultimo stato valido' })),
      el('p', { class: 'muted small', text: `${backup.state.manager.name} · ${findClub(backup.state.clubId).name} · stagione ${backup.state.season} · giornata ${backup.state.matchday} · ${backup.reason} · ${fmtDateTime(backup.state.savedAt)}` }),
      el('button', { onclick: () => restoreBackup(note) }, 'Ripristina il backup'))
    : el('p', { class: 'muted small', text: 'Nessun backup disponibile.' });

  const fileInput = el('input', { type: 'file', accept: 'application/json,.json' });
  const importError = el('p', { class: 'error' });
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files[0];
    fileInput.value = '';
    if (!file) return;
    importError.textContent = '';
    let imported;
    try {
      imported = parseImport(await readFileText(file));
    } catch (err) {
      importError.textContent = err.message;
      return;
    }
    const club = findClub(imported.clubId).name;
    const ok = window.confirm(`Importare "${imported.manager.name}" (${club}, stagione ${imported.season}, giornata ${imported.matchday})?\nLa carriera corrente viene sostituita, ma il suo stato precedente resta nel backup.`);
    if (!ok) return;
    current = imported;
    replaceAutosave(store, current, 'import da file');
    dashboard('Salvataggio importato.');
  });

  render(el('section', { class: 'card wide' },
    el('h2', { text: 'Salvataggi' }),
    el('p', { class: 'muted', text: inCareer
      ? 'Il salvataggio automatico è sempre attivo. Puoi anche scrivere uno slot manuale.'
      : 'Carica uno slot o un file. Se c\'è una carriera aperta, viene sostituita solo dopo conferma.' }),
    note,
    ...rows,
    el('h3', { text: 'Backup' }),
    backupBox,
    el('h3', { text: 'Importa da file' }),
    fileInput,
    importError,
    el('div', { class: 'stack' },
      inCareer ? el('button', { onclick: () => exportFile() }, 'Esporta in file') : null,
      el('button', { onclick: back }, fromMenu || !current ? 'Indietro' : 'Torna alla carriera')),
  ));
}

function overwriteSlot(slot, note) {
  const existing = loadSlot(store, slot);
  const msg = existing
    ? `Sovrascrivere lo slot ${slot} (${findClub(existing.clubId).name}, stagione ${existing.season}, giornata ${existing.matchday})?\nIl contenuto precedente va nel backup.`
    : `Salvare la carriera nello slot ${slot}?`;
  if (!window.confirm(msg)) return;
  try {
    saveSlot(store, slot, current);
    saveScreen(false);
  } catch (err) {
    note.textContent = err.message;
  }
}

function loadFromSlot(slot, note) {
  const state = loadSlot(store, slot);
  if (!state) { note.textContent = 'Lo slot è vuoto o non valido.'; return; }
  const existing = loadAutosave(store);
  if (existing) {
    const ok = window.confirm(`Caricare lo slot ${slot}? La carriera corrente (${findClub(existing.clubId).name}, giornata ${existing.matchday}) viene sostituita e il suo stato va nel backup.`);
    if (!ok) return;
    replaceAutosave(store, state, `caricato slot ${slot}`);
  } else {
    autosave(store, state);
  }
  openCareer(state);
}

function removeSlot(slot, note) {
  const state = loadSlot(store, slot);
  if (!state) return;
  if (!window.confirm(`Eliminare lo slot ${slot} (${findClub(state.clubId).name}, stagione ${state.season})? Il contenuto va nel backup.`)) return;
  try {
    deleteSlot(store, slot);
    saveScreen(!current);
  } catch (err) {
    note.textContent = err.message;
  }
}

function restoreBackup(note) {
  const backup = loadBackup(store);
  if (!backup) { note.textContent = 'Nessun backup da ripristinare.'; return; }
  const existing = loadAutosave(store);
  if (!window.confirm(`Ripristinare il backup (${backup.state.manager.name}, ${findClub(backup.state.clubId).name}, giornata ${backup.state.matchday})? La carriera corrente viene sostituita.`)) return;
  if (existing) backupState(store, existing, 'prima del ripristino del backup');
  current = backup.state;
  autosave(store, current);
  dashboard('Backup ripristinato.');
}

function exportFile() {
  const blob = new Blob([exportJson(current)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = el('a', { href: url, download: 'calcio-manager-salvataggio.json' });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

menu();
