// Temporadas especiales de la app.
// El modo navideno se activa solo durante diciembre (y los primeros dias de enero,
// como hacen los bancos). Para probarlo fuera de fecha, cambia FORCE a true;
// para apagarlo siempre, a false. Con null decide la fecha.
const FORCE = null;

export function isChristmas(date = new Date()) {
  if (FORCE !== null) return FORCE;
  const m = date.getMonth(); // 0 = enero, 11 = diciembre
  const d = date.getDate();
  return m === 11 || (m === 0 && d <= 6);
}

// Colores de temporada (contraste verificado sobre blanco y sobre el verde).
export const xmas = {
  red: '#b91c1c',      // rojo navideno (texto blanco encima: 6.5:1)
  redDark: '#7f1d1d',
  gold: '#facc15',     // dorado sobre rojo/verde oscuro
  snow: '#ffffff',
};

export function seasonGreeting(date = new Date()) {
  const m = date.getMonth();
  if (m === 0) return 'Feliz Año Nuevo';
  return 'Felices fiestas';
}
