// Formazione e stile di gioco scelti dall'utente. Funzioni pure, senza dipendenze dal motore.
// Modulo 1-4-4-2: 1 portiere, 4 difensori, 4 centrocampisti, 2 attaccanti.

export const SLOTS = { PO: 1, DF: 4, CC: 4, AT: 2 };
export const ROLE_LABEL = { PO: 'Portiere', DF: 'Difensore', CC: 'Centrocampista', AT: 'Attaccante' };
export const ROLE_PLURAL = { PO: 'portieri', DF: 'difensori', CC: 'centrocampisti', AT: 'attaccanti' };
export const ROLE_SINGULAR = { PO: 'portiere', DF: 'difensore', CC: 'centrocampista', AT: 'attaccante' };
export const MAX_BENCH = 7;
export const OUT_OF_ROLE_FACTOR = 0.8; // valutazione effettiva di un giocatore fuori ruolo

// Stili di gioco: effetti piccoli e misurabili. Il motore li applica in match.js.
// attackChance: variazione della frequenza delle proprie azioni offensive.
// exposure: variazione della frequenza con cui gli avversari attaccano (il costo difensivo dello stile).
export const STYLES = {
  equilibrato: { label: 'Equilibrato', attack: 0, defense: 0, attackChance: 0, exposure: 0, possession: 0 },
  offensivo: { label: 'Offensivo', attack: 3, defense: -5, attackChance: 0.02, exposure: 0.04, possession: 2 },
  difensivo: { label: 'Difensivo', attack: -3, defense: 5, attackChance: -0.02, exposure: -0.05, possession: -2 },
};

const byOverall = (a, b) => b.overall - a.overall;

// Formazione automatica: la stessa che il motore usa per le squadre senza scelte dell'utente.
export function defaultTactics(squad) {
  const pick = (role, n) => squad.filter((p) => p.role === role).sort(byOverall).slice(0, n);
  const starters = [...pick('PO', 1), ...pick('DF', 4), ...pick('CC', 4), ...pick('AT', 2)];
  const used = new Set(starters.map((p) => p.id));
  const bench = squad.filter((p) => !used.has(p.id)).sort(byOverall).slice(0, MAX_BENCH);
  return { starters: starters.map((p) => p.id), bench: bench.map((p) => p.id), style: 'equilibrato' };
}

// Controllo di una formazione: restituisce il motivo del rifiuto, oppure null se è valida.
export function tacticsProblem(squad, t) {
  if (!t || typeof t !== 'object' || Array.isArray(t)) return 'formazione non valida';
  const ids = new Set(squad.map((p) => p.id));
  if (!Array.isArray(t.starters) || t.starters.length !== 11) return 'servono esattamente 11 titolari';
  if (new Set(t.starters).size !== 11 || t.starters.some((id) => !ids.has(id))) return 'titolari duplicati o non in rosa';
  if (!Array.isArray(t.bench) || t.bench.length > MAX_BENCH) return `la panchina ha al massimo ${MAX_BENCH} giocatori`;
  if (new Set(t.bench).size !== t.bench.length || t.bench.some((id) => !ids.has(id))) return 'riserve duplicate o non in rosa';
  if (t.bench.some((id) => t.starters.includes(id))) return 'un giocatore non può essere titolare e riserva';
  if (typeof t.style !== 'string' || !Object.prototype.hasOwnProperty.call(STYLES, t.style)) return 'stile di gioco non valido';
  if (!squad.some((p) => p.role === 'PO' && t.starters.includes(p.id))) return 'serve un portiere titolare';
  return null;
}

// Giocatori titolari e riserve nell'ordine della formazione. Null se la formazione non è valida.
export function lineupFromTactics(squad, t) {
  if (tacticsProblem(squad, t)) return null;
  const byId = new Map(squad.map((p) => [p.id, p]));
  return {
    starters: t.starters.map((id) => byId.get(id)),
    bench: t.bench.map((id) => byId.get(id)).sort(byOverall),
  };
}

// Avvisi sulla formazione scelta: ruoli mancanti, portiere di riserva, panchina incompleta.
export function tacticWarnings(squad, t) {
  const warnings = [];
  const byId = new Map(squad.map((p) => [p.id, p]));
  const starters = t.starters.map((id) => byId.get(id)).filter(Boolean);
  for (const role of Object.keys(SLOTS)) {
    const natural = starters.filter((p) => p.role === role).length;
    const missing = SLOTS[role] - natural;
    if (missing > 0) {
      warnings.push(missing > 1
        ? `${missing} ${ROLE_PLURAL[role]} in meno: verranno coperti da giocatori fuori ruolo (valutazione ridotta del 20%).`
        : `1 ${ROLE_SINGULAR[role]} in meno: verrà coperto da un giocatore fuori ruolo (valutazione ridotta del 20%).`);
    }
  }
  const benchGk = t.bench.some((id) => byId.get(id)?.role === 'PO');
  if (!benchGk) warnings.push('Nessun portiere di riserva in panchina.');
  if (t.bench.length < 3) warnings.push('Panchina corta: meno di tre riserve.');
  return warnings;
}
