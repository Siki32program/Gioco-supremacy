// Staff tecnico e gestionale: assunzioni, stipendi, contratti, crepe da troppi addetti, idee dello staff,
// bilancio e forza della squadra. Funzioni pure: nessun accesso al DOM né allo storage.
import { makeRng } from './rng.js';
import { slotValues } from './match.js';

export const ROUNDS_PER_SEASON = 38; // stipendi e incassi sono ripartiti sulle giornate
export const DEPARTMENTS = {
  tecnico: 'Area tecnica',
  medico: 'Area medica',
  gestionale: 'Area gestionale',
};

// Ruoli dello staff. pct = stipendio annuo in percentuale del budget annuo del club.
export const STAFF_ROLES = {
  allenatore: { label: 'Allenatore', dept: 'tecnico', pct: 1.5 },
  vice_allenatore: { label: 'Vice allenatore', dept: 'tecnico', pct: 0.8 },
  preparatore: { label: 'Preparatore atletico', dept: 'tecnico', pct: 1.0 },
  scout: { label: 'Scout', dept: 'tecnico', pct: 0.7 },
  match_analyst: { label: 'Match analyst', dept: 'tecnico', pct: 0.6 },
  medico: { label: 'Medico sociale', dept: 'medico', pct: 1.0 },
  fisioterapista: { label: 'Fisioterapista', dept: 'medico', pct: 0.6 },
  nutrizionista: { label: 'Nutrizionista', dept: 'medico', pct: 0.5 },
  psicologo: { label: 'Psicologo sportivo', dept: 'medico', pct: 0.5 },
  responsabile_finanziario: { label: 'Responsabile finanziario', dept: 'gestionale', pct: 1.0 },
  settore_giovanile: { label: 'Responsabile settore giovanile', dept: 'gestionale', pct: 0.7 },
  addetto_stampa: { label: 'Addetto stampa', dept: 'gestionale', pct: 0.5 },
  responsabile_logistica: { label: 'Responsabile logistica', dept: 'gestionale', pct: 0.5 },
};
export const STAFF_ROLE_IDS = Object.keys(STAFF_ROLES);

export const CONTRACT_YEARS = { min: 1, max: 3 };
export const SIGNING_FRACTION = 0.5; // quota del primo stipendio annuo pagata alla firma
export const FIRING_FRACTION = 0.5; // penale: quota di stipendio per ogni anno di contratto residuo
export const RENEW_YEARS = 2;

// Soglie delle idee dello staff (scelte: forza 58, budget sopra il 10%, almeno 2 vittorie nelle ultime 5).
export const IDEA_RULES = {
  minStrength: 58,
  minCashShare: 0.10,
  minWinsLast5: 2,
  chancePerRound: 0.25,
  maxPerSeason: 2,
  lifetimeRounds: 3,
};

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// Budget annuo del club: proporzionale alla reputazione (in migliaia di euro).
export function annualBudgetOf(reputation) {
  return Math.round(reputation * 100);
}

// Moltiplicatore di un reparto con n addetti.
// Fino a 3 addetti collaborano: +1% ciascuno. Oltre, ogni addetto in più fa perdere il 2% (crepe).
// Minimo 0,90.
export function departmentMultiplier(n) {
  if (n <= 0) return 1;
  const m = n <= 3 ? 1 + 0.01 * n : clamp(1.03 - 0.02 * (n - 3), 0.9, 1.03);
  return Math.round(m * 100) / 100;
}

export function countByDept(staff) {
  const counts = { tecnico: 0, medico: 0, gestionale: 0 };
  for (const s of staff || []) counts[STAFF_ROLES[s.roleId].dept] += 1;
  return counts;
}

// Effetti dello staff sulla squadra: moltiplicatori per reparto, incasso e avvisi.
export function staffEffects(staff) {
  const counts = countByDept(staff);
  const mult = {
    tecnico: departmentMultiplier(counts.tecnico),
    medico: departmentMultiplier(counts.medico),
    gestionale: departmentMultiplier(counts.gestionale),
  };
  const warnings = [];
  for (const [dept, n] of Object.entries(counts)) {
    if (n > 3) warnings.push(`${DEPARTMENTS[dept]}: ${n} addetti, crepe (efficacia ${Math.round((mult[dept] - 1) * 100)}%)`);
  }
  if (!(staff || []).some((s) => s.roleId === 'allenatore')) warnings.push('Nessun allenatore assunto');
  return { counts, mult, warnings };
}

// Forza della squadra: media delle valutazioni effettive dei titolari (fuori ruolo incluso). Numero visibile.
export function teamStrength(squad, tactics) {
  if (!tactics || !Array.isArray(tactics.starters)) return null;
  const starters = tactics.starters.map((id) => squad.find((p) => p.id === id)).filter(Boolean);
  if (starters.length !== 11) return null;
  const values = Object.values(slotValues(starters)).flat();
  if (values.length === 0) return null;
  return Math.round(values.reduce((a, b) => a + b, 0) / values.length);
}

// Stipendio annuo di un ruolo (migliaia di euro), arrotondato a 5.
export function salaryFor(roleId, reputation) {
  const role = STAFF_ROLES[roleId];
  if (!role) throw new Error(`Ruolo sconosciuto: ${roleId}`);
  return Math.max(5, Math.round((annualBudgetOf(reputation) * role.pct / 100) / 5) * 5);
}

// Costo annuo totale dello staff, in migliaia di euro.
export function annualWages(staff) {
  return (staff || []).reduce((sum, s) => sum + s.salary, 0);
}

// Identificativo univoco e deterministico dentro la carriera.
function newId(staff) {
  const ids = new Set((staff || []).map((s) => s.id));
  let n = (staff?.length || 0) + 1;
  while (ids.has(`s${n}`)) n += 1;
  return `s${n}`;
}

// Assunzione: restituisce { state, error }. Paga la quota di firma dal budget.
export function hireStaff(state, { roleId, name, years, season }, club) {
  if (!STAFF_ROLES[roleId]) return { error: 'ruolo non valido' };
  const y = Math.round(Number(years));
  if (!(y >= CONTRACT_YEARS.min && y <= CONTRACT_YEARS.max)) return { error: 'durata del contratto non valida' };
  const salary = salaryFor(roleId, club.reputation);
  const signing = Math.round(salary * SIGNING_FRACTION);
  const budget = budgetOf(state, club);
  if (budget.cash - signing < 0) return { error: `servono ${signing} mila € per la firma` };
  const member = {
    id: newId(state.staff),
    roleId,
    name: String(name || '').trim() || STAFF_ROLES[roleId].label,
    salary,
    years: y,
    expiresSeason: season + y - 1,
  };
  return {
    state: {
      ...state,
      staff: [...(state.staff || []), member],
      budget: { ...budget, cash: budget.cash - signing },
    },
  };
}

// Licenziamento: paga la penale sugli anni di contratto residui.
export function dismissStaff(state, id, club, season) {
  const staff = state.staff || [];
  const m = staff.find((s) => s.id === id);
  if (!m) return { error: 'membro dello staff non trovato' };
  const left = Math.max(0, m.expiresSeason - season + 1);
  const penalty = Math.round(m.salary * FIRING_FRACTION * left);
  const budget = budgetOf(state, club);
  return {
    state: {
      ...state,
      staff: staff.filter((s) => s.id !== id),
      budget: { ...budget, cash: budget.cash - penalty },
    },
    penalty,
  };
}

// Rinnovo: estende il contratto di RENEW_YEARS a partire dalla stagione corrente.
export function renewStaff(state, id, season) {
  const staff = state.staff || [];
  const m = staff.find((s) => s.id === id);
  if (!m) return { error: 'membro dello staff non trovato' };
  const base = Math.max(m.expiresSeason, season - 1);
  const updated = { ...m, years: RENEW_YEARS, expiresSeason: base + RENEW_YEARS };
  return { state: { ...state, staff: staff.map((s) => (s.id === id ? updated : s)) } };
}

// Bilancio: cassa e budget annuo. Predefinito per le carriere senza il campo.
export function budgetOf(state, club) {
  const annual = annualBudgetOf(club.reputation);
  const b = state.budget || {};
  return { annual: b.annual ?? annual, cash: b.cash ?? Math.round(annual * 0.5) };
}

// Incasso e stipendi di una giornata. Il responsabile finanziario aumenta l'incasso.
export function roundFinance(state, club) {
  const budget = budgetOf(state, club);
  const { mult } = staffEffects(state.staff);
  const income = Math.round((budget.annual / ROUNDS_PER_SEASON) * mult.gestionale);
  const wages = Math.round(annualWages(state.staff) / ROUNDS_PER_SEASON);
  return { income, wages, net: income - wages };
}

// Applica l'incasso e gli stipendi di una giornata alla cassa.
export function applyRoundFinance(state, club) {
  const f = roundFinance(state, club);
  const budget = budgetOf(state, club);
  return { ...state, budget: { ...budget, cash: budget.cash + f.net } };
}

// Idee dello staff.
const IDEA_KINDS = [
  {
    id: 'lavoro_mirato',
    title: 'Lavoro mirato sulla condizione',
    text: 'Il preparatore propone un ciclo di lavoro: per cinque giornate l\'area tecnica rende un po\' di più.',
    effect: { kind: 'boost_tecnico', amount: 0.02, rounds: 5 },
  },
  {
    id: 'bonus_sponsor',
    title: 'Accordo con uno sponsor locale',
    text: 'L\'addetto stampa ha trovato uno sponsor: un incasso una tantum pari al 2% del budget annuo.',
    effect: { kind: 'cash', share: 0.02 },
  },
  {
    id: 'talento_panchina',
    title: 'Un giovane dalla panchina',
    text: 'Il settore giovanile segnala una riserva da far crescere: +2 di valutazione.',
    effect: { kind: 'bench_up', amount: 2 },
  },
];

// Controlla le condizioni globali per proporre un'idea.
export function ideaEligible(state, club, strength, winsLast5) {
  const ideas = state.ideas || { pending: [], seasonCount: {}, boosts: [] };
  if ((ideas.pending || []).length > 0) return false;
  const seasonKey = String(state.season);
  if ((ideas.seasonCount?.[seasonKey] || 0) >= IDEA_RULES.maxPerSeason) return false;
  if (strength === null || strength < IDEA_RULES.minStrength) return false;
  const budget = budgetOf(state, club);
  if (budget.cash / budget.annual <= IDEA_RULES.minCashShare) return false;
  if (winsLast5 < IDEA_RULES.minWinsLast5) return false;
  return true;
}

// Eventuale nuova idea, con probabilità per giornata. Seme dalla carriera e dalla giornata: stessa carriera, stesse idee.
export function maybeProposeIdea(state, club, strength, winsLast5) {
  if (!ideaEligible(state, club, strength, winsLast5)) return state;
  const rng = makeRng(((state.seed ^ (state.matchday * 2654435761)) >>> 0) || 1);
  if (rng() >= IDEA_RULES.chancePerRound) return state;
  const kind = IDEA_KINDS[Math.floor(rng() * IDEA_KINDS.length)];
  const ideas = state.ideas || { pending: [], seasonCount: {}, boosts: [] };
  const seasonKey = String(state.season);
  return {
    ...state,
    ideas: {
      ...ideas,
      pending: [...(ideas.pending || []), { id: `${kind.id}-${state.matchday}`, kindId: kind.id, title: kind.title, text: kind.text, effect: kind.effect, expiresMatchday: state.matchday + IDEA_RULES.lifetimeRounds }],
      seasonCount: { ...(ideas.seasonCount || {}), [seasonKey]: (ideas.seasonCount?.[seasonKey] || 0) + 1 },
    },
  };
}

// Accetta o rifiuta un'idea. Accettandola applica l'effetto.
export function answerIdea(state, id, accept, club, squad) {
  const ideas = state.ideas || { pending: [], seasonCount: {}, boosts: [] };
  const idea = (ideas.pending || []).find((i) => i.id === id);
  if (!idea) return { error: 'idea non trovata' };
  const rest = { ...ideas, pending: ideas.pending.filter((i) => i.id !== id) };
  if (!accept) return { state: { ...state, ideas: rest } };
  const e = idea.effect;
  let next = { ...state, ideas: rest };
  if (e.kind === 'boost_tecnico') {
    next.ideas = { ...rest, boosts: [...(rest.boosts || []), { dept: 'tecnico', amount: e.amount, untilMatchday: state.matchday + e.rounds }] };
  } else if (e.kind === 'cash') {
    const budget = budgetOf(state, club);
    next.budget = { ...budget, cash: budget.cash + Math.round(budget.annual * e.share) };
  } else if (e.kind === 'bench_up') {
    const bench = (squad || []).filter((p) => !(state.tactics?.starters || []).includes(p.id));
    if (bench.length) {
      const target = [...bench].sort((a, b) => b.overall - a.overall)[0];
      next.squad = (state.squad || []).map((p) => (p.id === target.id ? { ...p, overall: Math.min(99, p.overall + e.amount) } : p));
    }
  }
  return { state: next };
}

// Bonus attivi per il reparto tecnico alla giornata indicata.
export function activeTechBoost(state) {
  const boosts = state.ideas?.boosts || [];
  return boosts.filter((b) => b.dept === 'tecnico' && state.matchday <= b.untilMatchday).reduce((s, b) => s + b.amount, 0);
}

// Rimuove le idee scadute.
export function expireIdeas(state) {
  const ideas = state.ideas;
  if (!ideas) return state;
  return {
    ...state,
    ideas: {
      ...ideas,
      pending: (ideas.pending || []).filter((i) => i.expiresMatchday >= state.matchday),
      boosts: (ideas.boosts || []).filter((b) => state.matchday <= b.untilMatchday),
    },
  };
}

// Controllo dello staff e del bilancio per la validazione del salvataggio.
export function staffProblem(state) {
  if (state.staff !== undefined && !Array.isArray(state.staff)) return 'staff non valido';
  for (const s of state.staff || []) {
    if (!s || typeof s !== 'object') return 'membro dello staff non valido';
    if (!STAFF_ROLES[s.roleId]) return `ruolo dello staff sconosciuto: ${s.roleId}`;
    if (typeof s.name !== 'string' || s.name.length < 1 || s.name.length > 60) return 'nome dello staff non valido';
    if (!Number.isInteger(s.salary) || s.salary < 0) return 'stipendio dello staff non valido';
    if (!Number.isInteger(s.expiresSeason)) return 'contratto dello staff non valido';
  }
  if (state.budget !== undefined) {
    const b = state.budget;
    if (!b || !Number.isFinite(b.cash) || !Number.isFinite(b.annual) || b.annual <= 0) return 'bilancio non valido';
  }
  return null;
}
