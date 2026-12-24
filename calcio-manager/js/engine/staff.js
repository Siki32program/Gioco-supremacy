// Staff, bilancio, prestiti, idee dello staff e forza della squadra.
// Funzioni pure: nessun accesso al DOM né allo storage.
// Versione 5.1: effetti distinti per ruolo, duplicati limitati, prestiti bancari, rinnovi a pagamento,
// idee rare con anti-ripetizione e talento limitato.
import { makeRng, hashSeed } from './rng.js';
import { slotValues } from './match.js';
import { defaultTactics } from './tactics.js';

export const ROUNDS_PER_SEASON = 38; // stipendi, incassi e interessi sono ripartiti sulle giornate
export const DEPARTMENTS = {
  tecnico: 'Area tecnica',
  medico: 'Area medica',
  gestionale: 'Area gestionale',
};
// Canali di effetto: attacco, centrocampo e difesa agiscono sulla partita, l'incasso sul bilancio.
export const CHANNELS = ['attack', 'midfield', 'defense', 'income'];
export const CHANNEL_LABEL = { attack: 'Attacco', midfield: 'Centrocampo', defense: 'Difesa', income: 'Incasso' };

// Ruoli dello staff. pct = stipendio annuo in percentuale del budget annuo.
// channels = peso dell'addetto su ciascun canale (il secondo addetto dello stesso ruolo vale la metà).
export const STAFF_ROLES = {
  allenatore: { label: 'Allenatore', dept: 'tecnico', pct: 1.5, channels: { attack: 1, defense: 1 } },
  vice_allenatore: { label: 'Vice allenatore', dept: 'tecnico', pct: 0.8, channels: { attack: 0.5, defense: 0.5 } },
  preparatore: { label: 'Preparatore atletico', dept: 'tecnico', pct: 1.0, channels: { midfield: 1 } },
  scout: { label: 'Scout', dept: 'tecnico', pct: 0.7, channels: { attack: 0.5 } },
  match_analyst: { label: 'Analista di partita', dept: 'tecnico', pct: 0.6, channels: { defense: 0.5 } },
  medico: { label: 'Medico sociale', dept: 'medico', pct: 1.0, channels: { defense: 1 } },
  fisioterapista: { label: 'Fisioterapista', dept: 'medico', pct: 0.6, channels: { defense: 0.5 } },
  nutrizionista: { label: 'Nutrizionista', dept: 'medico', pct: 0.5, channels: { midfield: 0.5 } },
  psicologo: { label: 'Psicologo sportivo', dept: 'medico', pct: 0.5, channels: { midfield: 0.5 } },
  responsabile_finanziario: { label: 'Responsabile finanziario', dept: 'gestionale', pct: 1.0, channels: { income: 1 } },
  settore_giovanile: { label: 'Responsabile settore giovanile', dept: 'gestionale', pct: 0.7, channels: { income: 0.5 } },
  addetto_stampa: { label: 'Addetto stampa', dept: 'gestionale', pct: 0.5, channels: { income: 0.5 } },
  responsabile_logistica: { label: 'Responsabile logistica', dept: 'gestionale', pct: 0.5, channels: { income: 0.5 } },
};
export const STAFF_ROLE_IDS = Object.keys(STAFF_ROLES);
export const MAX_PER_ROLE = 2;
export const SECOND_COPY_FACTOR = 0.5; // peso e costo relativo del secondo addetto dello stesso ruolo: peso 0,5, costo doppio

export const CONTRACT_YEARS = { min: 1, max: 3 };
export const SIGNING_FRACTION = 0.5; // quota del primo stipendio annuo pagata alla firma
export const FIRING_FRACTION = 0.5; // penale: quota di stipendio per ogni anno di contratto residuo
export const RENEW_YEARS = 2;
export const RENEW_FEE_FRACTION = 0.5; // rinnovo: quota dello stipendio annuo pagata una volta
export const MAX_CONTRACT_AHEAD = 2; // un contratto non può superare la stagione corrente + 2

// Bilancio operativo del club (senza staff): incassi e costi di gestione si compensano, così lo staff pesa davvero.
export const OPERATING = { incomeShare: 0.85, costShare: 0.85 };

// Idee dello staff: rare e geniali (probabilità 7% per giornata quando le condizioni sono vere).
export const IDEA_RULES = {
  minStrength: 62,
  minStrengthSmall: 60,
  minCashShare: 0.10,
  minWinsLast5: 3,
  chancePerRound: 0.09,
  // Le squadre piccole ricevono più idee: la probabilità cresce con la distanza dalla reputazione massima.
  smallClubBoost: 1.5,
  maxPerSeason: 2,
  lifetimeRounds: 3,
  boostCap: 0.03,
};

const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const round2 = (v) => Math.round(v * 100) / 100;
const round4 = (v) => Math.round(v * 10000) / 10000;

export function roleOf(id) {
  return has(STAFF_ROLES, id) ? STAFF_ROLES[id] : null;
}

// Budget annuo del club: proporzionale alla reputazione (migliaia di euro).
export function annualBudgetOf(reputation) {
  return Math.round(reputation * 100);
}

// Moltiplicatore di un canale con somma di pesi S.
// Fino a 3 unità collaborano: +1% ciascuna. Oltre la soglia l'effetto resta al massimo (+3%): nessuna penalità,
// ma il costo cresce. Non arrotondato: il secondo addetto (peso 0,5) deve restare visibile.
export const CHANNEL_CAP = 3;
export function channelMultiplier(S) {
  if (S <= 0) return 1;
  return 1 + 0.01 * Math.min(S, CHANNEL_CAP);
}

// Anteprima prima di assumere: per ogni canale, moltiplicatore prima e dopo, con il prossimo addetto.
export function hirePreview(staff, roleId, reputation) {
  const role = roleOf(roleId);
  if (!role) return null;
  const before = staffEffects(staff);
  const after = staffEffects([...(staff || []), { id: 'anteprima', roleId, name: role.label }]);
  const rows = CHANNELS.filter((ch) => role.channels[ch] !== undefined).map((ch) => ({
    channel: ch,
    label: CHANNEL_LABEL[ch],
    before: before.mult[ch],
    after: after.mult[ch],
    gain: round4(after.mult[ch] - before.mult[ch]),
  }));
  const noGain = rows.length > 0 && rows.every((r) => r.gain <= 0);
  return { rows, noGain, warning: noGain ? `${role.label}: su questi canali l'effetto è già al massimo. Costa ${salaryFor(roleId, reputation, (staff || []).filter((s) => s.roleId === roleId).length + 1)} mila € l'anno senza aumentare l'efficacia.` : null };
}

// Moltiplicatore per numero di addetti (uso semplice e test): equivale a un canale con peso 1 per addetto.
export function departmentMultiplier(n) {
  return channelMultiplier(n);
}

// Peso di ciascun addetto, con il fattore del secondo addetto dello stesso ruolo.
function memberWeights(staff) {
  const seen = new Map();
  return (staff || []).map((s) => {
    const count = seen.get(s.roleId) || 0;
    seen.set(s.roleId, count + 1);
    const factor = count === 0 ? 1 : SECOND_COPY_FACTOR;
    return { member: s, factor };
  });
}

export function countByDept(staff) {
  const counts = { tecnico: 0, medico: 0, gestionale: 0 };
  for (const s of staff || []) {
    const role = roleOf(s.roleId);
    if (role) counts[role.dept] += 1;
  }
  return counts;
}

// Somme dei pesi per canale e relativi moltiplicatori, con avvisi.
export function staffEffects(staff) {
  const sums = { attack: 0, midfield: 0, defense: 0, income: 0 };
  for (const { member, factor } of memberWeights(staff)) {
    const role = roleOf(member.roleId);
    if (!role) continue;
    for (const [ch, w] of Object.entries(role.channels)) sums[ch] += w * factor;
  }
  const mult = {};
  for (const ch of CHANNELS) mult[ch] = channelMultiplier(sums[ch]);
  const counts = countByDept(staff);
  const warnings = [];
  for (const ch of CHANNELS) {
    if (sums[ch] > CHANNEL_CAP) warnings.push(`${CHANNEL_LABEL[ch]}: oltre ${CHANNEL_CAP} unità l'efficacia è al massimo (+${Math.round((mult[ch] - 1) * 100)}%): gli addetti in più costano senza aumentarla`);
  }
  if (!(staff || []).some((s) => s.roleId === 'allenatore')) warnings.push('Nessun allenatore assunto');
  return { counts, sums, mult, warnings };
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

// Stipendio annuo di un ruolo (migliaia di euro), arrotondato a 5. Il secondo addetto costa il doppio.
export function salaryFor(roleId, reputation, copy = 1) {
  const role = roleOf(roleId);
  if (!role) throw new Error(`Ruolo sconosciuto: ${roleId}`);
  const base = Math.max(5, Math.round((annualBudgetOf(reputation) * role.pct / 100) / 5) * 5);
  return copy > 1 ? base * 2 : base;
}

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

// Bilancio: cassa, budget annuo e debito. Predefinito per le carriere senza il campo.
export function budgetOf(state, club) {
  const annual = annualBudgetOf(club.reputation);
  const b = state.budget || {};
  return { annual: b.annual ?? annual, cash: b.cash ?? Math.round(annual * 0.5), debt: state.debt ?? 0 };
}

// Assunzione. Regole: cassa non negativa, massimo due per ruolo, durata 1-3 anni.
export function hireStaff(state, { roleId, name, years, season }, club) {
  const role = roleOf(roleId);
  if (!role) return { error: 'ruolo non valido' };
  const y = Math.round(Number(years));
  if (!(y >= CONTRACT_YEARS.min && y <= CONTRACT_YEARS.max)) return { error: 'durata del contratto non valida' };
  const budget = budgetOf(state, club);
  if (budget.cash < 0) return { error: 'cassa negativa: chiedi un prestito o attendi prima di assumere' };
  const copies = (state.staff || []).filter((s) => s.roleId === roleId).length;
  if (copies >= MAX_PER_ROLE) return { error: `${role.label}: al massimo ${MAX_PER_ROLE} addetti per ruolo` };
  const salary = salaryFor(roleId, club.reputation, copies + 1);
  const signing = Math.round(salary * SIGNING_FRACTION);
  if (budget.cash - signing < 0) return { error: `servono ${signing} mila € per la firma` };
  const member = {
    id: newId(state.staff),
    roleId,
    name: String(name || '').trim() || role.label,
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
    cost: { salary, signing },
  };
}

// Licenziamento: paga la penale sugli anni di contratto residui. È sempre possibile.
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

// Rinnovo: estende il contratto di RENEW_YEARS, con tetto a due anni oltre la stagione corrente, e paga una quota.
export function renewStaff(state, id, season, club) {
  const staff = state.staff || [];
  const m = staff.find((s) => s.id === id);
  if (!m) return { error: 'membro dello staff non trovato' };
  const budget = budgetOf(state, club);
  if (budget.cash < 0) return { error: 'cassa negativa: rinnovo non possibile' };
  const cap = season + MAX_CONTRACT_AHEAD;
  const target = Math.min(Math.max(m.expiresSeason, season - 1) + RENEW_YEARS, cap);
  if (target <= m.expiresSeason) return { error: 'contratto già al massimo della durata' };
  const fee = Math.round(m.salary * RENEW_FEE_FRACTION);
  if (budget.cash - fee < 0) return { error: `servono ${fee} mila € per il rinnovo` };
  const updated = { ...m, years: target - season + 1, expiresSeason: target };
  return {
    state: {
      ...state,
      staff: staff.map((s) => (s.id === id ? updated : s)),
      budget: { ...budget, cash: budget.cash - fee },
    },
    fee,
  };
}

// Interesse della giornata su un capitale a tasso annuo.
export const roundInterest = (principal, rate) => Math.round((principal * rate) / ROUNDS_PER_SEASON);

// Incasso, costi di gestione, stipendi e interessi di una giornata.
export function roundFinance(state, club) {
  const budget = budgetOf(state, club);
  const { mult } = staffEffects(state.staff);
  const perRound = budget.annual / ROUNDS_PER_SEASON;
  const income = Math.round(perRound * OPERATING.incomeShare * mult.income);
  const operating = Math.round(perRound * OPERATING.costShare);
  const wages = Math.round(annualWages(state.staff) / ROUNDS_PER_SEASON);
  const interest = (state.loans || []).reduce((sum, l) => sum + roundInterest(l.principal, l.rate), 0);
  const lentIncome = (state.lent || []).reduce((sum, l) => sum + roundInterest(l.principal, l.rate), 0);
  return { income, operating, wages, interest, lentIncome, net: income + lentIncome - operating - wages - interest };
}

// Applica incasso, stipendi e interessi di una giornata alla cassa.
export function applyRoundFinance(state, club) {
  const f = roundFinance(state, club);
  const budget = budgetOf(state, club);
  return { ...state, budget: { ...budget, cash: budget.cash + f.net } };
}

// Idee dello staff. Il tipo determina l'effetto: lo stato salva solo l'identificativo, mai l'effetto.
export const IDEA_KINDS = {
  lavoro_mirato: {
    title: 'Lavoro mirato sulla condizione',
    text: 'Il preparatore propone un ciclo di lavoro: per le prossime cinque giornate i reparti rendono un po\' di più.',
    effect: { kind: 'boost', amount: 0.02, rounds: 5 },
  },
  bonus_sponsor: {
    title: 'Visibilità da uno sponsor locale',
    text: 'L\'addetto stampa ottiene un servizio sui giornali locali: per tre giornate i reparti rendono un po\' di più. Nessun incasso.',
    effect: { kind: 'boost', amount: 0.01, rounds: 3 },
  },
  talento_panchina: {
    title: 'Un giovane dalla panchina',
    text: 'Il settore giovanile segnala la riserva più promettente: +1 di valutazione, senza superare il suo potenziale. Ogni riserva riceve il bonus una sola volta; mai un titolare.',
    effect: { kind: 'talent', amount: 1 },
  },
};
export const IDEA_KIND_IDS = Object.keys(IDEA_KINDS);

// Bersaglio del talento: la riserva migliore che non ha ancora ricevuto l'idea e può crescere.
export function talentTarget(state) {
  const done = new Set(state.ideas?.talentDone || []);
  const saved = state.tactics?.starters;
  const starters = new Set(saved && saved.length === 11 ? saved : defaultTactics(state.squad || []).starters);
  const candidates = (state.squad || []).filter((p) => !starters.has(p.id) && !done.has(p.id) && p.overall < (p.potential ?? p.overall));
  if (!candidates.length) return null;
  return [...candidates].sort((a, b) => b.overall - a.overall || a.id.localeCompare(b.id))[0];
}

// Soglia di forza relativa alla fascia del club: 60 per le squadre piccole (reputazione sotto 55), 62 per le altre.
export const ideaMinStrength = (club) => (club.reputation < 55 ? IDEA_RULES.minStrengthSmall : IDEA_RULES.minStrength);

// Condizioni globali per proporre un'idea.
export function ideaEligible(state, club, strength, winsLast5) {
  const ideas = state.ideas || { pending: [], seasonCount: {}, boosts: [] };
  if ((ideas.pending || []).length > 0) return false;
  if ((ideas.seasonCount?.[String(state.season)] || 0) >= IDEA_RULES.maxPerSeason) return false;
  if (strength === null || strength < ideaMinStrength(club)) return false;
  const budget = budgetOf(state, club);
  if (budget.cash / budget.annual <= IDEA_RULES.minCashShare) return false;
  if (winsLast5 < IDEA_RULES.minWinsLast5) return false;
  return true;
}

// Probabilità per giornata: più alta per le squadre con reputazione bassa (sotto 55); le grandi restano invariate.
export function ideaChance(club) {
  const small = Math.min(1, Math.max(0, (55 - club.reputation) / 17)); // pieno sotto 38, nullo da 55 in su
  return Math.min(0.2, IDEA_RULES.chancePerRound * (1 + IDEA_RULES.smallClubBoost * small));
}

// Eventuale nuova idea. Il seme dipende da carriera, stagione e giornata; niente ripetizioni dello stesso tipo.
export function maybeProposeIdea(state, club, strength, winsLast5) {
  if (!ideaEligible(state, club, strength, winsLast5)) return state;
  const rng = makeRng(hashSeed(state.seed, 'idea', state.season, state.matchday));
  if (rng() >= ideaChance(club)) return state;
  const ideas = state.ideas || { pending: [], seasonCount: {}, boosts: [] };
  const allowed = IDEA_KIND_IDS.filter((k) => k !== ideas.lastKind && (k !== 'talento_panchina' || talentTarget(state)));
  if (!allowed.length) return state;
  const kindId = allowed[Math.floor(rng() * allowed.length)];
  const seasonKey = String(state.season);
  return {
    ...state,
    ideas: {
      ...ideas,
      lastKind: kindId,
      pending: [...(ideas.pending || []), {
        id: `${kindId}-${state.season}-${state.matchday}`,
        kindId,
        expiresMatchday: state.matchday + IDEA_RULES.lifetimeRounds,
      }],
      seasonCount: { ...(ideas.seasonCount || {}), [seasonKey]: (ideas.seasonCount?.[seasonKey] || 0) + 1 },
    },
  };
}

// Accetta o rifiuta un'idea. Accettandola applica l'effetto canonico del suo tipo.
export function answerIdea(state, id, accept, club, squad) {
  const ideas = state.ideas || { pending: [], seasonCount: {}, boosts: [], talentDone: [] };
  const idea = (ideas.pending || []).find((i) => i.id === id);
  if (!idea) return { error: 'idea non trovata' };
  const rest = { ...ideas, pending: ideas.pending.filter((i) => i.id !== id) };
  let next = { ...state, ideas: rest };
  if (!accept) return { state: next };
  const e = IDEA_KINDS[idea.kindId].effect;
  if (e.kind === 'boost') {
    rest.boosts = [...(rest.boosts || []), { dept: 'tecnico', amount: e.amount, untilMatchday: state.matchday + e.rounds }];
  } else if (e.kind === 'cash') {
    const budget = budgetOf(state, club);
    next.budget = { ...budget, cash: budget.cash + Math.round(budget.annual * e.share) };
  } else if (e.kind === 'talent') {
    const target = talentTarget({ ...state, squad: squad || state.squad, ideas: rest });
    if (target) {
      next.squad = (state.squad || []).map((p) => (p.id === target.id ? { ...p, overall: Math.min(p.potential ?? p.overall, p.overall + e.amount) } : p));
      rest.talentDone = [...(rest.talentDone || []), target.id];
    }
  }
  next.ideas = rest;
  return { state: next };
}

// Bonus tecnico attivo alla giornata indicata: per le giornate m..m+rounds-1 (rounds partite esatte), con tetto.
export function activeTechBoost(state) {
  const boosts = state.ideas?.boosts || [];
  const sum = boosts.filter((b) => state.matchday < b.untilMatchday).reduce((s, b) => s + b.amount, 0);
  return Math.min(IDEA_RULES.boostCap, sum);
}

// Rimuove le idee scadute e i bonus conclusi.
export function expireIdeas(state) {
  const ideas = state.ideas;
  if (!ideas) return state;
  return {
    ...state,
    ideas: {
      ...ideas,
      pending: (ideas.pending || []).filter((i) => state.matchday < i.expiresMatchday),
      boosts: (ideas.boosts || []).filter((b) => state.matchday < b.untilMatchday),
    },
  };
}

// Validazione profonda dello staff, del bilancio, dei prestiti e delle idee.
// Ogni campo è controllato: whitelist per ruoli e tipi di idea, limiti numerici, ID unici, riferimenti esistenti.
export function staffProblem(state, club) {
  const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
  const staff = state.staff ?? [];
  if (!Array.isArray(staff) || staff.length > 40) return 'staff non valido';
  const ids = new Set();
  const perRole = {};
  for (const s of staff) {
    if (!s || typeof s !== 'object' || Array.isArray(s)) return 'membro dello staff non valido';
    if (typeof s.id !== 'string' || !/^s\d{1,4}$/.test(s.id) || ids.has(s.id)) return 'identificativo dello staff non valido o duplicato';
    ids.add(s.id);
    if (!roleOf(s.roleId)) return `ruolo dello staff sconosciuto: ${String(s.roleId).slice(0, 30)}`;
    perRole[s.roleId] = (perRole[s.roleId] || 0) + 1;
    if (perRole[s.roleId] > MAX_PER_ROLE) return `troppi addetti per il ruolo ${roleOf(s.roleId).label}`;
    if (typeof s.name !== 'string' || s.name.length < 1 || s.name.length > 60) return 'nome dello staff non valido';
    if (!isInt(s.salary, 1, 1000)) return 'stipendio dello staff non valido';
    if (!isInt(s.years, CONTRACT_YEARS.min, CONTRACT_YEARS.max)) return 'durata del contratto non valida';
    if (!isInt(s.expiresSeason, 1, 99)) return 'contratto dello staff non valido';
  }
  if (state.budget !== undefined) {
    const b = state.budget;
    if (!b || typeof b !== 'object') return 'bilancio non valido';
    if (club && b.annual !== undefined && b.annual !== annualBudgetOf(club.reputation)) return 'budget annuo non coerente con il club';
    if (!isInt(b.cash, -1_000_000, 1_000_000)) return 'cassa non valida';
  }
  if (!isInt(state.debt ?? 0, 0, 1_000_000)) return 'debito non valido';
  if (state.ideas !== undefined) {
    const i = state.ideas;
    if (!i || typeof i !== 'object' || Array.isArray(i)) return 'idee dello staff non valide';
    if (!Array.isArray(i.pending) || i.pending.length > 1) return 'idee in attesa non valide';
    for (const idea of i.pending) {
      if (!idea || typeof idea !== 'object') return 'idea non valida';
      if (!has(IDEA_KINDS, idea.kindId)) return 'tipo di idea sconosciuto';
      if (typeof idea.id !== 'string' || idea.id.length > 80) return 'identificativo di idea non valido';
      if (!isInt(idea.expiresMatchday, 0, 400)) return 'scadenza di idea non valida';
    }
    if (!Array.isArray(i.boosts) || i.boosts.length > 10) return 'bonus delle idee non validi';
    for (const b of i.boosts) {
      if (!b || b.dept !== 'tecnico' || b.amount !== 0.02 || !isInt(b.untilMatchday, 0, 400)) return 'bonus delle idee non validi';
    }
    if (!i.seasonCount || typeof i.seasonCount !== 'object' || Array.isArray(i.seasonCount)) return 'conteggio idee non valido';
    for (const [k, v] of Object.entries(i.seasonCount)) {
      if (!/^\d{1,2}$/.test(k) || !isInt(v, 0, IDEA_RULES.maxPerSeason)) return 'conteggio idee non valido';
    }
    if (i.lastKind !== undefined && !has(IDEA_KINDS, i.lastKind)) return 'ultimo tipo di idea non valido';
    const done = i.talentDone ?? [];
    if (!Array.isArray(done) || done.length > 40 || done.some((id) => !(state.squad || []).some((p) => p.id === id))) {
      return 'talento già assegnato non valido';
    }
  }
  return null;
}

// Gli ID dei bonus e degli stili sono controllati con has(); questo file non usa mai in su oggetti generici.
