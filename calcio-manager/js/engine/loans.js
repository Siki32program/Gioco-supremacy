// Prestiti (versione 6): banche e club di fantasia, scadenze che influenzano il tasso,
// lista dei prestiti con proposte e richieste dei club, rimborso anticipato libero.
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
export const LENDER_KINDS = ['banca', 'club'];

// Punteggio di credito: 60% reputazione, 40% liquidità (cassa rispetto al budget annuo).
export const CREDIT = { repLo: 38, repHi: 75, wRep: 0.6, wCash: 0.4 };
export const RATE = { min: 0.02, max: 0.08, top: 0.08, slope: 0.06 }; // tasso bancario = top - slope × punteggio
export const LIMIT = { base: 0.10, slope: 0.35, cap: 0.5 }; // limite = budget × (base + slope × punteggio) × banca
// Durate e premio sul tasso: più lunga la scadenza, più alto il tasso.
export const TERMS = [
  { rounds: 10, label: '10 giornate', premium: 0 },
  { rounds: 20, label: '20 giornate', premium: 0.005 },
  { rounds: 38, label: 'tutta la stagione', premium: 0.01 },
];
export const TERM_ROUNDS = TERMS.map((t) => t.rounds);
// Proroga di un prestito non saldato a scadenza: più tempo, tasso più alto.
export const EXTENSION = { rounds: 10, penalty: 0.02, maxCount: 2 };
// Dopo due proroghe di un prestito non se ne prendono di nuovi, finché quel debito non è saldato.
const extendedTooMuch = (state) => (state.loans || []).some((l) => (l.extensions || 0) >= EXTENSION.maxCount);
const EXTENDED_MSG = 'hai un prestito prorogato due volte: saldalo prima di chiederne altri';
// Club che chiedono prestiti al giocatore.
export const CLUB_LENDING = { limitShare: 0.2, top: 0.07, slope: 0.03, min: 0.03, max: 0.07 };
export const BOARD = { requestTtl: 3, clubChance: 0.25, maxClubRequests: 3, clubTtl: 4, cushion: 0.015 };
// Rischio d'insolvenza dei club richiedenti: da 1% (club forte) a 6% (club debole). In caso di insolvenza si recupera la metà del capitale.
export const DEFAULT_RISK = { base: 0.01, span: 0.05 };
export const RECOVERY = 0.5;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
export const roundRate = (r) => Math.round(r * 1000) / 1000;

export const repScore = (club) => clamp((club.reputation - CREDIT.repLo) / (CREDIT.repHi - CREDIT.repLo), 0, 1);

// Punteggio 0–1 di affidabilità del club (reputazione e cassa).
export function creditScore(state, club) {
  const budget = budgetOf(state, club);
  const liq = clamp(budget.cash / budget.annual, 0, 1);
  return CREDIT.wRep * repScore(club) + CREDIT.wCash * liq;
}

export const termPremium = (rounds) => TERMS.find((t) => t.rounds === rounds)?.premium ?? null;

// Condizioni di una banca per il club in questo momento e per una durata. Il limite è sempre positivo.
export function bankTerms(state, club, bankId, rounds = 10) {
  const bank = BANKS.find((b) => b.id === bankId);
  const premium = termPremium(rounds);
  if (!bank || premium === null) return null;
  const budget = budgetOf(state, club);
  const s = creditScore(state, club);
  const rate = roundRate(clamp(RATE.top - RATE.slope * s + bank.rateShift + premium, RATE.min, RATE.max));
  const limit = Math.round(Math.min(budget.annual * (LIMIT.base + LIMIT.slope * s) * bank.limitMult, budget.annual * LIMIT.cap));
  return { bank, rate, limit, available: Math.max(0, limit - budget.debt), score: s, rounds };
}

// Condizioni di un club prestatore (come i club richiedenti, il tasso dipende dalla solidità del richiedente).
export function clubLenderTerms(state, club, lender, rounds = 10) {
  const premium = termPremium(rounds);
  if (premium === null) return null;
  const s = creditScore(state, club);
  const rate = roundRate(clamp(CLUB_LENDING.top - CLUB_LENDING.slope * s + premium, CLUB_LENDING.min, CLUB_LENDING.max));
  const limit = Math.round(lender.reputation * 100 * CLUB_LENDING.limitShare);
  return { rate, limit, rounds };
}

const boardOf = (state) => state.loanBoard || { myRequest: null, clubRequests: [] };
const capLeft = (state, club) => Math.max(0, Math.round(budgetOf(state, club).annual * LIMIT.cap) - budgetOf(state, club).debt);

// Richiesta del giocatore: banche e due club della lega rispondono con proposte.
export function requestLoan(state, { amount, rounds }, club, peers) {
  if (extendedTooMuch(state)) return { error: EXTENDED_MSG };
  const n = Math.round(Number(amount));
  if (!Number.isFinite(n) || n <= 0 || n > 1_000_000) return { error: 'importo del prestito non valido' };
  if (!TERM_ROUNDS.includes(Number(rounds))) return { error: 'durata del prestito non valida' };
  const r = Number(rounds);
  const room = capLeft(state, club);
  const proposals = BANKS.map((b) => {
    const t = bankTerms(state, club, b.id, r);
    const ok = n <= t.available;
    return { id: `banca-${b.id}`, lenderKind: 'banca', lenderId: b.id, lenderName: b.name, rate: t.rate, ok, reason: ok ? '' : `supera il limite disponibile (${t.available} mila €)` };
  });
  const rng = makeRng(hashSeed(state.seed, 'richiesta', state.matchday, n, r));
  const pool = [...(peers || [])];
  for (let k = 0; k < 2 && pool.length; k++) {
    const lender = pool.splice(Math.floor(rng() * pool.length), 1)[0];
    const t = clubLenderTerms(state, club, lender, r);
    const ok = n <= t.limit;
    proposals.push({ id: `club-${lender.id}`, lenderKind: 'club', lenderId: lender.id, lenderName: lender.name, rate: t.rate, ok, reason: ok ? '' : 'il club non ha abbastanza liquidità' });
  }
  const board = boardOf(state);
  const request = { id: `richiesta-${state.matchday}-${n}-${r}`, amount: n, rounds: r, matchday: state.matchday, expiresMatchday: state.matchday + BOARD.requestTtl, proposals, capLeft: room };
  return { state: { ...state, loanBoard: { ...board, myRequest: request } } };
}

// Rischio dichiarato al giocatore prima di accettare un prestito a un club.
export function riskLabel(chance) {
  if (chance < 0.08) return 'basso';
  if (chance < 0.15) return 'medio';
  return 'alto';
}

// Accetta una proposta della richiesta aperta. Il tasso si blocca alla firma.
export function acceptLoanProposal(state, proposalId, club) {
  const board = boardOf(state);
  const req = board.myRequest;
  if (!req) return { error: 'nessuna richiesta aperta' };
  if (req.expiresMatchday <= state.matchday) return { error: 'proposte scadute: fai una nuova richiesta' };
  const p = req.proposals.find((x) => x.id === proposalId);
  if (!p) return { error: 'proposta non trovata' };
  if (!p.ok) return { error: p.reason };
  if (extendedTooMuch(state)) return { error: EXTENDED_MSG };
  if (req.amount > capLeft(state, club)) return { error: 'supera il limite complessivo dei prestiti' };
  if (p.lenderKind === 'banca') {
    const t = bankTerms(state, club, p.lenderId, req.rounds);
    if (req.amount > t.available) return { error: 'il limite della banca è cambiato: fai una nuova richiesta' };
  }
  const budget = budgetOf(state, club);
  const loans = [...(state.loans || [])];
  loans.push({
    id: `prestito-${loans.length + 1}-${state.matchday}`,
    lenderKind: p.lenderKind,
    lenderId: p.lenderId,
    lenderName: p.lenderName,
    principal: req.amount,
    rate: p.rate,
    takenMatchday: state.matchday,
    dueMatchday: state.matchday + req.rounds,
    extended: false,
    extensions: 0,
  });
  return {
    state: {
      ...state,
      loans,
      debt: budget.debt + req.amount,
      budget: { ...budget, cash: budget.cash + req.amount },
      loanBoard: { ...board, myRequest: null },
    },
  };
}

// Rimborso anticipato, libero e senza penale: restituisce il capitale (gli interessi si pagano ogni giornata).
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

// Richiesta di un club che vuole un prestito dal giocatore. Una alla volta per evento casuale; massimo tre aperte.
export function maybeOfferLoan(state, clubs) {
  const board = boardOf(state);
  const open = board.clubRequests || [];
  if (open.length >= BOARD.maxClubRequests || state.matchday < 2 || !clubs.length) return state;
  const rng = makeRng(hashSeed(state.seed, 'richiesta-club', state.season, state.matchday));
  if (rng() >= BOARD.clubChance) return state;
  const borrower = clubs[Math.floor(rng() * clubs.length)];
  const annual = Math.round(borrower.reputation * 100);
  const amount = Math.round((annual * (0.03 + 0.05 * rng())) / 10) * 10;
  const rb = repScore(borrower);
  const rate = roundRate(Math.round((0.03 + 0.04 * (1 - rb)) * 200) / 200); // 3%–7%, a passi dello 0,5%
  const rounds = TERM_ROUNDS[Math.floor(rng() * TERM_ROUNDS.length)];
  const defaultChance = roundRate(DEFAULT_RISK.base + DEFAULT_RISK.span * (1 - rb));
  const request = {
    id: `club-${state.season}-${state.matchday}-${open.length}`,
    borrowerName: borrower.name,
    amount,
    rate,
    maxRate: roundRate(rate + BOARD.cushion), // il club accetta di pagare fino a questo tasso
    rounds,
    defaultChance,
    expiresMatchday: state.matchday + BOARD.clubTtl,
  };
  return { ...state, loanBoard: { ...board, clubRequests: [...open, request] } };
}

// Risposta del giocatore a una richiesta di club: accetta alle condizioni offerte oppure propone un tasso (entro il limite del club).
export function answerClubRequest(state, reqId, { accept, rate, amount }, club) {
  const board = boardOf(state);
  const req = (board.clubRequests || []).find((r) => r.id === reqId);
  if (!req) return { error: 'richiesta scaduta o non più disponibile' };
  const remaining = (board.clubRequests || []).filter((r) => r.id !== reqId);
  if (!accept) return { state: { ...state, loanBoard: { ...board, clubRequests: remaining } } };
  const r = rate === undefined ? req.rate : roundRate(Number(rate));
  if (!(r > 0 && r <= 0.2)) return { error: 'tasso non valido' };
  // Un tasso sopra il limite del club: il rifiuto è generico (il limite non si rivela) e la richiesta si chiude.
  if (r > req.maxRate) return { state: { ...state, loanBoard: { ...board, clubRequests: remaining } }, error: 'il club non accetta queste condizioni: la richiesta è chiusa' };
  const a = amount === undefined ? req.amount : Math.round(Number(amount));
  if (!Number.isInteger(a) || a <= 0 || a > req.amount) return { error: 'importo non valido (non oltre la richiesta)' };
  const budget = budgetOf(state, club);
  if (budget.cash - a < 0) return { error: 'la cassa non copre il prestito' };
  const lent = [...(state.lent || []), {
    id: req.id,
    borrowerName: req.borrowerName,
    principal: a,
    rate: r,
    startMatchday: state.matchday,
    dueMatchday: state.matchday + req.rounds,
    defaultChance: req.defaultChance,
  }];
  return {
    state: {
      ...state,
      lent,
      loanBoard: { ...board, clubRequests: remaining },
      budget: { ...budget, cash: budget.cash - a },
    },
  };
}

// Ogni giornata: scadenze dei prestiti presi (rimborso automatico o proroga), scadenze dei prestiti concessi,
// scadenza delle richieste aperte. Gli interessi sono già nel bilancio della giornata (roundFinance).
export function tickLoans(state, club) {
  const board = boardOf(state);
  let budget = budgetOf(state, club);
  const loans = [];
  for (const l of state.loans || []) {
    if (state.matchday < l.dueMatchday) { loans.push(l); continue; }
    if (budget.cash >= l.principal) {
      budget = { ...budget, cash: budget.cash - l.principal };
      continue; // rimborsato automaticamente a scadenza
    }
    loans.push({ ...l, rate: roundRate(Math.min(RATE.max, l.rate + EXTENSION.penalty)), dueMatchday: l.dueMatchday + EXTENSION.rounds, extended: true, extensions: (l.extensions || 0) + 1 });
  }
  const lent = [];
  const done = [...(state.lentDone || [])];
  for (const l of state.lent || []) {
    if (state.matchday < l.dueMatchday) { lent.push(l); continue; }
    const rng = makeRng(hashSeed(state.seed, 'insolvenza', l.id));
    const defaulted = rng() < l.defaultChance;
    const back = defaulted ? Math.round(l.principal * RECOVERY) : l.principal;
    budget = { ...budget, cash: budget.cash + back };
    done.push({ borrowerName: l.borrowerName, principal: l.principal, recovered: back, status: defaulted ? 'insolvente' : 'rimborsato', matchday: state.matchday });
  }
  const clubRequests = (board.clubRequests || []).filter((r) => r.expiresMatchday > state.matchday);
  const myRequest = board.myRequest && board.myRequest.expiresMatchday > state.matchday ? board.myRequest : null;
  return {
    ...state,
    loans,
    debt: loans.reduce((sum, l) => sum + l.principal, 0),
    lent,
    lentDone: done.slice(-10),
    budget,
    loanBoard: { myRequest, clubRequests },
  };
}

// Validazione dei prestiti per il caricamento. Restituisce il primo problema o null.
export function loansProblem(state, club) {
  const loans = state.loans ?? [];
  if (!Array.isArray(loans) || loans.length > 40) return 'prestiti non validi';
  let total = 0;
  for (const l of loans) {
    if (!l || typeof l !== 'object') return 'prestito non valido';
    if (typeof l.id !== 'string' || l.id.length > 80) return 'identificativo di prestito non valido';
    if (!LENDER_KINDS.includes(l.lenderKind)) return 'tipo di prestatore sconosciuto';
    if (typeof l.lenderId !== 'string' || l.lenderId.length > 40) return 'prestatore non valido';
    if (l.lenderKind === 'banca' && !BANK_IDS.includes(l.lenderId)) return 'banca del prestito sconosciuta';
    if (typeof l.lenderName !== 'string' || l.lenderName.length < 1 || l.lenderName.length > 80) return 'nome del prestatore non valido';
    if (!isInt(l.principal, 1, 1_000_000)) return 'capitale del prestito non valido';
    if (typeof l.rate !== 'number' || !(l.rate >= RATE.min - 1e-9 && l.rate <= RATE.max + 1e-9)) return 'tasso del prestito fuori dall\'intervallo';
    if (!isInt(l.dueMatchday, 0, 600)) return 'scadenza del prestito non valida';
    if (l.extensions !== undefined && !isInt(l.extensions, 0, 10)) return 'proroghe del prestito non valide';
    if (l.extended !== undefined && typeof l.extended !== 'boolean') return 'stato di proroga non valido';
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
    if (!isInt(l.dueMatchday, 0, 600)) return 'scadenza concessa non valida';
  }
  const board = state.loanBoard;
  if (board !== undefined) {
    if (!board || typeof board !== 'object') return 'lista dei prestiti non valida';
    const reqs = board.clubRequests ?? [];
    if (!Array.isArray(reqs) || reqs.length > BOARD.maxClubRequests) return 'richieste dei club non valide';
    for (const r of reqs) {
      if (!r || typeof r !== 'object') return 'richiesta di club non valida';
      if (typeof r.id !== 'string' || r.id.length > 80) return 'identificativo di richiesta non valido';
      if (!isInt(r.amount, 1, 1_000_000)) return 'importo di richiesta non valido';
      if (!TERM_ROUNDS.includes(r.rounds)) return 'durata di richiesta non valida';
      if (!isInt(r.expiresMatchday, 0, 600)) return 'scadenza di richiesta non valida';
    }
    if (board.myRequest !== null && board.myRequest !== undefined) {
      const m = board.myRequest;
      if (typeof m !== 'object' || !Array.isArray(m.proposals) || m.proposals.length > 10) return 'richiesta del giocatore non valida';
      if (!isInt(m.amount, 1, 1_000_000) || !TERM_ROUNDS.includes(m.rounds)) return 'richiesta del giocatore non valida';
      for (const p of m.proposals) {
        if (!p || typeof p !== 'object' || typeof p.rate !== 'number' || !(p.rate >= RATE.min - 1e-9 && p.rate <= RATE.max + 1e-9)) return 'proposta di prestito con tasso fuori dall\'intervallo';
        if (typeof p.ok !== 'boolean' || typeof p.lenderName !== 'string' || p.lenderName.length > 80) return 'proposta di prestito non valida';
      }
    }
  }
  return null;
}
