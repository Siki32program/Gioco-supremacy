// Sponsor (versione 6): offerte a inizio stagione e durante, da accettare o rifiutare.
// Tipi: pagamento anticipato, a rate, bonus per vittoria, obiettivo di fine stagione.
// Il valore cresce con la reputazione. Funzioni pure.
import { makeRng, hashSeed } from './rng.js';
import { budgetOf } from './staff.js';
import { LEAGUE_LIST } from '../data/clubs.js';

export const SPONSOR_NAMES = [
  'Caffè Vettore', 'Mobili Ardenti', 'Energia Solare Nord', 'Tessuti Lagunari', 'Assicurazioni Porta Nuova',
  'Birrificio Monviso', 'Viaggi Stella Polare', 'Acque del Sole', 'Motori Alpini', 'Panificio Ducale',
  'Cantine Serra', 'Telefonia Aurora',
];
export const SPONSOR_KINDS = {
  anticipato: { title: 'Pagamento anticipato', text: 'Una somma subito, alla firma.' },
  rate: { title: 'Pagamento a rate', text: 'Una quota ogni giornata per la durata del contratto.' },
  bonus: { title: 'Bonus vittoria', text: 'Una somma per ogni vittoria nel periodo del contratto. Se non vinci, non ricevi nulla.' },
  obiettivo: { title: 'Obiettivo di stagione', text: 'Una somma a fine stagione, solo se raggiungi l\'obiettivo.' },
};
export const SPONSOR_RULES = { offerTtl: 5, maxOffers: 3, maxActive: 3, inSeasonChance: 0.15, durations: [10, 20, 38] };
// Obiettivi: valore in quota del budget annuo, prova sul risultato a fine stagione.
export const OBJECTIVES = {
  salvezza: { title: 'Salvezza', share: 0.05, label: 'evitare gli ultimi tre posti', test: (c) => c.position <= c.teams - 3 },
  posizione: { title: 'Piazzamento', share: 0.07, label: 'chiudere tra le prime sei', test: (c) => c.position <= 6 },
  promozione: { title: 'Promozione', share: 0.12, label: 'chiudere tra le prime due', minTier: 2, test: (c) => c.position <= 2 },
  vittorie: { title: 'Vittorie', share: 0.07, label: 'vincere almeno il 45% delle partite', test: (c) => c.wins >= c.winTarget },
};
export const OBJECTIVE_IDS = Object.keys(OBJECTIVES);
const KIND_IDS = Object.keys(SPONSOR_KINDS);

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;

// Moltiplicatore del valore: da 0,6 (club più piccolo) a 1,4 (club più grande).
export const valueScale = (club) => 0.6 + 0.8 * clamp((club.reputation - 38) / 37, 0, 1);

const tierOf = (club) => LEAGUE_LIST.find((l) => l.id === club.leagueId)?.tier ?? 1;

// Un'offerta, con importi calcolati dal budget annuo e dalla reputazione.
export function makeSponsorOffer(state, club, rng) {
  const annual = budgetOf(state, club).annual;
  const scale = valueScale(club);
  const kind = KIND_IDS[Math.floor(rng() * KIND_IDS.length)];
  const sponsorName = SPONSOR_NAMES[Math.floor(rng() * SPONSOR_NAMES.length)];
  const base = {
    id: `sponsor-${state.season}-${state.matchday}-${Math.floor(rng() * 1e6)}`,
    kind,
    sponsorName,
    expiresMatchday: state.matchday + SPONSOR_RULES.offerTtl,
  };
  const duration = SPONSOR_RULES.durations[Math.floor(rng() * SPONSOR_RULES.durations.length)];
  if (kind === 'anticipato') return { ...base, amount: Math.round(annual * 0.06 * scale) };
  if (kind === 'rate') {
    const total = Math.round(annual * 0.10 * scale * (duration / 38));
    return { ...base, duration, total, perRound: Math.round(total / duration) };
  }
  if (kind === 'bonus') return { ...base, duration, perWin: Math.round(annual * 0.01 * scale) };
  const eligible = OBJECTIVE_IDS.filter((id) => (OBJECTIVES[id].minTier ?? 1) <= tierOf(club));
  const objective = eligible[Math.floor(rng() * eligible.length)];
  return { ...base, objective, amount: Math.round(annual * OBJECTIVES[objective].share * scale) };
}

// Offerte di inizio carriera: tre, con la stessa logica delle offerte in corso.
export function initialSponsors(state, club) {
  const rng = makeRng(hashSeed(state.seed, 'sponsor-iniziali'));
  const offers = [];
  for (let i = 0; i < SPONSOR_RULES.maxOffers; i++) offers.push(makeSponsorOffer(state, club, rng));
  return { offers, active: [], settled: false, history: [] };
}

const sponsorsOf = (state) => state.sponsors || { offers: [], active: [], settled: false, history: [] };
const pushHistory = (list, entry) => [...list, entry].slice(-12);

// Una nuova offerta in corso, con probabilità per giornata, se ce ne sono meno di tre.
export function maybeSponsorOffer(state, club) {
  const sp = sponsorsOf(state);
  if (sp.settled || sp.offers.length >= SPONSOR_RULES.maxOffers || state.matchday < 1) return state;
  const rng = makeRng(hashSeed(state.seed, 'sponsor-stagione', state.season, state.matchday));
  if (rng() >= SPONSOR_RULES.inSeasonChance) return state;
  return { ...state, sponsors: { ...sp, offers: [...sp.offers, makeSponsorOffer(state, club, rng)] } };
}

// Accetta un'offerta. L'anticipato paga subito; gli altri entrano tra i contratti attivi (massimo tre).
export function acceptSponsorOffer(state, offerId, club) {
  const sp = sponsorsOf(state);
  if (sp.settled) return { error: 'stagione conclusa: nessun nuovo sponsor' };
  const offer = sp.offers.find((o) => o.id === offerId);
  if (!offer) return { error: 'offerta scaduta o non più disponibile' };
  const offers = sp.offers.filter((o) => o.id !== offerId);
  if (offer.kind === 'anticipato') {
    const budget = budgetOf(state, club);
    return {
      state: {
        ...state,
        budget: { ...budget, cash: budget.cash + offer.amount },
        sponsors: { ...sp, offers, history: pushHistory(sp.history, { name: offer.sponsorName, kind: 'anticipato', amount: offer.amount, matchday: state.matchday, note: 'pagato alla firma' }) },
      },
    };
  }
  if (sp.active.length >= SPONSOR_RULES.maxActive) return { error: `hai già ${SPONSOR_RULES.maxActive} sponsor attivi` };
  const contract = {
    id: offer.id,
    kind: offer.kind,
    sponsorName: offer.sponsorName,
    startMatchday: state.matchday,
    roundsLeft: offer.kind === 'obiettivo' ? null : offer.duration,
    perRound: offer.perRound ?? null,
    perWin: offer.perWin ?? null,
    objective: offer.objective ?? null,
    amount: offer.amount ?? null,
    total: offer.total ?? null,
  };
  return { state: { ...state, sponsors: { ...sp, offers, active: [...sp.active, contract] } } };
}

export function rejectSponsorOffer(state, offerId) {
  const sp = sponsorsOf(state);
  return { ...state, sponsors: { ...sp, offers: sp.offers.filter((o) => o.id !== offerId) } };
}

// Ogni giornata: pagamenti a rate, bonus per vittoria, scadenza dei contratti a durata.
export function sponsorsRound(state, club, won) {
  const sp = sponsorsOf(state);
  if (!sp.active.length) return state;
  const budget = budgetOf(state, club);
  let cash = budget.cash;
  let history = sp.history;
  const active = [];
  for (const c of sp.active) {
    if (c.kind === 'rate') cash += c.perRound;
    if (c.kind === 'bonus' && won === true) {
      cash += c.perWin;
      history = pushHistory(history, { name: c.sponsorName, kind: 'bonus', amount: c.perWin, matchday: state.matchday, note: 'vittoria' });
    }
    if (c.kind === 'obiettivo') { active.push(c); continue; }
    const left = c.roundsLeft - 1;
    if (left > 0) active.push({ ...c, roundsLeft: left });
    else history = pushHistory(history, { name: c.sponsorName, kind: c.kind, amount: c.kind === 'rate' ? c.total : 0, matchday: state.matchday, note: 'contratto concluso' });
  }
  return { ...state, budget: { ...budget, cash }, sponsors: { ...sp, active, history } };
}

// Fine stagione: obiettivi pagati o persi, tutti i contratti chiudono.
export function sponsorsSeasonEnd(state, club, ctx) {
  const sp = sponsorsOf(state);
  if (sp.settled) return state;
  const budget = budgetOf(state, club);
  let cash = budget.cash;
  let history = sp.history;
  for (const c of sp.active) {
    if (c.kind !== 'obiettivo') continue;
    const met = OBJECTIVES[c.objective].test(ctx);
    if (met) cash += c.amount;
    history = pushHistory(history, { name: c.sponsorName, kind: 'obiettivo', amount: met ? c.amount : 0, matchday: state.matchday, note: met ? `obiettivo raggiunto: ${OBJECTIVES[c.objective].title}` : `obiettivo mancato: ${OBJECTIVES[c.objective].title}` });
  }
  return { ...state, budget: { ...budget, cash }, sponsors: { offers: [], active: [], settled: true, history } };
}

// Entrata per giornata dai contratti attivi (per la schermata finanze).
export function sponsorIncomePerRound(state) {
  return sponsorsOf(state).active.reduce((sum, c) => sum + (c.kind === 'rate' ? c.perRound : 0), 0);
}

// Validazione degli sponsor per il caricamento.
export function sponsorsProblem(state) {
  const sp = state.sponsors;
  if (sp === undefined) return null;
  if (!sp || typeof sp !== 'object') return 'sponsor non validi';
  if (!Array.isArray(sp.offers) || sp.offers.length > SPONSOR_RULES.maxOffers) return 'offerte di sponsor non valide';
  if (!Array.isArray(sp.active) || sp.active.length > SPONSOR_RULES.maxActive) return 'contratti di sponsor non validi';
  if (typeof sp.settled !== 'boolean') return 'stato degli sponsor non valido';
  for (const o of sp.offers) {
    if (!o || typeof o !== 'object' || typeof o.id !== 'string' || o.id.length > 80) return 'offerta di sponsor non valida';
    if (!KIND_IDS.includes(o.kind)) return 'tipo di sponsor sconosciuto';
    if (typeof o.sponsorName !== 'string' || o.sponsorName.length > 80) return 'nome di sponsor non valido';
    if (!isInt(o.expiresMatchday, 0, 600)) return 'scadenza di sponsor non valida';
  }
  for (const c of sp.active) {
    if (!c || typeof c !== 'object' || !KIND_IDS.includes(c.kind)) return 'contratto di sponsor non valido';
    if (c.kind === 'obiettivo' && !OBJECTIVES[c.objective]) return 'obiettivo di sponsor sconosciuto';
    if (c.kind !== 'obiettivo' && !isInt(c.roundsLeft, 1, 38)) return 'durata del contratto sponsor non valida';
  }
  return null;
}
