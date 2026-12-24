// Prestiti (versione 5.2): banche di fantasia con tasso e limite variabili, prestiti concessi ai club
// con offerte da accettare o rifiutare, rimborso anticipato libero.
// Funzioni pure: nessun accesso al DOM né allo storage.
import { makeRng, hashSeed } from './rng.js';
import { budgetOf, roundInterest } from './staff.js';

// Quattro banche di fantasia: ognuna sposta il tasso e il limite rispetto al profilo base.
export const BANKS = [
  { id: 'valmarina', name: 'Banca Valmarina', rateShift: -0.005, limitMult: 0.9 },
  { id: 'rivalto', name: 'Credito Rivalto', rateShift: 0, limitMult: 1.0 },
  { id: 'lerici', name: 'Banca Alpina Lerici', rateShift: 0.005, limitMult: 1.1 },
  { id: 'ferrante', name: 'Monte Ferrante', rateShift: 0.01, limitMult: 1.25 },
];
export const BANK_IDS = BANKS.map((b) => b.id);

// Punteggio di credito: 60% reputazione, 40% liquidità (cassa rispetto al budget annuo).
export const CREDIT = { repLo: 38, repHi: 75, wRep: 0.6, wCash: 0.4 };
export const RATE = { min: 0.02, max: 0.08, top: 0.08, slope: 0.06 }; // tasso = top - slope × punteggio
export const LIMIT = { base: 0.10, slope: 0.35, cap: 0.5 }; // limite = budget × (base + slope × punteggio) × banca
// Prestiti concessi ai club: offerte casuali, con tasso e rischio legati alla reputazione del richiedente.
export const LENDING = { chance: 0.08, expiresRounds: 3, minRounds: 8, maxRounds: 24, minShare: 0.03, maxShare: 0.08 };

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const roundRate = (r) => Math.round(r * 1000) / 1000;

// Punteggio 0–1 di affidabilità del club (reputazione e cassa).
export function creditScore(state, club) {
  const budget = budgetOf(state, club);
  const rep = clamp((club.reputation - CREDIT.repLo) / (CREDIT.repHi - CREDIT.repLo), 0, 1);
  const liq = clamp(budget.cash / budget.annual, 0, 1);
  return CREDIT.wRep * rep + CREDIT.wCash * liq;
}

// Condizioni di una banca per il club in questo momento. Il limite è sempre positivo.
export function bankTerms(state, club, bankId) {
  const bank = BANKS.find((b) => b.id === bankId);
  if (!bank) return null;
  const budget = budgetOf(state, club);
  const s = creditScore(state, club);
  const rate = roundRate(clamp(RATE.top - RATE.slope * s + bank.rateShift, RATE.min, RATE.max));
  const limit = Math.round(Math.min(budget.annual * (LIMIT.base + LIMIT.slope * s) * bank.limitMult, budget.annual * LIMIT.cap));
  return { bank, rate, limit, available: Math.max(0, limit - budget.debt), score: s };
}

// Prestito bancario: l'importo non supera il disponibile della banca scelta. Il tasso si blocca alla firma.
export function takeLoan(state, { bankId, amount }, club) {
  const n = Math.round(Number(amount));
  if (!Number.isFinite(n) || n <= 0) return { error: 'importo del prestito non valido' };
  const terms = bankTerms(state, club, bankId);
  if (!terms) return { error: 'banca non valida' };
  if (n > terms.available) return { error: `disponibile presso ${terms.bank.name}: ${terms.available} mila €` };
  const budget = budgetOf(state, club);
  const loans = [...(state.loans || [])];
  const id = `prestito-${loans.length + 1}-${state.matchday}`;
  loans.push({ id, bankId, principal: n, rate: terms.rate, takenMatchday: state.matchday });
  return {
    state: { ...state, loans, debt: budget.debt + n, budget: { ...budget, cash: budget.cash + n } },
    terms,
  };
}

// Rimborso anticipato, libero e senza penale: si restituisce il capitale (gli interessi si pagano ogni giornata).
export function repayLoan(state, { loanId, amount }, club) {
  const n = Math.round(Number(amount));
  if (!Number.isFinite(n) || n <= 0) return { error: 'importo non valido' };
  const loans = state.loans || [];
  const loan = loans.find((l) => l.id === loanId);
  if (!loan) return { error: 'prestito non trovato' };
  const budget = budgetOf(state, club);
  const pay = Math.min(n, loan.principal);
  if (budget.cash - pay < 0) return { error: 'la cassa non copre il rimborso' };
  const left = loan.principal - pay;
  const nextLoans = left > 0
    ? loans.map((l) => (l.id === loanId ? { ...l, principal: left } : l))
    : loans.filter((l) => l.id !== loanId);
  return {
    state: { ...state, loans: nextLoans, debt: budget.debt - pay, budget: { ...budget, cash: budget.cash - pay } },
    paid: pay,
  };
}

// Offerta di prestito da un club della stessa lega, a intervalli casuali, con una sola offerta aperta.
export function maybeOfferLoan(state, clubs) {
  const offers = state.loanOffers || [];
  if (offers.length || state.matchday < 2 || !clubs.length) return state;
  const rng = makeRng(hashSeed(state.seed, 'offerta-prestito', state.season, state.matchday));
  if (rng() >= LENDING.chance) return state;
  const borrower = clubs[Math.floor(rng() * clubs.length)];
  const annual = Math.round(borrower.reputation * 100); // stesso criterio del budget di ogni club
  const amount = Math.round((annual * (LENDING.minShare + (LENDING.maxShare - LENDING.minShare) * rng())) / 10) * 10;
  const rb = clamp((borrower.reputation - CREDIT.repLo) / (CREDIT.repHi - CREDIT.repLo), 0, 1);
  const rate = roundRate(Math.round((0.03 + 0.04 * (1 - rb)) * 200) / 200); // 3%–7%, a passi dello 0,5%
  const rounds = LENDING.minRounds + Math.floor(rng() * (LENDING.maxRounds - LENDING.minRounds + 1));
  const defaultChance = roundRate(0.02 + 0.18 * (1 - rb));
  return {
    ...state,
    loanOffers: [{
      id: `offerta-${state.season}-${state.matchday}`,
      borrowerId: borrower.id,
      borrowerName: borrower.name,
      amount,
      rate,
      rounds,
      defaultChance,
      expiresMatchday: state.matchday + LENDING.expiresRounds,
    }],
  };
}

// Rischio dichiarato al giocatore prima di accettare.
export function riskLabel(chance) {
  if (chance < 0.08) return 'basso';
  if (chance < 0.15) return 'medio';
  return 'alto';
}

// Accetta o rifiuta un'offerta. Accettando, la cassa paga il prestito e riceve gli interessi ogni giornata.
export function answerLoanOffer(state, offerId, accept, club) {
  const offers = state.loanOffers || [];
  const offer = offers.find((o) => o.id === offerId);
  if (!offer) return { error: 'offerta non più disponibile' };
  const remaining = offers.filter((o) => o.id !== offerId);
  if (!accept) return { state: { ...state, loanOffers: remaining } };
  const budget = budgetOf(state, club);
  if (budget.cash - offer.amount < 0) return { error: 'la cassa non copre il prestito' };
  const lent = [...(state.lent || []), {
    id: offer.id,
    borrowerName: offer.borrowerName,
    principal: offer.amount,
    rate: offer.rate,
    startMatchday: state.matchday,
    dueMatchday: state.matchday + offer.rounds,
    defaultChance: offer.defaultChance,
  }];
  return { state: { ...state, lent, loanOffers: remaining, budget: { ...budget, cash: budget.cash - offer.amount } } };
}

// Ogni giornata: scadenza delle offerte, rimborso o insolvenza dei prestiti concessi.
// Gli interessi sono già nel bilancio della giornata (roundFinance).
export function tickLent(state, club) {
  const offers = (state.loanOffers || []).filter((o) => o.expiresMatchday > state.matchday);
  let budget = budgetOf(state, club);
  const lent = [];
  const done = [...(state.lentDone || [])];
  for (const l of state.lent || []) {
    if (state.matchday < l.dueMatchday) { lent.push(l); continue; }
    const rng = makeRng(hashSeed(state.seed, 'insolvenza', l.id));
    const defaulted = rng() < l.defaultChance;
    if (!defaulted) budget = { ...budget, cash: budget.cash + l.principal };
    done.push({ borrowerName: l.borrowerName, principal: l.principal, status: defaulted ? 'insolvente' : 'rimborsato', matchday: state.matchday });
  }
  return { ...state, loanOffers: offers, lent, lentDone: done.slice(-10), budget };
}

// Validazione dei prestiti per il caricamento. Restituisce il primo problema o null.
export function loansProblem(state, club) {
  const loans = state.loans ?? [];
  if (!Array.isArray(loans) || loans.length > 40) return 'prestiti non validi';
  let total = 0;
  for (const l of loans) {
    if (!l || typeof l !== 'object') return 'prestito non valido';
    if (typeof l.id !== 'string' || l.id.length > 80) return 'identificativo di prestito non valido';
    if (!BANK_IDS.includes(l.bankId)) return 'banca del prestito sconosciuta';
    if (!isInt(l.principal, 1, 1_000_000)) return 'capitale del prestito non valido';
    if (typeof l.rate !== 'number' || !(l.rate >= RATE.min - 1e-9 && l.rate <= RATE.max + 1e-9)) return 'tasso del prestito fuori dall\'intervallo';
    total += l.principal;
  }
  if (total !== (state.debt ?? 0)) return 'debito non coerente con i prestiti';
  if (club && state.debt && state.debt > Math.round(club.reputation * 100 * LIMIT.cap)) return 'debito oltre il limite dei prestiti';
  const lent = state.lent ?? [];
  if (!Array.isArray(lent) || lent.length > 40) return 'prestiti concessi non validi';
  for (const l of lent) {
    if (!l || typeof l !== 'object') return 'prestito concesso non valido';
    if (typeof l.borrowerName !== 'string' || l.borrowerName.length > 80) return 'nome del club richiedente non valido';
    if (!isInt(l.principal, 1, 1_000_000)) return 'capitale concesso non valido';
    if (typeof l.rate !== 'number' || !(l.rate > 0 && l.rate <= 0.2)) return 'tasso concesso non valido';
    if (typeof l.defaultChance !== 'number' || !(l.defaultChance >= 0 && l.defaultChance <= 1)) return 'rischio concesso non valido';
    if (!isInt(l.dueMatchday, 0, 400)) return 'scadenza concessa non valida';
  }
  const offers = state.loanOffers ?? [];
  if (!Array.isArray(offers) || offers.length > 1) return 'offerte di prestito non valide';
  for (const o of offers) {
    if (!o || typeof o !== 'object') return 'offerta non valida';
    if (typeof o.id !== 'string' || o.id.length > 80) return 'identificativo di offerta non valido';
    if (!isInt(o.amount, 1, 1_000_000)) return 'importo di offerta non valido';
    if (!isInt(o.expiresMatchday, 0, 400)) return 'scadenza di offerta non valida';
  }
  return null;
}
