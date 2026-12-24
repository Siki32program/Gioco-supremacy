// Frequenza delle idee dello staff per stagione (il giocatore non risponde: l'idea scade).
// Uso: node tools/econ-ideas.mjs [clubId] [seeds]
import { createCareer } from '../js/engine/state.js';
import { planRound, commitRound } from '../js/engine/season.js';
import { findClub } from '../js/data/clubs.js';

const clubId = process.argv[2] || 'ssc-napoli';
const seeds = Number(process.argv[3] || 30);
let total = 0; let seasons = 0;
for (let seed = 1; seed <= seeds; seed++) {
  let st = createCareer({ clubId, managerName: 'Sim', seed });
  let guard = 0;
  const seen = new Set();
  while (guard++ < 60) {
    const plan = planRound(st);
    if (plan.status !== 'ok') break;
    st = commitRound(st, plan);
    for (const i of st.ideas?.pending || []) seen.add(i.id);
    if (st.sponsors?.settled) break;
  }
  total += seen.size; seasons++;
}
const club = findClub(clubId);
console.log(`${clubId} rep=${club.reputation}: idee/stagione=${(total / seasons).toFixed(2)} (${seeds} carriere, 1 stagione)`);
