// Generatore di numeri pseudo-casuali con seme (mulberry32).
// Con lo stesso seme la sequenza è sempre uguale: utile per test e salvataggi riproducibili.
export function makeRng(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Combina più valori (testo o numeri) in un seme stabile a 32 bit.
// Serve a dare a ogni partita un seme diverso ma sempre uguale per la stessa carriera.
export function hashSeed(...parts) {
  let h = 2166136261;
  for (const part of parts) {
    const s = String(part);
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    h ^= 0x1f;
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}
