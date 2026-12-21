/* Atlante del Potere — utilità condivise */
(function (root) {
  'use strict';
  const AP = root.AP = root.AP || {};

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function round(v, d) { const p = Math.pow(10, d || 0); return Math.round(v * p) / p; }
  function sum(arr) { let s = 0; for (let i = 0; i < arr.length; i++) s += arr[i]; return s; }
  function avg(arr) { return arr.length ? sum(arr) / arr.length : 0; }

  // formato italiano
  const nf = {};
  function nfmt(v, d) {
    if (v === null || v === undefined || isNaN(v)) return '—';
    d = d === undefined ? 1 : d;
    const k = 'n' + d;
    if (!nf[k]) nf[k] = new Intl.NumberFormat('it-IT', { minimumFractionDigits: d, maximumFractionDigits: d });
    return nf[k].format(v);
  }
  function pct(v, d) { return nfmt(v, d === undefined ? 1 : d) + '%'; }
  function money(v) { // v in millions USD (0.001 = 1000 $)
    if (Math.abs(v) >= 1e6) return nfmt(v / 1e6, 2) + ' T$';
    if (Math.abs(v) >= 1e3) return nfmt(v / 1e3, 2) + ' Mld$';
    if (Math.abs(v) >= 1) return nfmt(v, 1) + ' Mln$';
    return nfmt(v * 1000, 0) + ' k$';
  }
  function moneyShort(v) { // billions USD
    if (Math.abs(v) >= 1000) return nfmt(v / 1000, 1) + ' T$';
    return nfmt(v, 1) + ' Mld$';
  }
  function signed(v, d) { const s = v > 0 ? '+' : ''; return s + nfmt(v, d === undefined ? 1 : d); }
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }

  const MESI = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
  const MESI_LUNGHI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];

  function daysInMonth(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); } // m 1..12
  function dayNumber(y, m, d) { return Math.floor(Date.UTC(y, m - 1, d) / 86400000); }
  function fromDayNumber(n) { const dt = new Date(n * 86400000); return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() }; }
  function addDays(date, n) { const r = fromDayNumber(dayNumber(date.y, date.m, date.d) + n); return r; }
  function dateStr(date) { return pad2(date.d) + ' ' + MESI[date.m - 1] + ' ' + date.y; }
  function dateLong(date) { return date.d + ' ' + MESI_LUNGHI[date.m - 1] + ' ' + date.y; }
  function dateShort(date) { return MESI[date.m - 1] + ' ' + date.y; }
  function isoDate(date) { return date.y + '-' + pad2(date.m) + '-' + pad2(date.d); }
  function parseIso(s) { const p = s.split('-').map(Number); return { y: p[0], m: p[1], d: p[2] }; }
  function dayOfYear(date) { return dayNumber(date.y, date.m, date.d) - dayNumber(date.y, 1, 1); }
  function daysBetween(a, b) { return dayNumber(b.y, b.m, b.d) - dayNumber(a.y, a.m, a.d); }

  // RNG deterministico (mulberry32) serializzabile tramite stato numerico
  function Rng(seed) {
    this.s = (seed >>> 0) || 1;
  }
  Rng.prototype.next = function () {
    let t = this.s = (this.s + 0x6D2B79F5) >>> 0;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  Rng.prototype.range = function (a, b) { return a + (b - a) * this.next(); };
  Rng.prototype.int = function (a, b) { return Math.floor(this.range(a, b + 1)); };
  Rng.prototype.chance = function (p) { return this.next() < p; };
  Rng.prototype.pick = function (arr) { return arr[Math.floor(this.next() * arr.length)]; };
  Rng.prototype.gauss = function () { // ~N(0,1)
    let u = 0, v = 0;
    while (u === 0) u = this.next();
    while (v === 0) v = this.next();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
  Rng.prototype.fork = function (tag) {
    // genera un figlio deterministico e indipendente
    let h = (this.s ^ 0x9E3779B9) >>> 0;
    const str = String(tag);
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return new Rng(h);
  };

  function hashStr(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  function uid(prefix) { uid._n = (uid._n || 0) + 1; return prefix + uid._n; }

  // barra colorata 0..100
  function tone(v, good, bad) { return v >= good ? 'good' : (v <= bad ? 'bad' : 'mid'); }

  AP.util = { clamp, lerp, round, sum, avg, nfmt, pct, money, moneyShort, signed, pad2, MESI, MESI_LUNGHI, daysInMonth, dayNumber, fromDayNumber, addDays, dateStr, dateLong, dateShort, isoDate, parseIso, dayOfYear, daysBetween, Rng, hashStr, uid, tone };
})(typeof window !== 'undefined' ? window : globalThis);
