import { Platform } from 'react-native';
import { chatFetch } from './api';

// Id de la conversación de soporte de cada cliente (aleatorio y difícil de adivinar).
// En la web se recuerda en el navegador; en el teléfono, mientras la app esté abierta.
const mem = {};
const web = () => Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage;

function store(key, value) {
  mem[key] = value;
  try { if (web()) window.localStorage.setItem(key, String(value)); } catch (e) { /* sin almacenamiento */ }
}
function load(key) {
  if (mem[key] != null) return mem[key];
  try { if (web()) return window.localStorage.getItem(key); } catch (e) { /* sin almacenamiento */ }
  return null;
}

function randomId() {
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(bytes);
  else for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  return 'c' + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

const keyFor = (profile) => (profile.email || profile.fullName || 'cliente').toLowerCase();

export function chatId(profile) {
  const k = 'coopeve_chat_' + keyFor(profile);
  let id = load(k);
  if (!id) { id = randomId(); store(k, id); }
  return id;
}

// Último mensaje del asesor que el cliente ya vio.
export const seenId = (profile) => Number(load('coopeve_chat_visto_' + keyFor(profile)) || 0);
export const markSeen = (profile, id) => store('coopeve_chat_visto_' + keyFor(profile), id);

// Respuestas del asesor que el cliente aún no ha leído (para la campana de Inicio).
export async function unreadAdvisor(profile) {
  try {
    const msgs = await chatFetch(chatId(profile), seenId(profile));
    return msgs.filter((m) => m.sender === 'asesor');
  } catch (e) {
    return [];
  }
}
