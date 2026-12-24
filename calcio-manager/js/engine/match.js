// Motore partita: simulazione minuto per minuto con cronaca testuale. Funzione pura.
// Dato lo stesso generatore casuale (stesso seme), la partita è sempre identica.
// Non modifica le rose in input.
//
// Input: due squadre { name, squad } (giocatori con ruolo e valutazione).
// Output: { ticks, trail, events, hg, ag, goals, stats, ratings }
//   ticks:   etichette di ogni minuto giocato, in ordine ("0", "1", ..., "45", "45+2", "46", ..., "90+3").
//   trail:   per ogni tick, la squadra in possesso ('home' | 'away'); null al fischio d'inizio.
//   events:  eventi con minuto, etichetta, tipo, squadra, testo e punteggio aggiornato.
//   stats:   possesso in percentuale (somma 100), tiri, tiri in porta, angoli, cartellini, cambi.
//   ratings: pagelle di tutti i giocatori scesi in campo (titolari e subentrati).

// Parametri di taratura (vedi tools/montecarlo.mjs).
export const TUNING = {
  attackChance: 0.5, // probabilità di un'azione offensiva per minuto
  homeShotBonus: 0.05, // vantaggio del campo sulla qualità delle occasioni
  shotBase: 0.2, shotRatio: 0.22, // tiro dopo un'azione
  onTargetBase: 0.4, onTargetRatio: 0.2, // tiro in porta
  goalBase: 0.25, goalRatio: 0.2, // gol dopo un tiro in porta
  yellowPerMinute: 0.02, // per squadra
  redPerMinute: 0.00025,
  injuryPerMinute: 0.0006,
  subChance: 0.35,
};

import { STYLES, SLOTS, OUT_OF_ROLE_FACTOR, lineupFromTactics } from './tactics.js';

const MISSING = 35; // valutazione assegnata a uno slot vuoto (giocatore espulso o non disponibile)
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const avg = (arr) => (arr.length ? arr.reduce((s, x) => s + x, 0) / arr.length : MISSING);

function pickWeighted(list, rng, weight) {
  const total = list.reduce((s, p) => s + weight(p), 0);
  let r = rng() * total;
  for (const p of list) {
    r -= weight(p);
    if (r <= 0) return p;
  }
  return list[list.length - 1];
}

function pick(list, rng) {
  return list[Math.floor(rng() * list.length)];
}

// Titolari e riserve per ruolo: 1 portiere, 4 difensori, 4 centrocampisti, 2 attaccanti.
export function lineupOf(squad) {
  const byRole = (role) => squad.filter((p) => p.role === role).sort((a, b) => b.overall - a.overall);
  const gk = byRole('PO');
  const df = byRole('DF');
  const cc = byRole('CC');
  const at = byRole('AT');
  const starters = [...gk.slice(0, 1), ...df.slice(0, 4), ...cc.slice(0, 4), ...at.slice(0, 2)];
  const bench = squad.filter((p) => !starters.includes(p)).sort((a, b) => b.overall - a.overall);
  return {
    starters,
    bench,
    attack: avg(at.slice(0, 2).map((p) => p.overall)),
    midfield: avg(cc.slice(0, 4).map((p) => p.overall)),
    defense: avg([...df.slice(0, 4), ...gk.slice(0, 1)].map((p) => p.overall)),
  };
}

// Assegna i giocatori in campo agli slot del 1-4-4-2: prima i ruoli naturali, poi i fuori ruolo
// (valutazione ridotta), infine MISSING per gli slot vuoti (espulsi, infortunati, rosa corta).
export function slotValues(pitch) {
  const used = new Set();
  const take = (role, n) => {
    const natural = pitch.filter((p) => p.role === role && !used.has(p)).sort((a, b) => b.overall - a.overall).slice(0, n);
    natural.forEach((p) => used.add(p));
    return natural.map((p) => p.overall);
  };
  const values = { PO: take('PO', SLOTS.PO), DF: take('DF', SLOTS.DF), CC: take('CC', SLOTS.CC), AT: take('AT', SLOTS.AT) };
  const spare = pitch.filter((p) => !used.has(p)).sort((a, b) => b.overall - a.overall);
  for (const role of ['PO', 'DF', 'CC', 'AT']) {
    while (values[role].length < SLOTS[role] && spare.length) {
      values[role].push(spare.shift().overall * OUT_OF_ROLE_FACTOR);
    }
    while (values[role].length < SLOTS[role]) values[role].push(MISSING);
  }
  return values;
}

// Forze di reparto calcolate sui giocatori in campo.
export function strengths(pitch) {
  const v = slotValues(pitch);
  return {
    attack: avg(v.AT),
    midfield: avg(v.CC),
    defense: avg([...v.DF, ...v.PO]),
  };
}

function makeSide(team, side) {
  const lu = (team.tactics && lineupFromTactics(team.squad, team.tactics)) || lineupOf(team.squad);
  const style = STYLES[team.tactics?.style] || STYLES.equilibrato;
  return {
    side,
    name: team.name,
    squadAll: team.squad,
    pitch: [...lu.starters],
    bench: [...lu.bench],
    subsLeft: 3,
    yellow: new Map(),
    ticks: new Map(), // giocatore -> minuti giocati
    entered: new Set(lu.starters),
    startSet: new Set(lu.starters),
    style,
    staffMult: team.staffMult || null,
    ...withStaff(team, strengths(lu.starters)),
  };
}

// Effetto dello staff sulle forze di reparto: il reparto tecnico agisce su attacco, centrocampo e difesa,
// il reparto medico solo sulla difesa. Senza staff (squadre generate) i moltiplicatori valgono 1.
function withStaff(team, f) {
  const m = team.staffMult;
  if (!m) return f;
  return {
    attack: f.attack * m.tecnico,
    midfield: f.midfield * m.tecnico,
    defense: f.defense * m.tecnico * m.medico,
  };
}

const TEXT = {
  goal: [
    (s, t, a) => `GOL di ${s} per ${t}${a}.`,
    (s, t, a) => `Non sbaglia ${s}! Rete per ${t}${a}.`,
    (s, t, a) => `${s} batte il portiere: gol di ${t}${a}.`,
  ],
  save: [
    (s, k, d) => `${s} calcia in porta, ${k} para per ${d}.`,
    (s, k, d) => `Conclusione potente di ${s}: grande intervento di ${k} (${d}).`,
  ],
  post: [
    (s, d) => `Colpo di ${s}: il palo salva ${d}!`,
    (s, d) => `${s} sfiora il gol, la traversa dice no a ${d}.`,
  ],
  off: [
    (s, t) => `Tiro di ${s} per ${t}, fuori.`,
    (s, t) => `${s} ci prova da fuori per ${t}: pallone alto.`,
  ],
  corner: [
    (t) => `Calcio d'angolo per ${t}.`,
    (t) => `${t} guadagna un corner.`,
  ],
  yellow: [
    (p, t) => `Ammonito ${p} (${t}).`,
    (p, t) => `Cartellino giallo per ${p} (${t}).`,
  ],
};

export function simulateMatch({ home, away, rng, homeAdvantage = 2 }) {
  const H = makeSide(home, 'home');
  const A = makeSide(away, 'away');
  const sides = { home: H, away: A };
  const stats = {
    home: { possession: 0, shots: 0, onTarget: 0, corners: 0, yellow: 0, red: 0, subs: 0 },
    away: { possession: 0, shots: 0, onTarget: 0, corners: 0, yellow: 0, red: 0, subs: 0 },
  };
  const goals = { home: [], away: [] };
  const goalsOf = new Map();
  const assistsOf = new Map();
  const sentOff = new Set();
  const events = [];
  const ticks = [];
  const trail = []; // per ogni minuto: squadra in possesso ('home' | 'away'), null all'inizio
  let hg = 0;
  let ag = 0;
  let possTicks = { home: 0, away: 0 };

  const label = (minute, extra) => (extra ? `${minute}+${extra}` : `${minute}`);
  const log = (minute, extra, type, side, text) => {
    events.push({ minute, extra, label: label(minute, extra), type, side, text, hg, ag });
  };
  const lineText = (team) => `${team.name} resta con ${team.pitch.length} in campo.`;

  const added1 = 1 + Math.floor(rng() * 4);
  const added2 = 1 + Math.floor(rng() * 5);

  const outfield = (team) => team.pitch.filter((p) => p.role !== 'PO');
  const scorerOf = (team) => pickWeighted(
    outfield(team).length ? outfield(team) : team.pitch,
    rng,
    (p) => (p.role === 'AT' ? 6 : p.role === 'CC' ? 3 : 1) * p.overall,
  );
  const assisterOf = (team, scorer) => {
    const pool = team.pitch.filter((p) => p !== scorer && p.role !== 'PO');
    return pool.length && rng() < 0.6 ? pickWeighted(pool, rng, (p) => p.overall) : null;
  };
  const keeperOf = (team) => team.pitch.find((p) => p.role === 'PO') || team.pitch[0];

  // Minuti giocati: 1-45, recupero, 46-90, recupero.
  const plan = [];
  for (let m = 1; m <= 45; m++) plan.push([m, 0]);
  for (let e = 1; e <= added1; e++) plan.push([45, e]);
  for (let m = 46; m <= 90; m++) plan.push([m, 0]);
  for (let e = 1; e <= added2; e++) plan.push([90, e]);

  ticks.push('0');
  trail.push(null);
  log(0, 0, 'inizio', null, `Inizia la partita tra ${H.name} e ${A.name}.`);

  for (const [minute, extra] of plan) {
    const lab = label(minute, extra);
    if (minute === 45 && extra === 1) {
      log(45, 0, 'recupero', null, `Sono previsti ${added1} ${added1 === 1 ? 'minuto' : 'minuti'} di recupero nel primo tempo.`);
    }
    if (minute === 46 && extra === 0) {
      log(45, added1, 'intervallo', null, `Fine del primo tempo: ${H.name} ${hg}-${ag} ${A.name}.`);
      log(46, 0, 'inizio', null, 'Riprende la partita: si gioca il secondo tempo.');
    }
    if (minute === 90 && extra === 1) {
      log(90, 0, 'recupero', null, `Sono previsti ${added2} ${added2 === 1 ? 'minuto' : 'minuti'} di recupero nel secondo tempo.`);
    }
    ticks.push(lab);

    // Ogni giocatore in campo accumula un minuto.
    for (const team of [H, A]) for (const p of team.pitch) team.ticks.set(p, (team.ticks.get(p) || 0) + 1);

    // Possesso: dipende dal centrocampo e dal fattore campo.
    const pHome = clamp(0.5 + (H.midfield + H.style.possession + homeAdvantage - A.midfield - A.style.possession) / 120, 0.3, 0.7);
    const attackingHome = rng() < pHome;
    const ATT = attackingHome ? H : A;
    const DEF = attackingHome ? A : H;
    possTicks[ATT.side] += 1;
    trail.push(ATT.side);

    // Azione offensiva in circa metà dei minuti.
    if (rng() < TUNING.attackChance + ATT.style.attackChance + DEF.style.exposure && ATT.pitch.length && DEF.pitch.length) {
      const side = ATT.side;
      const bonus = side === 'home' ? TUNING.homeShotBonus : 0;
      const ratio = clamp(0.5 + bonus + (ATT.attack + ATT.style.attack - DEF.defense - DEF.style.defense) / 80, 0.1, 0.9);
      if (rng() < TUNING.shotBase + TUNING.shotRatio * ratio) {
        stats[side].shots += 1;
        const shooter = scorerOf(ATT);
        if (rng() < TUNING.onTargetBase + TUNING.onTargetRatio * ratio) {
          stats[side].onTarget += 1;
          if (rng() < TUNING.goalBase + TUNING.goalRatio * ratio) {
            const assister = assisterOf(ATT, shooter);
            if (side === 'home') hg += 1; else ag += 1;
            goals[side].push({ name: shooter.name, minute, extra, assist: assister ? assister.name : null });
            goalsOf.set(shooter, (goalsOf.get(shooter) || 0) + 1);
            if (assister) assistsOf.set(assister, (assistsOf.get(assister) || 0) + 1);
            const assistText = assister ? `, assist di ${assister.name}` : '';
            log(minute, extra, 'gol', side, pick(TEXT.goal, rng)(shooter.name, ATT.name, assistText));
          } else if (rng() < 0.12) {
            // Il palo non conta come tiro in porta.
            stats[side].onTarget -= 1;
            log(minute, extra, 'palo', side, pick(TEXT.post, rng)(shooter.name, keeperOf(DEF).name));
          } else {
            log(minute, extra, 'parata', side, pick(TEXT.save, rng)(shooter.name, keeperOf(DEF).name, DEF.name));
          }
        } else if (rng() < 0.5) {
          log(minute, extra, 'tiro', side, pick(TEXT.off, rng)(scorerOf(ATT).name, ATT.name));
        }
      } else if (rng() < 0.3) {
        stats[side].corners += 1;
        log(minute, extra, 'angolo', side, pick(TEXT.corner, rng)(ATT.name));
      }
    }

    // Disciplina e infortuni, per squadra.
    for (const team of [H, A]) {
      if (rng() < TUNING.yellowPerMinute && team.pitch.length) {
        // Prima si ammonisce chi non è ancora ammonito: il secondo giallo è raro.
        const fresh = team.pitch.filter((x) => !team.yellow.has(x));
        const p = fresh.length && rng() < 0.9 ? pick(fresh, rng) : pick(team.pitch, rng);
        const times = (team.yellow.get(p) || 0) + 1;
        team.yellow.set(p, times);
        if (times === 1) {
          stats[team.side].yellow += 1;
          log(minute, extra, 'ammonizione', team.side, pick(TEXT.yellow, rng)(p.name, team.name));
        } else {
          // Secondo giallo: l'espulsione è automatica.
          stats[team.side].yellow += 1;
          stats[team.side].red += 1;
          log(minute, extra, 'ammonizione', team.side, `Secondo giallo per ${p.name}.`);
          team.pitch = team.pitch.filter((x) => x !== p);
          sentOff.add(p);
          Object.assign(team, withStaff(team, strengths(team.pitch)));
          log(minute, extra, 'espulsione', team.side, `${p.name} espulso! ${lineText(team)}`);
        }
      }
      if (rng() < TUNING.redPerMinute && team.pitch.length) {
        const p = pick(team.pitch, rng);
        stats[team.side].red += 1;
        team.pitch = team.pitch.filter((x) => x !== p);
        sentOff.add(p);
        Object.assign(team, withStaff(team, strengths(team.pitch)));
        log(minute, extra, 'espulsione', team.side, `Rosso diretto per ${p.name}: espulso! ${lineText(team)}`);
      }
      if (rng() < TUNING.injuryPerMinute && team.pitch.length) {
        const p = pick(team.pitch, rng);
        team.pitch = team.pitch.filter((x) => x !== p);
        log(minute, extra, 'infortunio', team.side, `${p.name} resta a terra: deve lasciare il campo.`);
        // Sostituzione obbligatoria se ci sono cambi e riserve dello stesso ruolo.
        const inn = pickSub(team, p);
        if (team.subsLeft > 0 && inn) {
          doSub(team, p, inn, minute, extra, 'sostituzione per infortunio');
        } else {
          Object.assign(team, withStaff(team, strengths(team.pitch)));
        }
      }
    }

    // Cambi: fino a tre per squadra, tra il 55' e l'80', con ruolo coerente.
    if (minute >= 55 && minute <= 80 && minute % 5 === 0 && extra === 0) {
      for (const team of [H, A]) {
        if (team.subsLeft > 0 && team.bench.length && team.pitch.length && rng() < TUNING.subChance) {
          const out = pickWeighted(outfield(team).length ? outfield(team) : team.pitch, rng, (x) => 101 - x.overall);
          const inn = pickSub(team, out);
          if (inn) doSub(team, out, inn, minute, extra, 'cambio');
        }
      }
    }

    // Pausa dopo il minuto 90 o dopo il recupero: nulla da fare.
  }

  function pickSub(team, out) {
    const sameRole = team.bench.filter((b) => b.role === out.role);
    const pool = sameRole.length ? sameRole : team.bench;
    if (!pool.length) return null;
    return pool.slice().sort((a, b) => b.overall - a.overall)[0];
  }

  function doSub(team, out, inn, minute, extra, kind) {
    team.bench = team.bench.filter((b) => b !== inn);
    team.pitch = [...team.pitch.filter((x) => x !== out), inn];
    team.entered.add(inn);
    team.subsLeft -= 1;
    stats[team.side].subs += 1;
    Object.assign(team, withStaff(team, strengths(team.pitch)));
    const text = kind === 'cambio'
      ? `Cambio per ${team.name}: entra ${inn.name}, esce ${out.name}.`
      : `${team.name}: ${out.name} esce per infortunio, entra ${inn.name}.`;
    log(minute, extra, 'sostituzione', team.side, text);
  }

  log(90, added2, 'fine', null, `Fine della partita: ${H.name} ${hg}-${ag} ${A.name}.`);

  // possTicks è calcolato da trail: il conteggio finale coincide con la traccia minuto per minuto.
  const total = possTicks.home + possTicks.away;
  const homePct = total ? Math.round((100 * possTicks.home) / total) : 50;
  stats.home.possession = homePct;
  stats.away.possession = 100 - homePct;

  // Pagelle: rendimento sul ruolo, gol, assist, cartellini, minuti giocati e clean sheet.
  const concededBy = { home: ag, away: hg };
  const rawRatings = [];
  for (const team of [H, A]) {
    for (const p of team.squadAll) {
      const played = team.ticks.get(p) || 0;
      if (!played) continue;
      const g = goalsOf.get(p) || 0;
      const a = assistsOf.get(p) || 0;
      const yc = team.yellow.get(p) || 0;
      const red = sentOff.has(p);
      const conceded = p.role === 'PO' || p.role === 'DF' ? concededBy[team.side] : 0;
      const cleanSheet = (p.role === 'PO' || p.role === 'DF') && conceded === 0 && played >= 60;
      const gBonus = p.role === 'AT' ? 0.9 : p.role === 'CC' ? 0.8 : p.role === 'DF' ? 0.7 : 0.6;
      let r = 6 + (p.overall - 62) / 25 + g * gBonus + a * 0.35 - yc * 0.3 - (red ? 1.5 : 0)
        + (cleanSheet ? 0.4 : 0) - conceded * 0.12 + (rng() - 0.5) * 0.9;
      if (played < 30) r -= 0.3;
      rawRatings.push({
        name: p.name, role: p.role, side: team.side, rating: clamp(r, 3, 10),
        goals: g, assists: a, yellow: yc, red: red ? 1 : 0, played,
        starter: team.startSet.has(p),
      });
    }
  }
  const ratings = rawRatings.map((x) => ({ ...x, rating: Math.round(x.rating * 10) / 10 }));
  const best = ratings.reduce((b, x) => (!b || x.rating > b.rating ? x : b), null);
  if (best) best.motm = true;

  return { ticks, trail, events, hg, ag, goals, stats, ratings };
}
