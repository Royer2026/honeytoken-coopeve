import { Platform } from 'react-native';
import { WEB_URL } from './config';

// Enlace de cobro de Pago Móvil.
//   https://coopeve-web.onrender.com/?c=cobro&n=Nombre&t=63824449&m=20
// Quien lo abre (o escanea el QR) entra a la app, inicia sesión y llega a
// Pago Móvil con el destinatario y el monto ya puestos.

const KEY = 'coopeve_cobro';

// Celular del cliente: el registrado o, si no tiene, uno fijo derivado del nombre.
export function clientPhone(profile) {
  const p = String(profile.phone || '').replace(/\D/g, '');
  if (/^6\d{7}$/.test(p)) return p;
  let h = 7;
  for (const ch of String(profile.fullName || 'cliente')) h = (h * 31 + ch.charCodeAt(0)) % 10000000;
  return '6' + String(h).padStart(7, '0');
}

export const prettyPhone = (p) => (p.length > 4 ? `${p.slice(0, 4)}-${p.slice(4, 8)}` : p);
export const maskPhone = (p) => `${p.slice(0, 1)}•••-••${p.slice(-2)}`;

export function cobroUrl(profile, amount) {
  const q = new URLSearchParams({ c: 'cobro', n: profile.fullName, t: clientPhone(profile) });
  if (amount > 0) q.set('m', amount.toFixed(2));
  return `${WEB_URL}/?${q.toString()}`;
}

function parse(search) {
  const q = new URLSearchParams(search);
  const phone = (q.get('t') || '').replace(/\D/g, '');
  if (!/^6\d{7}$/.test(phone)) return null;
  const name = (q.get('n') || '').replace(/[<>]/g, '').slice(0, 60).trim();
  const m = parseFloat(q.get('m'));
  return { name, phone, amount: m > 0 && m <= 500 ? m.toFixed(2) : '' };
}

// Cobro pendiente que llegó por el enlace o el QR (solo en la web).
export function readPendingCobro() {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  try {
    const fromUrl = parse(window.location.search);
    if (fromUrl) {
      window.sessionStorage.setItem(KEY, JSON.stringify(fromUrl));
      // Se limpia la dirección para que el cobro no se repita al recargar.
      const u = new URL(window.location.href);
      ['n', 't', 'm'].forEach((k) => u.searchParams.delete(k));
      window.history.replaceState(window.history.state, '', u.toString());
      return fromUrl;
    }
    const saved = window.sessionStorage.getItem(KEY);
    return saved ? JSON.parse(saved) : null;
  } catch (e) {
    return null;
  }
}

export function clearPendingCobro() {
  try { if (typeof window !== 'undefined') window.sessionStorage.removeItem(KEY); } catch (e) { /* nada */ }
}
