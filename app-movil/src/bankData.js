// Datos derivados para las pantallas de detalle (todo ficticio y determinista:
// el mismo movimiento siempre muestra la misma hora, referencia, cuenta...).

// Ícono según la categoría del movimiento.
export const CATEGORY_ICON = {
  Compras: 'cart', Ingreso: 'salary', Suscripciones: 'tv', Transferencia: 'transfer',
  Combustible: 'fuel', Salud: 'health', 'Pago Móvil': 'phone', Servicios: 'receipt',
  Préstamo: 'loan', Tarjeta: 'card',
};

// Cuenta desde la que salió (o a la que entró) cada movimiento.
function accountIdFor(m) {
  if (m.account) return m.account;
  if (m.currency === 'USD') return 'acc_dolares';
  if (['Ingreso', 'Compras', 'Salud'].includes(m.category)) return 'acc_ahorro';
  return 'acc_corriente';
}

const METHOD = {
  Compras: 'Tarjeta de débito Coopeve Clásica',
  Salud: 'Tarjeta de débito Coopeve Clásica',
  Combustible: 'Tarjeta de crédito Coopeve Oro',
  Suscripciones: 'Cargo recurrente en línea',
  Transferencia: 'Transferencia a otro banco (ACH)',
  'Pago Móvil': 'Pago Móvil Coopeve',
  Ingreso: 'Depósito / acreditación',
  Servicios: 'Pago de servicios',
  Préstamo: 'Débito a cuenta de ahorros',
  Tarjeta: 'Pago desde Banca en Línea',
};

const LOCATION = {
  Compras: 'Vía España, Ciudad de Panamá',
  Combustible: 'Av. Ricardo J. Alfaro, Panamá',
  Salud: 'Calle 50, Ciudad de Panamá',
  Suscripciones: 'Compra por internet',
  Ingreso: 'Sucursal Coopeve Casa Matriz',
};

function seed(n) {
  let x = (Number(n) || 1) * 9301 + 49297;
  return () => { x = (x * 9301 + 49297) % 233280; return x / 233280; };
}

export function enrichMovement(m, profile) {
  const r = seed(m.id);
  const accId = accountIdFor(m);
  const account = (profile.accounts || []).find((a) => a.id === accId) || profile.accounts[0];
  const hh = String(7 + Math.floor(r() * 13)).padStart(2, '0');
  const mm = String(Math.floor(r() * 60)).padStart(2, '0');
  const ref = 'REF-' + Math.floor(r() * 0xffffffff).toString(16).toUpperCase().padStart(8, '0');
  const auth = String(Math.floor(r() * 900000) + 100000);
  return {
    ...m,
    account,
    time: `${hh}:${mm}`,
    ref,
    auth,
    method: m.method || METHOD[m.category] || 'Banca en Línea',
    location: m.location || LOCATION[m.category] || 'Banca en Línea Coopeve',
    status: 'Completado',
    icon: CATEGORY_ICON[m.category] || (m.amount < 0 ? 'arrowDown' : 'arrowUp'),
  };
}

export function enrichAll(profile) {
  return (profile.movements || []).map((m) => enrichMovement(m, profile));
}

// Número corto de la cuenta para listas: "Ahorros ••4821"
export function shortAccount(acc) {
  if (!acc) return '';
  const last4 = (acc.number || '').replace(/\D/g, '').slice(-4);
  const name = acc.type.replace('Cuenta de ', '').replace('Cuenta en ', '').replace('Cuenta ', '');
  return `${name} ••${last4}`;
}

// Número completo (ficticio) de una tarjeta. El servidor manda "4521 **** **** 7788":
// se completan los 8 dígitos del medio de forma fija para cada tarjeta.
export function fullCardNumber(card) {
  const digits = (card.number || '').replace(/\D/g, '');
  if (digits.length >= 16) return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
  const first = digits.slice(0, 4).padEnd(4, '0');
  const last = digits.slice(-4);
  const r = seed(parseInt(last, 10) + first.length * 7);
  let middle = '';
  for (let i = 0; i < 8; i += 1) middle += Math.floor(r() * 10);
  return `${first} ${middle.slice(0, 4)} ${middle.slice(4)} ${last}`;
}

export function cardCvv(card) {
  const r = seed(parseInt((card.number || '').replace(/\D/g, '').slice(-4) || '1', 10) + 3);
  return String(Math.floor(r() * 900) + 100);
}
