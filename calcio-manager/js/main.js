import { STAFF_ROLES, STAFF_ROLE_IDS, DEPARTMENTS, CONTRACT_YEARS, salaryFor, staffEffects, roundFinance, budgetOf, teamStrength, hireStaff, dismissStaff, renewStaff, answerIdea } from './engine/staff.js';
// Interfaccia: menu, scelta del club, cruscotto, partita live e salvataggi.
// Regola: ogni callback chiama una funzione senza argomenti (mai direttamente un evento DOM).
import { LEAGUE_LIST, findClub, findLeague, clubsOfLeague } from './data/clubs.js';
import { createCareer } from './engine/state.js';
import { computeStandings, countPlayed } from './engine/standings.js';
import {
  planRound, commitRound, currentLeague, nextUserFixture, clubResults, openMatchesCount, opponentReport,
} from './engine/season.js';
import { renderLiveMatch } from './ui/matchView.js';
import { lineupOf, strengths } from './engine/match.js';
import {
  STYLES, ROLE_LABEL, MAX_BENCH, defaultTactics, tacticsProblem, tacticWarnings, lineupFromTactics,
} from './engine/tactics.js';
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
    el('p', { class: 'strength', text: `Forza squadra: ${teamStrength(current.squad, current.tactics || defaultTactics(current.squad)) ?? 'n.d.'} · Cassa: ${budgetOf(current, club).cash} mila €` }),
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
      el('button', { onclick: () => tacticsScreen() }, 'Formazione e stile'),
      el('button', { onclick: () => staffScreen() }, `Staff e bilancio${current.ideas?.pending?.length ? ' (idea in attesa)' : ''}`),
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
    preview: reportNode(opponentReport(current), current),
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

// Report prima della partita: avversario, forza dei reparti, forma, giocatori chiave, la nostra forza.
function reportNode(rep, state) {
  if (!rep) return null;
  const ours = lineupFromTactics(state.squad, state.tactics || {}) || lineupOf(state.squad);
  const s = strengths(ours.starters);
  const f = (v) => String(Math.round(v));
  const formBadges = rep.forma.length
    ? el('span', { class: 'form' }, ...rep.forma.map((r) => el('span', { class: `form-${r}`, text: r })))
    : el('span', { class: 'muted', text: 'nessuna partita giocata' });
  return el('div', { class: 'report', 'aria-label': 'Report avversario' },
    el('h3', { text: `Avversario: ${rep.name} · ${rep.isHome ? 'in trasferta per te' : 'in casa per te'}` }),
    el('p', { class: 'muted small', text: `Reputazione ${rep.reputation} · modulo di base ${rep.modulo} · stile abituale ${rep.stile.toLowerCase()}` }),
    el('p', {}, el('strong', { text: 'Forza reparti: ' }),
      `attacco ${f(rep.forza.attacco)} · centrocampo ${f(rep.forza.centrocampo)} · difesa ${f(rep.forza.difesa)}`),
    el('p', {}, el('strong', { text: 'Tu: ' }),
      `attacco ${f(s.attack)} · centrocampo ${f(s.midfield)} · difesa ${f(s.defense)} · stile ${STYLES[state.tactics?.style || 'equilibrato'].label.toLowerCase()}`),
    el('p', {}, el('strong', { text: 'Forma recente: ' }), formBadges),
    el('p', {}, el('strong', { text: 'Giocatori chiave: ' }),
      rep.chiave.map((p) => `${p.name} (${ROLE_LABEL[p.role]}, ${p.overall})`).join(' · ')),
  );
}

// Schermata della formazione: 11 titolari, panchina, stile di gioco e avvisi sui ruoli.
function tacticsScreen() {
  const squad = current.squad;
  const base = current.tactics || defaultTactics(squad);
  const draft = { starters: [...base.starters], bench: [...base.bench], style: base.style };
  const error = el('p', { class: 'error' });
  const warnBox = el('ul', { class: 'warnings', 'aria-live': 'polite' });
  const strengthBox = el('p', { class: 'muted' });
  const countBox = el('p', { class: 'muted' });
  const styleSelect = el('select', {
    'aria-label': 'Stile di gioco',
    onchange: (e) => { draft.style = e.target.value; refresh(); },
  }, ...Object.entries(STYLES).map(([k, v]) => {
    const opt = el('option', { value: k, text: v.label });
    if (k === draft.style) opt.selected = true;
    return opt;
  }));
  const checks = [];
  const byId = new Map(squad.map((p) => [p.id, p]));
  const sorted = [...squad].sort((a, b) => ['PO', 'DF', 'CC', 'AT'].indexOf(a.role) - ['PO', 'DF', 'CC', 'AT'].indexOf(b.role) || b.overall - a.overall);
  const table = el('table', { class: 'table tactics' },
    el('thead', {}, el('tr', {},
      ...['Titolare', 'Riserva', 'Ruolo', 'Giocatore', 'Età', 'Valutazione'].map((h) => el('th', { text: h })))),
    el('tbody', {}, ...sorted.map((p) => {
      const start = el('input', { type: 'checkbox', 'aria-label': `Titolare: ${p.name}`, onchange: (e) => toggle(p.id, 'starters', e.target.checked) });
      const bench = el('input', { type: 'checkbox', 'aria-label': `Riserva: ${p.name}`, onchange: (e) => toggle(p.id, 'bench', e.target.checked) });
      checks.push({ id: p.id, start, bench });
      return el('tr', {},
        el('td', {}, start), el('td', {}, bench),
        el('td', { text: ROLE_LABEL[p.role] }), el('td', { text: p.name }),
        el('td', { text: String(p.age) }), el('td', { text: String(p.overall) }));
    })));

  function toggle(id, list, on) {
    error.textContent = '';
    const other = list === 'starters' ? 'bench' : 'starters';
    if (on) {
      const max = list === 'starters' ? 11 : MAX_BENCH;
      if (draft[list].length >= max) {
        error.textContent = list === 'starters' ? 'Hai già 11 titolari: toglierne uno prima di aggiungerne un altro.' : `La panchina ha al massimo ${MAX_BENCH} giocatori.`;
        refresh();
        return;
      }
      draft[list] = [...draft[list], id];
      draft[other] = draft[other].filter((x) => x !== id);
    } else {
      draft[list] = draft[list].filter((x) => x !== id);
    }
    refresh();
  }

  function refresh() {
    for (const c of checks) {
      c.start.checked = draft.starters.includes(c.id);
      c.bench.checked = draft.bench.includes(c.id);
    }
    const n = draft.starters.length;
    countBox.textContent = `Titolari: ${n}/11 · Riserve: ${draft.bench.length}/${MAX_BENCH}`;
    const starters = draft.starters.map((id) => byId.get(id)).filter(Boolean);
    const s = strengths(starters);
    strengthBox.textContent = starters.length
      ? `Forza reparti: attacco ${Math.round(s.attack)} · centrocampo ${Math.round(s.midfield)} · difesa ${Math.round(s.defense)}`
      : '';
    const problem = n === 11 ? tacticsProblem(squad, draft) : null;
    const warnings = n === 11 ? tacticWarnings(squad, draft) : [];
    if (n !== 11) warnings.unshift(`Seleziona ${11 - n > 0 ? `altri ${11 - n}` : 'nessun altro'} titolari: servono esattamente 11.`);
    if (problem) warnings.unshift(problem[0].toUpperCase() + problem.slice(1) + '.');
    warnBox.replaceChildren(...warnings.map((w) => el('li', { text: w })));
    saveBtn.disabled = Boolean(problem) || n !== 11;
  }

  const saveBtn = el('button', { class: 'primary', onclick: () => {
    const problem = tacticsProblem(squad, draft);
    if (problem) { error.textContent = problem; return; }
    current = { ...current, tactics: { starters: [...draft.starters], bench: [...draft.bench], style: draft.style } };
    persist();
    dashboard('Formazione salvata: sarà usata nella prossima partita.');
  } }, 'Salva formazione');

  render(el('section', { class: 'card wide' },
    el('h1', { text: 'Formazione e stile di gioco' }),
    el('p', { class: 'muted', text: 'Scegli 11 titolari e fino a 7 riserve. I cambi durante la partita restano automatici.' }),
    el('label', { class: 'speed' }, 'Stile ', styleSelect),
    countBox, strengthBox, warnBox, error,
    el('div', { class: 'tactics-scroll' }, table),
    el('div', { class: 'stack' },
      saveBtn,
      el('button', { onclick: () => {
        const d = defaultTactics(squad);
        draft.starters = d.starters; draft.bench = d.bench; draft.style = d.style;
        styleSelect.value = d.style;
        error.textContent = '';
        refresh();
      } }, 'Formazione automatica'),
      el('button', { onclick: () => dashboard() }, 'Indietro')),
  ));
  refresh();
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


// Staff e bilancio: assunzioni, contratti, crepe, bilancio e idee dello staff.
function staffScreen(note = '') {
  const club = findClub(current.clubId);
  const budget = budgetOf(current, club);
  const fin = roundFinance(current, club);
  const effects = staffEffects(current.staff);
  const strength = teamStrength(current.squad, current.tactics || defaultTactics(current.squad));
  const season = current.season;
  const error = el('p', { class: 'error' });
  const notice = note ? el('p', { class: 'note', text: note }) : null;

  const act = (fn) => {
    const r = fn();
    if (r.error) { error.textContent = r.error; return; }
    current = r.state;
    persist();
    staffScreen(r.penalty !== undefined ? `Licenziamento: penale di ${r.penalty} mila €.` : 'Fatto.');
  };

  const roleSelect = el('select', { 'aria-label': 'Ruolo da assumere', onchange: () => preview() },
    ...STAFF_ROLE_IDS.map((id) => el('option', { value: id, text: `${STAFF_ROLES[id].label} (${DEPARTMENTS[STAFF_ROLES[id].dept]})` })));
  const nameInput = el('input', { type: 'text', 'aria-label': 'Nome del nuovo membro', placeholder: 'Nome (facoltativo)', maxlength: '60' });
  const yearsSelect = el('select', { 'aria-label': 'Durata del contratto', onchange: () => preview() },
    ...Array.from({ length: CONTRACT_YEARS.max - CONTRACT_YEARS.min + 1 }, (_, i) => CONTRACT_YEARS.min + i)
      .map((y) => el('option', { value: String(y), text: `${y} ${y === 1 ? 'anno' : 'anni'}` })));
  const costBox = el('p', { class: 'muted' });
  function preview() {
    const sal = salaryFor(roleSelect.value, club.reputation);
    costBox.textContent = `Stipendio annuo ${sal} mila € · firma ${Math.round(sal * 0.5)} mila €`;
  }
  preview();

  const rows = (current.staff || []).map((m) => {
    const left = Math.max(0, m.expiresSeason - season + 1);
    const penalty = Math.round(m.salary * 0.5 * left);
    return el('tr', {},
      el('td', { text: m.name }),
      el('td', { text: STAFF_ROLES[m.roleId].label }),
      el('td', { text: DEPARTMENTS[STAFF_ROLES[m.roleId].dept] }),
      el('td', { text: `${m.salary} mila €` }),
      el('td', { text: left > 0 ? `${left} ${left === 1 ? 'anno' : 'anni'}` : 'in scadenza' }),
      el('td', {},
        el('button', { onclick: () => act(() => renewStaff(current, m.id, season)) }, 'Rinnova'),
        ' ',
        el('button', { onclick: () => {
          if (!window.confirm(`Licenziare ${m.name}? Penale stimata: ${penalty} mila €.`)) return;
          act(() => dismissStaff(current, m.id, club, season));
        } }, 'Licenzia')));
  });

  const ideas = (current.ideas?.pending || []).map((idea) => el('li', { class: 'idea' },
    el('strong', { text: idea.title }),
    el('p', { class: 'muted', text: idea.text }),
    el('button', { class: 'primary', onclick: () => act(() => answerIdea(current, idea.id, true, club, current.squad)) }, 'Accetta'),
    ' ',
    el('button', { onclick: () => act(() => answerIdea(current, idea.id, false, club, current.squad)) }, 'Rifiuta')));

  render(el('section', { class: 'card wide' },
    el('h1', { text: 'Staff e bilancio' }),
    notice, error,
    el('div', { class: 'split' },
      el('div', {},
        el('h2', { text: 'Bilancio' }),
        el('ul', { class: 'finance' },
          el('li', {}, `Cassa: ${budget.cash} mila €`),
          el('li', {}, `Budget annuo: ${budget.annual} mila €`),
          el('li', {}, `Incasso per giornata: +${fin.income} mila €`),
          el('li', {}, `Stipendi per giornata: -${fin.wages} mila €`),
          el('li', {}, `Saldo per giornata: ${fin.net >= 0 ? '+' : ''}${fin.net} mila €`),
          el('li', {}, `Forza squadra: ${strength ?? 'n.d.'}`)),
        el('h2', { text: 'Reparti' }),
        el('ul', { class: 'finance' },
          ...Object.entries(DEPARTMENTS).map(([k, label]) => el('li', {},
            `${label}: ${effects.counts[k]} addetti · efficacia ${Math.round((effects.mult[k] - 1) * 100)}%`))),
        effects.warnings.length ? el('ul', { class: 'warnings', 'aria-label': 'Avvisi dello staff' }, ...effects.warnings.map((w) => el('li', { text: w }))) : null,
        el('h2', { text: 'Idee dello staff' }),
        ideas.length ? el('ul', { class: 'ideas' }, ...ideas) : el('p', { class: 'muted', text: 'Nessuna idea in attesa.' })),
      el('div', {},
        el('h2', { text: `Staff (${(current.staff || []).length})` }),
        rows.length
          ? el('table', { class: 'table' },
            el('thead', {}, el('tr', {}, ...['Nome', 'Ruolo', 'Area', 'Stipendio', 'Contratto', ''].map((h) => el('th', { text: h })))),
            el('tbody', {}, ...rows))
          : el('p', { class: 'muted', text: 'Nessun membro dello staff.' }),
        el('h2', { text: 'Assumi' }),
        el('form', { class: 'hire', onsubmit: (e) => {
          e.preventDefault();
          act(() => hireStaff(current, { roleId: roleSelect.value, name: nameInput.value, years: yearsSelect.value, season }, club));
        } },
        el('label', {}, 'Ruolo ', roleSelect),
        el('label', {}, 'Nome ', nameInput),
        el('label', {}, 'Contratto ', yearsSelect),
        costBox,
        el('button', { class: 'primary', type: 'submit' }, 'Assumi'))),
    ),
    el('div', { class: 'stack' }, el('button', { onclick: () => dashboard() }, 'Indietro')),
  ));
}
