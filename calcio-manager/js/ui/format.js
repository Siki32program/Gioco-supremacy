// Formattazione in italiano: date, ruoli, numeri. Funzioni pure.
export const ROLE_NAMES = { PO: 'Portiere', DF: 'Difensore', CC: 'Centrocampista', AT: 'Attaccante' };
export const ROLE_SHORT = { PO: 'Por', DF: 'Dif', CC: 'Cen', AT: 'Att' };
const ROLE_ORDER = { PO: 0, DF: 1, CC: 2, AT: 3 };
export const roleOrder = (role) => ROLE_ORDER[role] ?? 9;

// "2026-10-10" -> "sab 10 ott 2026" (la data è intesa nel fuso UTC: nessuno slittamento).
export function fmtDate(iso) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso || '';
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('it-IT', {
    weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
  });
}

// Data e ora del salvataggio, in ora locale.
export function fmtDateTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('it-IT', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function plural(n, one, many) {
  return `${n} ${n === 1 ? one : many}`;
}

// Minuto con eventuali minuti di recupero: "45+2'".
export function fmtMinute(label) {
  return `${label.replace('+', '+')}'`;
}
