// Simulazione dei prestiti ai club: il giocatore accetta tutte le richieste al tasso massimo che il club accetta.
// Misura il valore atteso per stagione: interessi incassati meno capitale perso per insolvenza.
// Uso: node tools/econ-loans.mjs [clubId] [seeds] [accetta: max|offerto]
import { createCareer } from '../js/engine/state.js';
import { planRound, commitRound } from '../js/engine/season.js';
import { answerClubRequest } from '../js/engine/loans.js';
import { roundFinance } from '../js/engine/staff.js';
import { findClub } from '../js/data/clubs.js';

const clubId = process.argv[2] || 'ssc-napoli';
const seeds = Number(process.argv[3] || 30);
const mode = process.argv[4] || 'max';
const club = findClub(clubId);
const res = [];
for (let seed = 1; seed <= seeds; seed++) {
  let st = createCareer({ clubId, managerName: 'Sim', seed });
  let interest = 0;
  let lost = 0;
  let lentCount = 0;
  let guard = 0;
  while (guard++ < 60) {
    for (const r of [...(st.loanBoard?.clubRequests || [])]) {
      const rate = mode === 'max' ? r.maxRate : r.rate;
      const a = answerClubRequest(st, r.id, { accept: true, rate, amount: r.amount }, club);
      if (!a.error) { st = a.state; lentCount++; }
    }
    const plan = planRound(st);
    if (plan.status !== 'ok') break;
    const f = roundFinance(st, club);
    interest += f.lentIncome;
    const doneBefore = (st.lentDone || []).length;
    st = commitRound(st, plan);
    for (const d of (st.lentDone || []).slice(doneBefore)) if (d.status === "insolvente") lost += d.principal - d.recovered;
    if (st.sponsors?.settled) break;
  }
  res.push({ net: interest - lost, interest, lost, lentCount });
}
const avg = (k) => res.reduce((s, r) => s + r[k], 0) / res.length;
console.log(`club=${clubId} modo=${mode} seeds=${seeds}`);
console.log(`richieste accettate/stagione=${avg('lentCount').toFixed(2)} interessi/stagione=${Math.round(avg('interest'))} perdite/stagione=${Math.round(avg('lost'))} netto/stagione=${Math.round(avg('net'))}`);
