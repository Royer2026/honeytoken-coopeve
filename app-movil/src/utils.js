// Formatea dinero estilo Panama: B/.1,250,000.00  /  $2,430.75
// (coma para los miles, punto para los decimales; moneda por defecto PAB).
export function formatMoney(amount, currency = 'PAB') {
  const symbol = currency === 'USD' ? '$' : 'B/.';
  const fixed = Math.abs(Number(amount) || 0).toFixed(2);
  const [intPart, dec] = fixed.split('.');
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const sign = amount < 0 ? '-' : '';
  return `${sign}${symbol}${grouped}.${dec}`;
}

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

// Fecha legible: 2026-10-21 -> 21 oct 2026
export function formatDate(iso) {
  try {
    const [y, m, d] = iso.split('-');
    return `${d} ${MESES[parseInt(m, 10) - 1]} ${y}`;
  } catch (e) {
    return iso;
  }
}

// Convierte una fecha ISO a dias de diferencia con hoy (0 = hoy, 1 = ayer...).
function daysAgo(iso) {
  try {
    const [y, m, d] = iso.split('-').map((n) => parseInt(n, 10));
    const then = new Date(y, m - 1, d);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    then.setHours(0, 0, 0, 0);
    return Math.round((today - then) / 86400000);
  } catch (e) {
    return null;
  }
}

// Fecha relativa amigable: "Hoy", "Ayer", "Hace 3 dias", o la fecha larga.
export function relativeDate(iso) {
  const n = daysAgo(iso);
  if (n === null) return iso;
  if (n <= 0) return 'Hoy';
  if (n === 1) return 'Ayer';
  if (n < 7) return `Hace ${n} dias`;
  return formatDate(iso);
}

// Etiqueta de grupo para la lista de movimientos.
export function dateGroup(iso) {
  const n = daysAgo(iso);
  if (n === null) return 'Anteriores';
  if (n <= 0) return 'Hoy';
  if (n === 1) return 'Ayer';
  if (n < 7) return 'Esta semana';
  if (n < 31) return 'Este mes';
  return 'Anteriores';
}

// Saludo segun la hora del dispositivo.
export function greeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Buenos dias';
  if (h < 19) return 'Buenas tardes';
  return 'Buenas noches';
}

// Hora actual formateada: 14:35
export function nowTime() {
  const d = new Date();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

// Fecha + hora de un comprobante: 10 nov 2026, 14:35
export function receiptStamp() {
  const d = new Date();
  return `${d.getDate()} ${MESES[d.getMonth()]} ${d.getFullYear()}, ${nowTime()}`;
}

// Numero de referencia aleatorio tipo banca: REF-8F3A21C9
export function refNumber() {
  const s = Math.random().toString(16).slice(2, 10).toUpperCase();
  return `REF-${s}`;
}

// Oculta un numero: "04-01 **** **** 4821" -> "•••• •••• 4821"
export function maskNumber(num) {
  if (!num) return '';
  const digits = num.replace(/[^\d]/g, '');
  const last4 = digits.slice(-4);
  return `•••• •••• •••• ${last4}`;
}

// Monto "progresivo" como en las apps de pago: cada dígito entra por la derecha
// y se ve siempre con centavos. 2 -> 0.02, 23 -> 0.23, 2345 -> 23.45.
export function centsInput(text) {
  const digits = String(text || '').replace(/\D/g, '').replace(/^0+/, '').slice(0, 8);
  if (!digits) return '';
  const p = digits.padStart(3, '0');
  return `${p.slice(0, -2)}.${p.slice(-2)}`;
}
