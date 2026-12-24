// Simulazione di massa per verificare la taratura del motore partita (non fa parte del gioco).
// Uso: node tools/montecarlo.mjs [partite]
import { simulateMatch } from '../js/engine/match.js';
import { generateSquad } from '../js/engine/squads.js';
import { makeRng } from '../js/engine/rng.js';

const N = Number(process.argv[2] || 3000);
const cases = [[55, 55], [70, 40], [40, 70]];
for (const [rh, ra] of cases) {
  let hw = 0, dr = 0, aw = 0, goals = 0, shots = 0, on = 0, yel = 0, red = 0, poss = 0, subs = 0, corners = 0;
  let pAbs = 0;
  for (let i = 0; i < N; i++) {
    const home = { name: 'H', squad: generateSquad({ reputation: rh, rng: makeRng(i * 2 + 1) }) };
    const away = { name: 'A', squad: generateSquad({ reputation: ra, rng: makeRng(i * 2 + 2) }) };
    const m = simulateMatch({ home, away, rng: makeRng(1000 + i) });
    if (m.hg > m.ag) hw++; else if (m.hg === m.ag) dr++; else aw++;
    goals += m.hg + m.ag;
    shots += m.stats.home.shots + m.stats.away.shots;
    on += m.stats.home.onTarget + m.stats.away.onTarget;
    yel += m.stats.home.yellow + m.stats.away.yellow;
    red += m.stats.home.red + m.stats.away.red;
    subs += m.stats.home.subs + m.stats.away.subs;
    corners += m.stats.home.corners + m.stats.away.corners;
    poss += m.stats.home.possession;
    if (m.stats.home.possession + m.stats.away.possession !== 100) pAbs++;
  }
  const f = (x) => (x / N).toFixed(2);
  console.log(`rep ${rh} vs ${ra}: casa ${(100 * hw / N).toFixed(1)}% pari ${(100 * dr / N).toFixed(1)}% ospite ${(100 * aw / N).toFixed(1)}% | gol ${f(goals)} tiri ${f(shots)} in porta ${f(on)} gialli ${f(yel)} rossi ${f(red)} cambi ${f(subs)} angoli ${f(corners)} possesso casa ${f(poss)} | possesso≠100: ${pAbs}`);
}
