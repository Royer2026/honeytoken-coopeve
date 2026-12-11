// Paleta y estilos base de la banca Coopeve (identidad verde y blanco)
export const colors = {
  primary: '#0e7a3a',       // verde banca
  primaryDark: '#0a5c2c',   // verde oscuro (encabezados/degradados)
  accent: '#22c55e',        // verde claro de acento
  bg: '#eef4f0',            // fondo blanco verdoso muy suave
  card: '#ffffff',
  text: '#0f172a',
  muted: '#475569',        // gris de texto secundario (contraste >= 4.5:1 sobre fondo y tarjetas)
  placeholder: '#64748b',  // texto de ayuda en campos (antes #94a3b8, contraste insuficiente)
  border: '#e2e8f0',
  // Tonos suaves derivados del verde (textos y cajas sobre el primary)
  onPrimarySoft: '#e3f5ea', // subtitulos claros sobre fondo verde (contraste 4.8:1)
  onPrimaryFaint: '#d6efdf',// textos pequenos sobre fondo verde
  softTint: '#e3f5ea',      // cajas/iconos con tinte verde claro
  green: '#15803d',         // verde de montos positivos (antes #16a34a: 3.3:1, ahora 5:1)
  greenSoft: '#dcfce7',
  red: '#dc2626',
  redSoft: '#fee2e2',
  gold: '#d4af37',
  chip: '#f1f5f9',
  slate: '#1e293b',
};

export const shadow = {
  shadowColor: '#0f172a',
  shadowOffset: { width: 0, height: 4 },
  shadowOpacity: 0.08,
  shadowRadius: 10,
  elevation: 4,
};

export const shadowSoft = {
  shadowColor: '#0f172a',
  shadowOffset: { width: 0, height: 2 },
  shadowOpacity: 0.05,
  shadowRadius: 6,
  elevation: 2,
};

// Tamanos de icono consistentes (design tokens)
export const iconSize = { sm: 16, md: 20, lg: 24 };

// Area tactil minima recomendada (44pt iOS / 48dp Android)
export const touchMin = 44;
