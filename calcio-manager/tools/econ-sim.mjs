// Simulazione economica: una carriera completa con strategia "accetta tutto" sugli sponsor.
// Uso: node tools/econ-sim.mjs [clubId] [seeds]   (misura incasso sponsor / budget annuo)
import { createCareer } from '../js/engine/state.js';
import { planRound, commitRound } from '../js/engine/season.js';
import { acceptSponsorOffer } from '../js/engine/sponsors.js';
import { budgetOf } from '../js/engine/staff.js';
import { findClub } from '../js/data/clubs.js';

const clubId = process.argv[2] || 'ssc-napoli';
const seeds = Number(process.argv[3] || 30);
const club = findClub(clubId);
const rows = [];
for (let seed = 1; seed <= seeds; seed++) {
  let st = createCareer({ clubId, managerName: 'Sim', seed });
  const annual = budgetOf(st, club).annual;
  let income = 0;
  let offersSeen = 0;
  let accepted = 0;
  let guard = 0;
  while (guard++ < 60) {
    // Accetta tutte le offerte possibili (anticipato e contratti fino a tre attivi).
    for (const o of [...(st.sponsors?.offers || [])]) {
      offersSeen++;
      const r = acceptSponsorOffer(st, o.id, club);
      if (!r.error) { st = r.state; accepted++; }
    }
    const plan = planRound(st);
    if (plan.status !== 'ok') break;
    const before = st.sponsors?.active || [];
    const cashBefore = budgetOf(st, club).cash;
    const next = commitRound(st, plan);
    // Rate per giornata e bonus: contano solo mentre il contratto è attivo.
    for (const c of before) if (c.kind === 'rate') income += c.perRound;
    st = next;
    if (st.sponsors?.settled) break;
  }
  const hist = st.sponsors?.history || [];
  const hi = (st.sponsors?.history || []).length; // solo per diagnostica
  for (const h of hist) if (h.kind !== 'rate') income += h.amount || 0;
  rows.push({ seed, annual, income, pct: income / annual, offersSeen, accepted, settled: !!st.sponsors?.settled, hi });
}
const avg = rows.reduce((s, r) => s + r.pct, 0) / rows.length;
const min = Math.min(...rows.map((r) => r.pct));
const max = Math.max(...rows.map((r) => r.pct));
console.log(`club=${clubId} seeds=${seeds} annual=${rows[0].annual}`);
console.log(`sponsor/annual medio=${(avg * 100).toFixed(1)}% min=${(min * 100).toFixed(1)}% max=${(max * 100).toFixed(1)}%`);
console.log(`offerte viste/media=${(rows.reduce((s, r) => s + r.offersSeen, 0) / rows.length).toFixed(1)} accettate/media=${(rows.reduce((s, r) => s + r.accepted, 0) / rows.length).toFixed(1)} stagioni chiuse=${rows.filter((r) => r.settled).length}/${rows.length}`);
