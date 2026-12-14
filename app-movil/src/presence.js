import { Platform } from 'react-native';
import { SERVER_URL } from './config';

// Monitor en vivo del panel: la app avisa cada 20 s que sigue abierta.
// Solo se envía un id aleatorio de la visita y si hay sesión iniciada (sin datos personales).
const sid = 'v' + Array.from({ length: 24 }, () => Math.floor(Math.random() * 36).toString(36)).join('');
let logged = false;
let timer = null;

function send(bye = false) {
  const body = JSON.stringify({ sid, logged, bye, app: Platform.OS === 'web' ? 'web' : Platform.OS });
  const url = `${SERVER_URL}/presence`;
  try {
    if (bye && Platform.OS === 'web' && navigator.sendBeacon) {
      navigator.sendBeacon(url, new Blob([body], { type: 'text/plain' }));
      return;
    }
    fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: bye }).catch(() => {});
  } catch (e) { /* sin conexión: no importa */ }
}

export function setPresenceLogged(v) {
  if (logged !== !!v) { logged = !!v; send(); }
}

export function startPresence() {
  if (timer) return;
  send();
  timer = setInterval(() => {
    if (Platform.OS === 'web' && document.visibilityState === 'hidden') return;
    send();
  }, 20000);
  if (Platform.OS === 'web') {
    window.addEventListener('pagehide', () => send(true));
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') send(); });
  }
}
