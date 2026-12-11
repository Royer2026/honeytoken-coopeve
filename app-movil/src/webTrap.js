import { Platform } from 'react-native';

// Rutas trampa de la PAGINA web (coopeve-web.onrender.com/admin, etc.).
// Render envia cualquier ruta a la app; aqui detectamos las "prohibidas",
// avisamos al servidor y mostramos una pantalla de acceso restringido.
// Las mismas rutas aparecen en public/robots.txt para atraer curiosos.
export const WEB_TRAP_PATHS = [
  '/admin',
  '/administrador',
  '/administrator',
  '/backup',
  '/ach-interno',
  '/intranet',
  '/wp-admin',
  '/phpmyadmin',
];

// Devuelve la ruta trampa visitada (ej. "/admin") o null.
export function currentTrapPath() {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  const path = (window.location.pathname || '/').toLowerCase().replace(/\/+$/, '') || '/';
  return WEB_TRAP_PATHS.find((p) => path === p || path.startsWith(p + '/')) || null;
}
