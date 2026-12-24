// Monte Carlo degli stili di gioco: punti per partita di ogni stile contro lo stile equilibrato.
// Stessa rosa per tutti, casa e trasferta alternate. Uso: node tools/style-sim.mjs [partite]
import { simulateMatch } from '../js/engine/match.js';
import { generateSquad } from '../js/engine/squads.js';
import { defaultTactics } from '../js/engine/tactics.js';
import { makeRng } from '../js/engine/rng.js';
import { STYLES } from '../js/engine/tactics.js';

const N = Number(process.argv[2] || 2000);
const sqA = generateSquad({ reputation: 60, rng: makeRng(81) });
const sqB = generateSquad({ reputation: 60, rng: makeRng(82) });
const tacticsWith = (sq, style) => ({ ...defaultTactics(sq), style });
const points = (style) => {
  let pts = 0;
  for (let i = 0; i < N; i++) {
    const rng = makeRng(90000 + i);
    const mine = { name: 'Mia', squad: sqA, tactics: tacticsWith(sqA, style) };
    const other = { name: 'Altra', squad: sqB, tactics: tacticsWith(sqB, 'equilibrato') };
    const home = i % 2 === 0;
    const m = simulateMatch({ home: home ? mine : other, away: home ? other : mine, rng });
    const [g, o] = home ? [m.hg, m.ag] : [m.ag, m.hg];
    pts += g > o ? 3 : g === o ? 1 : 0;
  }
  return pts / N;
};
const base = points('equilibrato');
console.log(`N=${N} partite per stile; base equilibrato=${base.toFixed(3)}`);
for (const s of Object.keys(STYLES)) {
  if (s === 'equilibrato') continue;
  const p = points(s);
  console.log(`${s.padEnd(12)} punti/partita=${p.toFixed(3)} differenza=${(p - base).toFixed(3)}`);
}
