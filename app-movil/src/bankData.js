// Datos derivados para las pantallas de detalle (todo ficticio y determinista:
// el mismo movimiento siempre muestra la misma hora, referencia, cuenta...).

// Ícono según la categoría del movimiento.
export const CATEGORY_ICON = {
  Compras: 'cart', Ingreso: 'salary', Suscripciones: 'tv', Transferencia: 'transfer',
  Combustible: 'fuel', Salud: 'health', 'Pago Móvil': 'phone', Servicios: 'receipt',
  Préstamo: 'loan', Tarjeta: 'card', Aporte: 'coop', Ahorro: 'gift',
};

// Cuenta desde la que salió (o a la que entró) cada movimiento.
function accountIdFor(m) {
  if (m.account) return m.account;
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
  Aporte: 'Débito automático mensual',
  Ahorro: 'Débito automático mensual',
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

// Aplica un pago al perfil en el teléfono (misma lógica que el servidor).
// tx = { amount, desc, category, account?, debt_id? }. Devuelve un perfil nuevo.
export function applyTxLocal(profile, tx) {
  const p = JSON.parse(JSON.stringify(profile));
  const amount = Math.round(tx.amount * 100) / 100;
  const acc = p.accounts.find((a) => a.id === (tx.account || 'acc_ahorro')) || p.accounts[0];
  acc.balance = Math.round((acc.balance - amount) * 100) / 100;
  const debt = tx.debt_id ? (p.debts || []).find((d) => d.id === tx.debt_id) : null;
  if (debt) {
    debt.balance = Math.min(0, Math.round((debt.balance + amount) * 100) / 100);
    if (debt.kind === 'credit') {
      debt.available = Math.round((debt.limit + debt.balance) * 100) / 100;
      debt.min_payment = debt.balance < 0 ? Math.max(25, Math.round(-debt.balance * 3) / 100) : 0;
    } else if (amount >= debt.monthly_payment - 0.005) {
      debt.paid_installments = Math.min(debt.term_months, debt.paid_installments + 1);
      const [y, m, d] = debt.next_due.split('-').map(Number);
      const ny = m === 12 ? y + 1 : y;
      const nm = m === 12 ? 1 : m + 1;
      debt.next_due = `${ny}-${String(nm).padStart(2, '0')}-${String(Math.min(d, 28)).padStart(2, '0')}`;
    }
  }
  const now = new Date(Date.now() - 5 * 3600 * 1000); // hora de Panamá
  const id = Math.max(0, ...p.movements.map((m) => m.id || 0)) + 1;
  p.movements = [{
    id, desc: tx.desc, date: now.toISOString().slice(0, 10), amount: -amount,
    currency: 'PAB', category: tx.category, account: acc.id, sent: true,
  }, ...p.movements];
  return p;
}

// Aplica una recarga de saldo (ingreso) al perfil en el teléfono. Suma al saldo
// y registra el movimiento, igual que el servidor. dep = { amount, account?, desc? }.
export function applyDepositLocal(profile, dep) {
  const p = JSON.parse(JSON.stringify(profile));
  const amount = Math.round(dep.amount * 100) / 100;
  const acc = p.accounts.find((a) => a.id === (dep.account || 'acc_ahorro')) || p.accounts[0];
  acc.balance = Math.round((acc.balance + amount) * 100) / 100;
  const now = new Date(Date.now() - 5 * 3600 * 1000); // hora de Panamá
  const id = Math.max(0, ...p.movements.map((m) => m.id || 0)) + 1;
  p.movements = [{
    id, desc: dep.desc || 'Recarga de saldo', date: now.toISOString().slice(0, 10),
    amount, currency: 'PAB', category: 'Ingreso', account: acc.id,
  }, ...p.movements];
  return p;
}

// Límites de Pago Móvil (iguales a los del servidor).
export const PAGO_MOVIL_MAX_TX = 500;
export const PAGO_MOVIL_DAILY = 500;

// Lo enviado hoy por Pago Móvil desde la app (hora de Panamá).
export function pagoMovilUsedToday(profile) {
  const hoy = new Date(Date.now() - 5 * 3600 * 1000).toISOString().slice(0, 10);
  const sum = (profile.movements || [])
    .filter((m) => m.sent && m.category === 'Pago Móvil' && m.date === hoy)
    .reduce((t, m) => t - m.amount, 0);
  return Math.round(sum * 100) / 100;
}
