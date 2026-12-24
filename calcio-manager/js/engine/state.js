// Stato della carriera. Funzioni pure: nessun accesso al DOM né allo storage.
import { findClub, findLeague } from '../data/clubs.js';
import { makeRng } from './rng.js';
import { generateSquad } from './squads.js';
import { tacticsProblem } from './tactics.js';
import { staffProblem, annualBudgetOf, IDEA_KINDS, budgetOf } from './staff.js';
import { loansProblem, BANKS, EXTENSION, BOARD, roundRate } from './loans.js';
import { initialSponsors, sponsorsProblem } from './sponsors.js';

// Versione 4: staff, bilancio, prestiti, idee. La versione 3 viene migrata (vedi migrateCareer).
export const SAVE_VERSION = 6;
export const MAX_SAVE_CHARS = 5_000_000;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function createCareer({ clubId, managerName, seed = Date.now() >>> 0 }) {
  const club = findClub(clubId);
  if (!club) throw new Error(`Club sconosciuto: ${clubId}`);
  const name = String(managerName || '').trim();
  if (name.length < 2) throw new Error('Il nome dell\'allenatore deve avere almeno 2 caratteri');
  if (name.length > 40) throw new Error('Il nome dell\'allenatore può avere al massimo 40 caratteri');
  const rng = makeRng(seed >>> 0);
  const annual = annualBudgetOf(club.reputation);
  const base = {
    version: SAVE_VERSION,
    seed: seed >>> 0,
    manager: { name },
    clubId: club.id,
    season: 1,
    matchday: 0,
    results: {},
    history: [],
    squad: generateSquad({ reputation: club.reputation, rng }),
    staff: [],
    budget: { annual, cash: Math.round(annual * 0.5) },
    debt: 0,
    loans: [],
    lent: [],
    lentDone: [],
    loanBoard: { myRequest: null, clubRequests: [] },
    ideas: { pending: [], seasonCount: {}, boosts: [], talentDone: [] },
    createdAt: new Date().toISOString(),
  };
  return { ...base, sponsors: initialSponsors(base, club) };
}

// Porta una carriera salvata alla versione corrente, passo per passo.
// v3 → v4: bilancio, staff e idee con valori predefiniti.
// v4 → v5: il debito diventa un prestito a tasso 6% presso una banca (Monte Ferrante).
// v5 → v6: prestiti con prestatore e scadenza, lista dei prestiti, sponsor.
export function migrateCareer(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw;
  let state = raw;
  const club = findClub(raw.clubId);
  if (state.version === 3) {
    if (!club) return raw;
    const annual = annualBudgetOf(club.reputation);
    state = {
      ...raw,
      version: 4,
      staff: [],
      budget: { annual, cash: Math.round(annual * 0.5) },
      debt: 0,
      ideas: { pending: [], seasonCount: {}, boosts: [], talentDone: [] },
    };
  }
  if (state.version === 4) {
    const debt = Number.isInteger(state.debt) ? state.debt : 0;
    state = {
      ...state,
      version: 5,
      loans: debt > 0 ? [{ id: 'prestito-migrato', bankId: 'ferrante', principal: debt, rate: 0.06, takenMatchday: state.matchday ?? 0 }] : [],
      lent: [],
      lentDone: [],
      loanOffers: [],
    };
  }
  if (state.version === 5) {
    if (!club) return raw;
    const bankName = (id) => BANKS.find((b) => b.id === id)?.name ?? 'Banca';
    const loans = (state.loans || []).map((l) => ({
      id: l.id,
      lenderKind: 'banca',
      lenderId: l.bankId,
      lenderName: bankName(l.bankId),
      principal: l.principal,
      rate: l.rate,
      takenMatchday: l.takenMatchday ?? 0,
      dueMatchday: (state.matchday ?? 0) + EXTENSION.rounds,
      extended: false,
    }));
    const clubRequests = (state.loanOffers || []).map((o) => ({
      id: o.id,
      borrowerName: o.borrowerName,
      amount: o.amount,
      rate: o.rate,
      maxRate: roundRate(o.rate + BOARD.cushion),
      rounds: o.rounds,
      defaultChance: o.defaultChance,
      expiresMatchday: o.expiresMatchday,
    }));
    const { loanOffers, ...rest } = state;
    state = { ...rest, version: 6, loans, loanBoard: { myRequest: null, clubRequests }, sponsors: initialSponsors({ ...rest, seed: rest.seed }, club) };
  }
  return state;
}

const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const isText = (v, max) => typeof v === 'string' && v.length >= 1 && v.length <= max;
const ROLES = new Set(['PO', 'DF', 'CC', 'AT']);
const MIN_ROLE = { PO: 1, DF: 4, CC: 4, AT: 2 };

// Scansione ricorsiva: chiavi che aprono la strada alla contaminazione del prototipo, numeri non finiti, profondità eccessiva.
function structureProblem(value, depth = 0) {
  if (depth > 12) return 'struttura troppo profonda';
  if (typeof value === 'number') return Number.isFinite(value) ? null : 'numero non valido (infinito o NaN)';
  if (value === null || typeof value !== 'object') return null;
  if (Array.isArray(value)) {
    for (const v of value) {
      const p = structureProblem(v, depth + 1);
      if (p) return p;
    }
    return null;
  }
  for (const key of Object.keys(value)) {
    if (FORBIDDEN_KEYS.has(key)) return 'chiave non consentita nel salvataggio';
    const p = structureProblem(value[key], depth + 1);
    if (p) return p;
  }
  return null;
}

// Motivo per cui uno stato non è valido (in italiano), oppure null se è valido.
// Campi ammessi al primo livello del salvataggio: tutto il resto è rifiutato, non ignorato.
const CAREER_KEYS = new Set(['budget', 'clubId', 'createdAt', 'debt', 'history', 'ideas', 'lent', 'lentDone', 'loanBoard', 'loans', 'manager', 'matchday', 'results', 'season', 'seed', 'sponsors', 'squad', 'staff', 'tactics', 'version', 'savedAt']);

// Campi ammessi dentro gli oggetti annidati: tutto il resto è rifiutato con il nome del campo.
const ALLOWED = {
  player: ['id', 'name', 'role', 'age', 'number', 'overall', 'potential', 'value', 'wage'],
  budget: ['annual', 'cash', 'debt'],
  staff: ['id', 'roleId', 'name', 'salary', 'years', 'expiresSeason'],
  sponsorOffer: ['id', 'kind', 'sponsorName', 'expiresMatchday', 'amount', 'duration', 'total', 'perRound', 'perWin', 'objective'],
  sponsorActive: ['id', 'kind', 'sponsorName', 'startMatchday', 'roundsLeft', 'perRound', 'perWin', 'objective', 'amount', 'total'],
  sponsorHistory: ['name', 'kind', 'amount', 'matchday', 'note'],
  sponsors: ['offers', 'active', 'settled', 'history', 'lastAdvanceMatchday'],
  loan: ['id', 'lenderKind', 'lenderId', 'lenderName', 'principal', 'rate', 'takenMatchday', 'dueMatchday', 'extended', 'extensions'],
  lent: ['id', 'borrowerName', 'principal', 'rate', 'startMatchday', 'dueMatchday', 'defaultChance'],
  lentDone: ['borrowerName', 'principal', 'recovered', 'status', 'matchday'],
  loanBoard: ['myRequest', 'clubRequests'],
  loanRequest: ['id', 'amount', 'rounds', 'matchday', 'expiresMatchday', 'proposals', 'capLeft'],
  loanProposal: ['id', 'lenderKind', 'lenderId', 'lenderName', 'rate', 'ok', 'reason'],
  clubRequest: ['id', 'borrowerName', 'amount', 'rate', 'maxRate', 'rounds', 'defaultChance', 'expiresMatchday'],
  ideas: ['pending', 'seasonCount', 'boosts', 'lastKind', 'talentDone'],
  idea: ['id', 'kindId', 'expiresMatchday'],
  boost: ['dept', 'amount', 'untilMatchday'],
  tactics: ['starters', 'bench', 'style'],
};

// Primo campo non ammesso in un oggetto, oppure null. Un solo controllo per ogni tipo di oggetto.
function extraField(obj, kind) {
  if (!obj || typeof obj !== 'object') return null;
  const allowed = new Set(ALLOWED[kind]);
  const bad = Object.keys(obj).find((k) => !allowed.has(k));
  return bad ? `campo non riconosciuto (${kind}): ${bad}` : null;
}

function nestedFieldProblem(state) {
  for (const p of state.squad || []) { const e = extraField(p, 'player'); if (e) return e; }
  if (state.budget !== undefined) { const e = extraField(state.budget, 'budget'); if (e) return e; }
  for (const m of state.staff || []) { const e = extraField(m, 'staff'); if (e) return e; }
  if (state.sponsors && typeof state.sponsors === 'object') {
    const e = extraField(state.sponsors, 'sponsors'); if (e) return e;
    for (const o of state.sponsors.offers || []) { const x = extraField(o, 'sponsorOffer'); if (x) return x; }
    for (const c of state.sponsors.active || []) { const x = extraField(c, 'sponsorActive'); if (x) return x; }
    for (const h of state.sponsors.history || []) { const x = extraField(h, 'sponsorHistory'); if (x) return x; }
  }
  for (const l of state.loans || []) { const e = extraField(l, 'loan'); if (e) return e; }
  for (const l of state.lent || []) { const e = extraField(l, 'lent'); if (e) return e; }
  for (const l of state.lentDone || []) { const e = extraField(l, 'lentDone'); if (e) return e; }
  if (state.loanBoard && typeof state.loanBoard === 'object') {
    const e = extraField(state.loanBoard, 'loanBoard'); if (e) return e;
    const req = state.loanBoard.myRequest;
    if (req) {
      const r = extraField(req, 'loanRequest'); if (r) return r;
      for (const p of req.proposals || []) { const x = extraField(p, 'loanProposal'); if (x) return x; }
    }
    for (const c of state.loanBoard.clubRequests || []) { const x = extraField(c, 'clubRequest'); if (x) return x; }
  }
  if (state.ideas && typeof state.ideas === 'object') {
    const e = extraField(state.ideas, 'ideas'); if (e) return e;
    for (const i of state.ideas.pending || []) { const x = extraField(i, 'idea'); if (x) return x; }
    for (const b of state.ideas.boosts || []) { const x = extraField(b, 'boost'); if (x) return x; }
  }
  if (state.tactics && typeof state.tactics === 'object') { const e = extraField(state.tactics, 'tactics'); if (e) return e; }
  return null;
}

export function careerProblem(state) {
  if (!state || typeof state !== 'object' || Array.isArray(state)) return 'il contenuto non è una carriera';
  const structural = structureProblem(state);
  if (structural) return structural;
  const unknown = Object.keys(state).find((k) => !CAREER_KEYS.has(k));
  if (unknown) return `campo non riconosciuto nel salvataggio: ${unknown}`;
  if (state.version !== SAVE_VERSION) return `versione ${state.version} non supportata (serve ${SAVE_VERSION})`;
  const nested = nestedFieldProblem(state);
  if (nested) return nested;
  if (!isInt(state.seed, 0, 0xffffffff)) return 'seme della carriera mancante o non valido';
  const club = findClub(state.clubId);
  if (!club) return 'club sconosciuto';
  if (!state.manager || typeof state.manager.name !== 'string' || state.manager.name.length < 2 || state.manager.name.length > 40) {
    return 'nome dell\'allenatore non valido';
  }
  if (!isInt(state.season, 1, 50)) return 'stagione non valida';
  if (!Array.isArray(state.squad) || state.squad.length < 15 || state.squad.length > 40) return 'rosa non valida';
  const counts = { PO: 0, DF: 0, CC: 0, AT: 0 };
  const squadIds = new Set();
  for (const p of state.squad) {
    if (!p || typeof p !== 'object') return 'giocatore non valido nella rosa';
    if (typeof p.id !== 'string' || squadIds.has(p.id) || p.id.length > 20) return 'identificativo di giocatore non valido o duplicato';
    squadIds.add(p.id);
    if (!isText(p.name, 60)) return 'nome di un giocatore non valido';
    if (!ROLES.has(p.role)) return `ruolo non valido per ${p.name}`;
    if (!isInt(p.overall, 1, 99)) return `valutazione non valida per ${p.name}`;
    if (p.potential !== undefined && (!isInt(p.potential, p.overall, 99))) return `potenziale non valido per ${p.name}`;
    if (!isInt(p.age, 15, 45)) return `età non valida per ${p.name}`;
    counts[p.role] += 1;
  }
  for (const role of Object.keys(MIN_ROLE)) {
    if (counts[role] < MIN_ROLE[role]) return 'rosa senza giocatori sufficienti per ruolo';
  }
  if (!state.results || typeof state.results !== 'object' || Array.isArray(state.results)) return 'risultati non validi';
  const league = findLeague(club.leagueId);
  const roundCount = league.matches.reduce((max, m) => Math.max(max, m[0] + 1), 0);
  if (!isInt(state.matchday, 0, roundCount)) return 'giornata non valida per il campionato';
  for (const [lid, res] of Object.entries(state.results)) {
    if (lid !== club.leagueId) return 'risultati di un campionato diverso dal tuo';
    if (!res || typeof res !== 'object' || Array.isArray(res)) return 'risultati non validi';
    for (const [idx, pair] of Object.entries(res)) {
      if (!/^\d+$/.test(idx) || Number(idx) >= league.matches.length) return 'partita inesistente nei risultati';
      if (!Array.isArray(pair) || pair.length !== 2 || !isInt(pair[0], 0, 30) || !isInt(pair[1], 0, 30)) return 'punteggio non valido';
    }
  }
  if (!Array.isArray(state.history) || state.history.length > 500) return 'cronologia non valida';
  for (const h of state.history) {
    if (!h || typeof h !== 'object') return 'cronologia non valida';
    if (!isInt(h.hg, 0, 30) || !isInt(h.ag, 0, 30) || !isText(h.home, 60) || !isText(h.away, 60)) return 'cronologia non valida';
    if (h.scorers !== undefined && (!Array.isArray(h.scorers) || h.scorers.length > 60 || h.scorers.some((x) => typeof x !== 'string' || x.length > 80))) {
      return 'marcatori nella cronologia non validi';
    }
  }
  if (typeof state.createdAt !== 'string') return 'data di creazione mancante';
  if (state.tactics !== undefined && state.tactics !== null) {
    const problem = tacticsProblem(state.squad, state.tactics);
    if (problem) return `formazione non valida: ${problem}`;
  }
  const staffIssue = staffProblem(state, club);
  if (staffIssue) return staffIssue;
  const loanIssue = loansProblem(state, club);
  if (loanIssue) return loanIssue;
  const sponsorIssue = sponsorsProblem(state, club);
  if (sponsorIssue) return sponsorIssue;
  return null;
}

export function validateCareer(state) {
  return careerProblem(state) === null;
}

// Usata per la cronologia e i metadati degli slot.
export function careerSummary(state) {
  const club = findClub(state.clubId);
  const last = state.history?.length ? state.history[state.history.length - 1] : null;
  return {
    manager: state.manager.name,
    club: club.name,
    season: state.season,
    matchday: state.matchday,
    lastMatch: last ? `${last.home} ${last.hg}-${last.ag} ${last.away}` : null,
    savedAt: state.savedAt || null,
  };
}

export { budgetOf, IDEA_KINDS };
