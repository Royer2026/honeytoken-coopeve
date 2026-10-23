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

// Fecha legible: 2026-10-21 -> 21 oct 2026
export function formatDate(iso) {
  try {
    const meses = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
    const [y, m, d] = iso.split('-');
    return `${d} ${meses[parseInt(m, 10) - 1]} ${y}`;
  } catch (e) {
    return iso;
  }
}
