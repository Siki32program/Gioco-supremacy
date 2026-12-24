import { TERMS, requestLoan, acceptLoanProposal, repayLoan, answerClubRequest, riskLabel } from './engine/loans.js';
import { SPONSOR_KINDS, OBJECTIVES, acceptSponsorOffer, rejectSponsorOffer } from './engine/sponsors.js';
import { hirePreview, STAFF_ROLES, STAFF_ROLE_IDS, DEPARTMENTS, CONTRACT_YEARS, CHANNELS, CHANNEL_LABEL, MAX_PER_ROLE, FIRING_FRACTION, RENEW_FEE_FRACTION, SIGNING_FRACTION, IDEA_KINDS, IDEA_RULES, salaryFor, staffEffects, roundFinance, budgetOf, teamStrength, hireStaff, dismissStaff, renewStaff, answerIdea, talentTarget, activeTechBoost, roleOf } from './engine/staff.js';
// Interfaccia: menu, scelta del club, cruscotto, partita live e salvataggi.
// Regola: ogni callback chiama una funzione senza argomenti (mai direttamente un evento DOM).
import { LEAGUE_LIST, findClub, findLeague, clubsOfLeague } from './data/clubs.js';
import { createCareer } from './engine/state.js';
import { computeStandings, countPlayed } from './engine/standings.js';
import {
  planRound, commitRound, currentLeague, nextUserFixture, clubResults, openMatchesCount, opponentReport,
} from './engine/season.js';
import { renderLiveMatch } from './ui/matchView.js';
import { lineupOf, strengths, withStaff } from './engine/match.js';
import { userStaffMult } from './engine/season.js';
import {
  STYLES, ROLE_LABEL, MAX_BENCH, defaultTactics, tacticsProblem, tacticWarnings, lineupFromTactics,
} from './engine/tactics.js';
import { fmtDate, fmtDateTime, ROLE_NAMES, roleOrder, plural } from './ui/format.js';

// Cosa include il numero di forza: reparti, staff e stile di gioco; la formazione è automatica se non è stata salvata.
const strengthNote = (st) => (st.tactics
  ? `include staff, stile ${(STYLES[st.tactics.style] || STYLES.equilibrato).label.toLowerCase()}, formazione salvata`
  : 'include staff, stile equilibrato, XI automatico');
import {
  autosave, loadAutosave, replaceAutosave, listSlots, saveSlot, loadSlot, deleteSlot,
  exportJson, parseImport, loadBackup, backupState, autosaveStatus,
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

// Avviso persistente se l'ultimo salvataggio è fallito: mai silenzioso.
let saveError = '';
function render(...nodes) {
  const warn = saveError ? [el('p', { class: 'error', role: 'alert', text: saveError })] : [];
  app.replaceChildren(...warn, ...nodes);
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
// Ritorna false se il salvataggio non riesce: l'utente vede l'avviso e può esportare il salvataggio.
function persist() {
  if (!current) return true;
  try {
    autosave(store, current);
    saveError = '';
    return true;
  } catch (err) {
    console.error(err);
    saveError = 'Salvataggio automatico non riuscito: la carriera non è stata salvata sul dispositivo. Esporta il salvataggio in JSON dalla schermata Salvataggi.';
    return false;
  }
}

function menu() {
  const auto = loadAutosave(store);
  const buttons = [
    el('button', { class: 'primary', onclick: () => chooseClub() }, 'Nuova carriera'),
  ];
  const autoStatus = autosaveStatus(store);
  if (auto) {
    const club = findClub(auto.clubId);
    buttons.push(el('button', { onclick: () => openCareer(auto) },
      `Continua · ${club.name}, stagione ${auto.season}, giornata ${auto.matchday}`));
  }
  buttons.push(el('button', { onclick: () => saveScreen(true) }, 'Salvataggi e importazione'));
  const corruptNote = autoStatus === 'corrupt'
    ? el('p', { class: 'warn', text: '⚠ Il salvataggio automatico non è leggibile: non è stato sovrascritto. Puoi ripristinare un backup dalla schermata Salvataggi.' })
    : null;
  render(el('section', { class: 'card' },
    el('h1', {}, 'Calcio Manager'),
    el('p', { class: 'muted' }, 'Gestionale di calcio, in locale, per uso personale.'),
    persistent ? null : el('p', { class: 'warn' }, '⚠ Il browser non consente di salvare su questo dispositivo: i salvataggi valgono solo per questa scheda.'),
    corruptNote,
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
        const existing = loadAutosave(store);
        if (existing) {
          const old = findClub(existing.clubId).name;
          if (!window.confirm(`Hai già una carriera salvata (${old}, stagione ${existing.season}). Crearne una nuova la sostituisce: la precedente andrà nel backup. Continuare?`)) return;
          replaceAutosave(store, state, 'nuova carriera');
          current = state;
          dashboard('Nuova carriera creata. La precedente è nel backup.');
          return;
        }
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
    el('p', { class: 'strength', text: `Forza squadra: ${teamStrength(current.squad, current.tactics || defaultTactics(current.squad)) ?? 'n.d.'} (${strengthNote(current)}) · Cassa: ${budgetOf(current, club).cash} mila €` }),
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
      el('button', { onclick: () => financeScreen() }, 'Finanza: prestiti e sponsor'),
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
  // Report avversario calcolato prima del commit (il commit sposta la prossima partita).
  const preview = reportNode(opponentReport(current), current);
  // Commit prima della vista: il risultato è fissato e salvato prima di mostrare la partita.
  // Tornare indietro non permette più di rigiocare la stessa giornata con altre scelte.
  current = commitRound(current, plan);
  persist();
  renderLiveMatch(app, {
    match: u,
    preview,
    roundLabel: `${plan.roundLabel}${carried} · ${fmtDate(u.date)} · ${u.home} – ${u.away}`,
    onBack: () => dashboard(`${plan.roundLabel} giocata: ${u.home} ${u.hg}-${u.ag} ${u.away}.`),
    onFinish: () => dashboard(`${plan.roundLabel}: ${u.home} ${u.hg}-${u.ag} ${u.away}`),
  });
}

// Report prima della partita: avversario, forza dei reparti, forma, giocatori chiave, la nostra forza.
function reportNode(rep, state) {
  if (!rep) return null;
  const ours = lineupFromTactics(state.squad, state.tactics || {}) || lineupOf(state.squad);
  const complete = Boolean(state.tactics && state.tactics.starters && state.tactics.starters.length === 11);
  const s = withStaff({ staffMult: userStaffMult(state) }, strengths(ours.starters));
  const f = (v) => String(Math.round(v));
  const formBadges = rep.forma.length
    ? el('span', { class: 'form' }, ...rep.forma.map((r) => el('span', { class: `form-${r}`, text: r })))
    : el('span', { class: 'muted', text: 'nessuna partita giocata' });
  return el('div', { class: 'report', 'aria-label': 'Report avversario' },
    el('h3', { text: `Avversario: ${rep.name} · ${rep.isHome ? 'tu giochi in casa' : 'tu giochi in trasferta'}` }),
    el('p', { class: 'muted small', text: `Reputazione ${rep.reputation} · modulo di base ${rep.modulo} · stile abituale ${rep.stile.toLowerCase()}` }),
    el('p', {}, el('strong', { text: 'Forza reparti: ' }),
      `attacco ${f(rep.forza.attacco)} · centrocampo ${f(rep.forza.centrocampo)} · difesa ${f(rep.forza.difesa)}`),
    el('p', {}, el('strong', { text: 'Tu: ' }),
      complete
        ? `attacco ${f(s.attack)} · centrocampo ${f(s.midfield)} · difesa ${f(s.defense)} · stile ${STYLES[state.tactics?.style || 'equilibrato'].label.toLowerCase()} · include staff`
        : 'formazione incompleta: scegline 11 titolari per vedere le forze'),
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
    el('div', { class: 'tactics-scroll', tabindex: '0', role: 'region', 'aria-label': 'Tabella della formazione' }, table),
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
  return el('ul', { class: 'squad', tabindex: '0', role: 'region', 'aria-label': 'Elenco della rosa' }, ...sorted.map((p) =>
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


// Finanza: prestiti (proposte di banche e club, richieste dei club, prestiti in corso) e sponsor.
function financeScreen(note = '') {
  const club = findClub(current.clubId);
  const budget = budgetOf(current, club);
  const peers = clubsOfLeague(club.leagueId).filter((c) => c.id !== club.id);
  const error = el('p', { class: 'error', role: 'alert' });
  const notice = note ? el('p', { class: 'note', role: 'status', text: note }) : null;
  const act = (fn, message) => {
    const r = fn();
    if (r.state && r.error) { // richiesta chiusa con un rifiuto: lo stato cambia comunque
      current = r.state;
      persist();
      financeScreen(r.error);
      return;
    }
    if (r.error) { error.textContent = r.error; return; }
    current = r.state;
    persist();
    financeScreen(message(r));
  };
  const pct = (r) => `${(r * 100).toFixed(1).replace('.', ',')}%`;
  const money = (v) => `${v} mila €`;
  const board = current.loanBoard || { myRequest: null, clubRequests: [] };
  const sp = current.sponsors || { offers: [], active: [], settled: false, history: [] };

  // Richiesta di prestito: importo e durata, poi le proposte di banche e club.
  const amountInput = el('input', { type: 'number', min: '1', step: '1', 'aria-label': 'Importo richiesto in migliaia di euro' });
  const termSelect = el('select', { 'aria-label': 'Durata del prestito' },
    ...TERMS.map((t) => el('option', { value: String(t.rounds), text: `${t.label}${t.premium ? ` (+${(t.premium * 100).toFixed(1).replace('.', ',')} punti di tasso)` : ''}` })));
  const req = board.myRequest;
  const proposals = req ? el('div', { class: 'proposals' },
    el('p', { class: 'small', text: `Richiesta: ${money(req.amount)} per ${req.rounds} giornate. Proposte valide fino alla giornata ${req.expiresMatchday}.` }),
    el('ul', {}, ...req.proposals.map((p) => el('li', { class: 'proposal' },
      el('strong', { text: p.lenderName }),
      el('span', { class: 'small', text: ` · ${p.lenderKind === 'banca' ? 'banca' : 'club'} · tasso ${pct(p.rate)} annuo` }),
      ' ',
      p.ok
        ? el('button', { class: 'primary', onclick: () => act(() => acceptLoanProposal(current, p.id, club), () => `Prestito da ${p.lenderName} accettato.`) }, 'Accetta')
        : el('span', { class: 'muted small', text: `Non disponibile: ${p.reason}` }))))) : null;

  // Richieste dei club: accetta alle condizioni offerte, oppure proponi un tasso entro il limite del club.
  const clubRows = (board.clubRequests || []).map((r) => {
    const rateIn = el('input', { type: 'number', step: '0.1', min: '0.1', 'aria-label': `Tasso che proponi a ${r.borrowerName}, in percentuale` });
    const amtIn = el('input', { type: 'number', step: '1', min: '1', 'aria-label': `Importo che proponi a ${r.borrowerName}, in migliaia di euro` });
    return el('li', { class: 'request' },
      el('strong', { text: r.borrowerName }),
      el('p', { class: 'small', text: `Chiede ${money(r.amount)} per ${r.rounds} giornate e offre ${pct(r.rate)} annuo. Rischio di insolvenza: ${riskLabel(r.defaultChance)}. Scade alla giornata ${r.expiresMatchday}.` }),
      el('button', { class: 'primary', onclick: () => act(() => answerClubRequest(current, r.id, { accept: true }, club), () => `Prestito concesso a ${r.borrowerName} alle condizioni offerte.`) }, 'Accetta così'),
      ' ',
      el('label', {}, 'Tua proposta di tasso ', rateIn), ' ',
      el('label', {}, 'Importo ', amtIn), ' ',
      el('button', { onclick: () => act(() => answerClubRequest(current, r.id, {
        accept: true,
        rate: rateIn.value ? Number(rateIn.value.replace(',', '.')) / 100 : undefined,
        amount: amtIn.value || undefined,
      }, club), () => `Proposta inviata a ${r.borrowerName}: accettata.`) }, 'Invia proposta'),
      ' ',
      el('button', { onclick: () => act(() => answerClubRequest(current, r.id, { accept: false }, club), () => 'Richiesta rifiutata.') }, 'Rifiuta'));
  });

  const loanRows = (current.loans || []).map((l) => {
    const repay = el('input', { type: 'number', min: '1', step: '1', 'aria-label': `Importo da rimborsare a ${l.lenderName}` });
    return el('li', { class: 'loan' },
      el('strong', { text: l.lenderName }),
      el('span', { class: 'small', text: ` · residuo ${money(l.principal)} · ${pct(l.rate)} annuo · scadenza giornata ${l.dueMatchday}${l.extended ? ' (prorogato: tasso più alto)' : ''}` }),
      el('div', { class: 'repay' },
        el('label', {}, 'Rimborso ', repay), ' ',
        el('button', { onclick: () => act(() => repayLoan(current, { loanId: l.id, amount: repay.value }, club), (r) => `Rimborsati ${money(r.paid)} a ${l.lenderName}.`) }, 'Rimborsa'), ' ',
        el('button', { onclick: () => act(() => repayLoan(current, { loanId: l.id, amount: l.principal }, club), () => `Prestito a ${l.lenderName} estinto.`) }, 'Estingui')));
  });
  const lentRows = (current.lent || []).map((l) => el('li', { class: 'loan' },
    el('strong', { text: l.borrowerName }),
    el('span', { class: 'small', text: ` · capitale ${money(l.principal)} · ${pct(l.rate)} annuo · scadenza giornata ${l.dueMatchday}` })));
  const doneRows = (current.lentDone || []).slice().reverse().map((l) => el('li', { class: 'small' },
    `${l.borrowerName}: ${money(l.principal)} · ${l.status === 'insolvente' ? 'insolvente, capitale perso' : 'rimborsato'}`));

  // Sponsor: descrizione dei termini di ogni tipo.
  const terms = (c) => {
    if (c.kind === 'anticipato') return `${money(c.amount)} subito, alla firma.`;
    if (c.kind === 'rate') return `${money(c.total)} in ${c.duration} giornate (${money(c.perRound)} a giornata).`;
    if (c.kind === 'bonus') return `${money(c.perWin)} per ogni vittoria nelle prossime ${c.duration} giornate. Se non vinci, non ricevi nulla.`;
    return `${money(c.amount)} a fine stagione, solo se: ${OBJECTIVES[c.objective].label}.`;
  };
  const offerRows = sp.settled ? [] : sp.offers.map((o) => el('li', { class: 'sponsor' },
    el('strong', { text: o.sponsorName }),
    el('span', { class: 'small', text: ` · ${SPONSOR_KINDS[o.kind].title}` }),
    el('p', { class: 'small', text: terms(o) }),
    el('p', { class: 'muted small', text: `${SPONSOR_KINDS[o.kind].text} Scade alla giornata ${o.expiresMatchday}.` }),
    el('button', { class: 'primary', onclick: () => act(() => acceptSponsorOffer(current, o.id, club), () => `Sponsor firmato: ${o.sponsorName}.`) }, 'Accetta'), ' ',
    el('button', { onclick: () => act(() => ({ state: rejectSponsorOffer(current, o.id) }), () => 'Offerta rifiutata.') }, 'Rifiuta')));
  const activeRows = sp.active.map((c) => el('li', { class: 'sponsor' },
    el('strong', { text: c.sponsorName }),
    el('span', { class: 'small', text: ` · ${SPONSOR_KINDS[c.kind].title}${c.roundsLeft ? ` · ancora ${c.roundsLeft} giornate` : ' · fino a fine stagione'}` }),
    el('p', { class: 'small', text: terms(c) })));
  const sponsorHistory = (sp.history || []).slice().reverse().map((h) => el('li', { class: 'small' },
    `${h.name}: ${h.amount ? `+${money(h.amount)}` : 'nessun incasso'} · ${h.note} (giornata ${h.matchday})`));

  render(el('section', { class: 'card wide' },
    el('h1', { text: 'Finanza: prestiti e sponsor' }),
    notice, error,
    el('p', { class: 'strength', text: `Cassa: ${money(budget.cash)} · Debito: ${money(budget.debt)} · Budget annuo: ${money(budget.annual)}` }),
    el('div', { class: 'split' },
      el('div', {},
        el('h2', { text: 'Prestiti: lista dei prestiti' }),
        el('p', { class: 'muted small', text: 'Chiedi un importo e una durata: banche e club ti fanno le loro proposte. Il tasso dipende da reputazione e liquidità, e cresce con la durata. Il rimborso anticipato è libero.' }),
        el('div', { class: 'hire' },
          el('label', {}, 'Importo ', amountInput), ' ',
          el('label', {}, 'Durata ', termSelect), ' ',
          el('button', { class: 'primary', onclick: () => act(() => requestLoan(current, { amount: amountInput.value, rounds: termSelect.value }, club, peers), () => 'Proposte ricevute.') }, 'Chiedi prestito')),
        proposals,
        el('h3', { text: 'Richieste dei club' }),
        clubRows.length ? el('ul', {}, ...clubRows) : el('p', { class: 'muted', text: 'Nessuna richiesta dei club in questo momento.' }),
        el('h3', { text: 'Prestiti in corso' }),
        loanRows.length ? el('ul', {}, ...loanRows) : el('p', { class: 'muted', text: 'Nessun prestito in corso.' }),
        lentRows.length ? el('details', { open: '' }, el('summary', { text: 'Prestiti concessi ai club' }), el('ul', {}, ...lentRows)) : null,
        doneRows.length ? el('details', {}, el('summary', { text: 'Prestiti conclusi' }), el('ul', {}, ...doneRows)) : null),
      el('div', {},
        el('h2', { text: 'Sponsor' }),
        el('p', { class: 'muted small', text: `Valore più alto per i club più importanti. Massimo tre sponsor attivi. ${sp.settled ? 'Stagione conclusa: nessuna nuova offerta.' : ''}` }),
        offerRows.length ? el('ul', {}, ...offerRows) : el('p', { class: 'muted', text: sp.settled ? '' : 'Nessuna offerta in questo momento.' }),
        el('h3', { text: 'Contratti attivi' }),
        activeRows.length ? el('ul', {}, ...activeRows) : el('p', { class: 'muted', text: 'Nessun contratto attivo.' }),
        sponsorHistory.length ? el('details', {}, el('summary', { text: 'Storico incassi' }), el('ul', {}, ...sponsorHistory)) : null)),
    el('div', { class: 'stack' }, el('button', { onclick: () => dashboard() }, 'Indietro'))));
}

// Staff e bilancio: canali, assunzioni, rinnovi, prestiti, cassa e idee dello staff.
function staffScreen(note = '') {
  const club = findClub(current.clubId);
  const budget = budgetOf(current, club);
  const fin = roundFinance(current, club);
  const effects = staffEffects(current.staff);
  const strength = teamStrength(current.squad, current.tactics || defaultTactics(current.squad));
  const season = current.season;
  const error = el('p', { class: 'error', role: 'alert' });
  const notice = note ? el('p', { class: 'note', role: 'status', text: note }) : null;
  const negative = budget.cash < 0;

  const act = (fn, message) => {
    const r = fn();
    if (r.error) { error.textContent = r.error; return; }
    current = r.state;
    persist();
    staffScreen(message(r));
  };
  const money = (v) => `${v} mila €`;
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

  // Assunzione con anteprima: stipendio del prossimo addetto, firma e cassa risultante.
  const roleSelect = el('select', { 'aria-label': 'Ruolo da assumere', onchange: () => preview() },
    ...STAFF_ROLE_IDS.map((id) => el('option', { value: id, text: `${STAFF_ROLES[id].label} (${DEPARTMENTS[STAFF_ROLES[id].dept]})` })));
  const nameInput = el('input', { type: 'text', 'aria-label': 'Nome del nuovo membro', placeholder: 'Nome (facoltativo)', maxlength: '60' });
  const yearsSelect = el('select', { 'aria-label': 'Durata del contratto', onchange: () => preview() },
    ...Array.from({ length: CONTRACT_YEARS.max - CONTRACT_YEARS.min + 1 }, (_, i) => CONTRACT_YEARS.min + i)
      .map((y) => el('option', { value: String(y), text: plural(y, 'anno', 'anni') })));
  const costBox = el('p', { class: 'muted', 'aria-live': 'polite' });
  function preview() {
    const copies = (current.staff || []).filter((m) => m.roleId === roleSelect.value).length;
    if (copies >= MAX_PER_ROLE) {
      costBox.textContent = `${STAFF_ROLES[roleSelect.value].label}: già ${MAX_PER_ROLE} addetti, non è possibile assumerne altri.`;
      return;
    }
    const sal = salaryFor(roleSelect.value, club.reputation, copies + 1);
    const sign = Math.round(sal * SIGNING_FRACTION);
    const after = budget.cash - sign;
    const pv = hirePreview(current.staff, roleSelect.value, club.reputation);
    const effectText = pv ? pv.rows.map((r) => `${r.label} ${r.before.toFixed(2).replace('.', ',')} → ${r.after.toFixed(2).replace('.', ',')}`).join(' · ') : '';
    costBox.textContent = `Stipendio annuo ${money(sal)}${copies ? ' (secondo addetto: costo doppio, effetto dimezzato)' : ''} · firma ${money(sign)} · cassa dopo la firma ${money(after)}${after < 0 ? ' (non possibile)' : ''}`
      + (effectText ? ` · effetto sul moltiplicatore: ${effectText}` : '')
      + (pv && pv.warning ? ` · ${pv.warning}` : '');
  }
  preview();

  const rows = (current.staff || []).map((m) => {
    const role = roleOf(m.roleId);
    const left = Math.max(0, m.expiresSeason - season + 1);
    const penalty = Math.round(m.salary * FIRING_FRACTION * left);
    const fee = Math.round(m.salary * RENEW_FEE_FRACTION);
    const renewable = Math.min(Math.max(m.expiresSeason, season - 1) + 2, season + 2) > m.expiresSeason;
    return el('tr', {},
      el('td', { text: m.name }),
      el('td', { text: role.label }),
      el('td', { text: DEPARTMENTS[role.dept] }),
      el('td', { text: money(m.salary) }),
      el('td', { text: left > 0 ? `${plural(left, 'anno residuo', 'anni residui')}` : 'in scadenza' }),
      el('td', {},
        el('button', { disabled: !renewable || negative ? '' : null, title: negative ? 'Cassa negativa' : '', onclick: () => act(() => renewStaff(current, m.id, season, club), (r) => `Rinnovo: pagati ${money(r.fee)}.`) },
          renewable ? `Rinnova (${money(fee)})` : 'Rinnovo al massimo'),
        ' ',
        el('button', { onclick: () => {
          if (!window.confirm(`Licenziare ${m.name}? Penale: ${money(penalty)}.`)) return;
          act(() => dismissStaff(current, m.id, club, season), (r) => `Licenziamento: penale di ${money(r.penalty)}.`);
        } }, 'Licenzia')));
  });

  // Canali di effetto: somma dei pesi e moltiplicatore.
  const channelRows = CHANNELS.map((ch) => el('li', {},
    `${CHANNEL_LABEL[ch]}: peso ${effects.sums[ch].toFixed(1).replace('.', ',')} · efficacia ${effects.mult[ch] >= 1 ? '+' : ''}${Math.round((effects.mult[ch] - 1) * 100)}%`));

  // Idee: tipo, effetto e scadenza. Il bersaglio del talento è nominato prima di accettare.
  const ideaEffectText = (idea) => {
    const e = IDEA_KINDS[idea.kindId].effect;
    if (e.kind === 'boost') return `+${Math.round(e.amount * 100)}% sul reparto tecnico per ${plural(e.rounds, 'partita', 'partite')} (massimo +${Math.round(IDEA_RULES.boostCap * 100)}% in totale)`;
    if (e.kind === 'cash') return `incasso di ${money(Math.round(budget.annual * e.share))}`;
    const target = talentTarget(current);
    return target ? `+${e.amount} a ${target.name} (${ROLE_LABEL[target.role]}, valutazione ${target.overall}, potenziale ${target.potential})` : 'nessun bersaglio disponibile';
  };
  const ideas = (current.ideas?.pending || []).map((idea) => el('li', { class: 'idea' },
    el('strong', { text: IDEA_KINDS[idea.kindId].title }),
    el('p', { class: 'muted', text: IDEA_KINDS[idea.kindId].text }),
    el('p', { class: 'small', text: `Effetto: ${ideaEffectText(idea)}. Scade dopo la giornata ${idea.expiresMatchday - 1}.` }),
    el('button', { class: 'primary', onclick: () => act(() => answerIdea(current, idea.id, true, club, current.squad), () => 'Idea accettata.') }, 'Accetta'),
    ' ',
    el('button', { onclick: () => act(() => answerIdea(current, idea.id, false, club, current.squad), () => 'Idea rifiutata.') }, 'Rifiuta')));
  const boost = activeTechBoost(current);

  render(el('section', { class: 'card wide' },
    el('h1', { text: 'Staff e bilancio' }),
    notice, error,
    el('p', { class: 'strength', text: `Forza squadra: ${strength ?? 'n.d.'} (${strengthNote(current)}) · Cassa: ${money(budget.cash)} · Debito: ${money(budget.debt)}` }),
    negative ? el('p', { class: 'warn', role: 'alert', text: '⚠ Cassa negativa: assunzioni e rinnovi sono bloccati. Puoi chiedere un prestito.' }) : null,
    el('div', { class: 'split' },
      el('div', {},
        el('h2', { text: 'Bilancio' }),
        el('ul', { class: 'finance' },
          el('li', {}, `Budget annuo: ${money(budget.annual)}`),
          el('li', {}, `Incasso per giornata: +${money(fin.income)}`),
          el('li', {}, `Stipendi per giornata: -${money(fin.wages)}`),
          el('li', {}, `Interessi sui prestiti per giornata: -${money(fin.interest)}`),
          fin.lentIncome ? el('li', {}, `Interessi dai prestiti concessi: +${money(fin.lentIncome)}`) : null,
          el('li', {}, `Saldo per giornata: ${fin.net >= 0 ? '+' : ''}${money(fin.net)}`)),
        el('h2', { text: 'Canali di effetto' }),
        el('ul', { class: 'finance' }, ...channelRows),
        effects.warnings.length ? el('ul', { class: 'warnings', 'aria-label': 'Avvisi dello staff' }, ...effects.warnings.map((w) => el('li', { text: w }))) : null,
        el('h2', { text: 'Prestiti e sponsor' }),
        el('p', { class: 'muted small', text: 'Prestiti, proposte delle banche e dei club e sponsor si gestiscono nella schermata Finanza.' }),
        el('button', { onclick: () => financeScreen() }, 'Apri Finanza'),
        el('h2', { text: 'Idee dello staff' }),
        boost > 0 ? el('p', { class: 'muted small', text: `Bonus tecnico attivo: +${Math.round(boost * 100)}%.` }) : null,
        ideas.length ? el('ul', { class: 'ideas' }, ...ideas) : el('p', { class: 'muted', text: 'Nessuna idea in attesa.' })),
      el('div', {},
        el('h2', { text: `Staff (${(current.staff || []).length})` }),
        rows.length
          ? el('div', { class: 'table-wrap', tabindex: '0', 'aria-label': 'Tabella dello staff' },
            el('table', { class: 'table' },
              el('thead', {}, el('tr', {}, ...['Nome', 'Ruolo', 'Area', 'Stipendio', 'Contratto', ''].map((h) => el('th', { text: h })))),
              el('tbody', {}, ...rows)))
          : el('p', { class: 'muted', text: 'Nessun membro dello staff.' }),
        el('h2', { text: 'Assumi' }),
        el('form', { class: 'hire', onsubmit: (e) => {
          e.preventDefault();
          act(() => hireStaff(current, { roleId: roleSelect.value, name: nameInput.value, years: yearsSelect.value, season }, club), (r) => `Assunto: firma ${money(r.cost.signing)}.`);
        } },
        el('label', {}, 'Ruolo ', roleSelect),
        el('label', {}, 'Nome ', nameInput),
        el('label', {}, 'Contratto ', yearsSelect),
        costBox,
        el('button', { class: 'primary', type: 'submit', disabled: negative ? '' : null }, 'Assumi'))),
    ),
    el('div', { class: 'stack' }, el('button', { onclick: () => dashboard() }, 'Indietro')),
  ));
}
