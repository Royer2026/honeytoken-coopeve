import * as Location from 'expo-location';
import * as Device from 'expo-device';
import { SERVER_URL, HONEYTOKEN_ID } from './config';
import { CHANNEL } from './channel';
import { Dimensions, PixelRatio } from 'react-native';

// Hora en que se abrió la app: así se mide cuánto tiempo pasó el visitante
// antes de tocar el señuelo (un atacante suele ir directo; un cliente, no).
const APP_START = Date.now();

// Huella extra del cliente: idioma, pantalla, tiempo en la app y página de origen.
function clientFingerprint() {
  const nav = typeof navigator !== 'undefined' ? navigator : {};
  let lang = null;
  try { lang = nav.language || Intl.DateTimeFormat().resolvedOptions().locale || null; } catch (e) { /* sin Intl */ }
  let screen = null;
  try {
    const { width, height } = Dimensions.get('screen');
    const r = PixelRatio.get() || 1;
    screen = `${Math.round(width * r)}x${Math.round(height * r)}`;
  } catch (e) { /* sin pantalla */ }
  const ref = typeof document !== 'undefined' && document.referrer ? document.referrer.slice(0, 200) : null;
  return {
    client_lang: lang ? String(lang).slice(0, 40) : null,
    screen,
    dwell_secs: Math.round((Date.now() - APP_START) / 1000),
    referrer: ref,
  };
}

const COMMON_HEADERS = {
  'Content-Type': 'application/json',
  'ngrok-skip-browser-warning': 'true',
};

// "Despierta" al servidor (Render gratis se duerme) apenas se abre el login,
// para que cuando la persona pulse Ingresar ya este listo.
export function warmUp() {
  fetch(`${SERVER_URL}/`, { headers: COMMON_HEADERS }).catch(() => {});
}

// Login real contra el servidor. Devuelve el perfil o lanza error.
export async function login(username, password) {
  let res;
  try {
    res = await fetch(`${SERVER_URL}/login`, {
      method: 'POST',
      headers: COMMON_HEADERS,
      body: JSON.stringify({ username, password }),
    });
  } catch (e) {
    throw new Error('No se pudo conectar con el servidor. Revise su conexión.');
  }
  if (res.status === 401) throw new Error('Usuario o contraseña incorrectos.');
  if (res.status === 403) {
    // Cuenta suspendida por seguridad: se muestra el mensaje del servidor.
    let detail = 'Su cuenta fue suspendida por seguridad. Comuníquese con el soporte técnico de Coopeve.';
    try { detail = (await res.json()).detail || detail; } catch (e) { /* sin cuerpo */ }
    throw new Error(detail);
  }
  if (!res.ok) throw new Error(`Error del servidor (${res.status}).`);
  const data = await res.json();
  return data.profile;
}

// Registra un usuario nuevo (con su correo) y hace auto-login.
export async function register(fullName, email, username, password, phone, security) {
  let res;
  try {
    res = await fetch(`${SERVER_URL}/register`, {
      method: 'POST',
      headers: COMMON_HEADERS,
      body: JSON.stringify({ full_name: fullName, email, username, password, phone: phone || null, security: security || null }),
    });
  } catch (e) {
    throw new Error('No se pudo conectar con el servidor. Revise su conexion.');
  }
  if (res.status === 409) throw new Error('Ese usuario ya existe. Elige otro.');
  if (res.status === 400) {
    let detail = 'Faltan datos obligatorios.';
    try { detail = (await res.json()).detail || detail; } catch (e) { /* sin cuerpo */ }
    throw new Error(detail);
  }
  if (!res.ok) throw new Error(`Error del servidor (${res.status}).`);
  const data = await res.json();
  return data.profile;
}

// Guarda un pago en el servidor (descuenta del saldo). Devuelve el perfil actualizado.
export async function postTx(session, tx) {
  const res = await fetch(`${SERVER_URL}/tx`, {
    method: 'POST',
    headers: { ...COMMON_HEADERS, Authorization: `Bearer ${session}` },
    body: JSON.stringify(tx),
  });
  let data = {};
  try { data = await res.json(); } catch (e) { /* sin cuerpo */ }
  if (!res.ok) throw new Error(data.detail || `Error del servidor (${res.status}).`);
  return data.profile;
}

// Recarga de saldo (simulación): acredita una cuenta en el servidor.
export async function postDeposit(session, dep) {
  const res = await fetch(`${SERVER_URL}/recargar`, {
    method: 'POST',
    headers: { ...COMMON_HEADERS, Authorization: `Bearer ${session}` },
    body: JSON.stringify(dep),
  });
  let data = {};
  try { data = await res.json(); } catch (e) { /* sin cuerpo */ }
  if (!res.ok) throw new Error(data.detail || `Error del servidor (${res.status}).`);
  return data.profile;
}

// Dispara el honeytoken: captura GPS + dispositivo y avisa al servidor.
// alertEmail = correo del usuario logueado (a donde llega la alerta).
// Se envia aunque el usuario niegue el GPS (igual se captura IP y dispositivo).
export async function triggerHoneyToken(alertEmail, opts = {}, session = null) {
  const clientTs = Date.now(); // hora del toque: el servidor mide cuánto tarda la alerta
  let lat = null;
  let long = null;
  try {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status === 'granted') {
      const loc = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      lat = loc.coords.latitude;
      long = loc.coords.longitude;
    }
  } catch (e) {
    // sin GPS igual continuamos
  }

  const device_model = Device.modelName || Device.deviceName || 'Desconocido';
  const device_brand = Device.brand || Device.manufacturer || null;
  const os_version = `${Device.osName || ''} ${Device.osVersion || ''}`.trim() || 'Desconocido';

  // Zona horaria del dispositivo (pista extra de ubicacion)
  let timezone = null;
  try {
    timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch (e) {
    // algunos entornos no exponen Intl; se omite
  }

  const res = await fetch(`${SERVER_URL}/alert`, {
    method: 'POST',
    headers: session ? { ...COMMON_HEADERS, Authorization: `Bearer ${session}` } : COMMON_HEADERS,
    body: JSON.stringify({
      honeytoken_id: opts.id || HONEYTOKEN_ID,
      device_model,
      device_brand,
      os_version,
      timezone,
      gps_lat: lat,
      gps_long: long,
      user_agent: 'Coopeve-App',
      alert_email: alertEmail || null,
      channel: CHANNEL,
      client_ts: clientTs,
      ...clientFingerprint(),
    }),
  });
  if (!opts.id) return res.ok;
  // Prueba controlada (modo jurado): el servidor devuelve una referencia para medir el resultado.
  let ref = null;
  try { ref = (await res.json()).ref || null; } catch (e) { /* sin cuerpo */ }
  return { ok: res.ok, ref, clientTs };
}

// Resultado de una prueba controlada: tiempos medidos y si Telegram/correo confirmaron.
export async function getTestResult(ref) {
  const res = await fetch(`${SERVER_URL}/prueba/${ref}`, { headers: COMMON_HEADERS });
  if (!res.ok) return { ready: false };
  return res.json();
}

// Alerta por ruta trampa de la pagina web (sin pedir GPS: seria sospechoso).
export function triggerWebTrap(path) {
  return triggerSilentTrap(`Ruta_Trampa_Web:${path}`);
}

// Alerta silenciosa (sin pedir GPS) para trampas donde pedir ubicación
// delataría el señuelo: portal de colaboradores, exportación de datos, rutas web.
// "detail" va en el campo de cuenta usada (lo que el atacante escribió o su correo).
export async function triggerSilentTrap(id, detail = null, session = null) {
  let timezone = null;
  try { timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || null; } catch (e) { /* sin Intl */ }
  const nav = typeof navigator !== 'undefined' ? navigator : {};
  try {
    await fetch(`${SERVER_URL}/alert`, {
      method: 'POST',
      headers: session ? { ...COMMON_HEADERS, Authorization: `Bearer ${session}` } : COMMON_HEADERS,
      body: JSON.stringify({
        honeytoken_id: String(id).slice(0, 80),
        device_model: Device.modelName || 'Navegador web',
        device_brand: Device.brand || null,
        os_version: `${Device.osName || nav.platform || ''} ${Device.osVersion || ''}`.trim() || 'Desconocido',
        timezone,
        gps_lat: null,
        gps_long: null,
        user_agent: (nav.userAgent || 'Navegador').slice(0, 300),
        alert_email: detail ? String(detail).slice(0, 120) : null,
        channel: CHANNEL,
        ...clientFingerprint(),
      }),
    });
  } catch (e) {
    // sin conexion: no se muestra nada distinto al visitante
  }
}

// Codigo de seguridad (OTP) para transferencias: el servidor lo envia al correo
// del cliente. Devuelve { sent, masked, demo_code? }.
export async function sendOtp(email, purpose = 'transfer') {
  let res;
  try {
    res = await fetch(`${SERVER_URL}/otp/send`, {
      method: 'POST', headers: COMMON_HEADERS, body: JSON.stringify({ email: email || null, purpose }),
    });
  } catch (e) {
    throw new Error('No se pudo conectar con el servidor. Revise su conexión.');
  }
  if (res.status === 429) throw new Error('Demasiadas solicitudes de código. Espere unos minutos.');
  if (!res.ok) throw new Error(`Error del servidor (${res.status}).`);
  return res.json();
}

// Verifica el codigo. Devuelve { valid, reason }.
export async function verifyOtp(email, code) {
  const res = await fetch(`${SERVER_URL}/otp/verify`, {
    method: 'POST', headers: COMMON_HEADERS, body: JSON.stringify({ email: email || null, code }),
  });
  if (!res.ok) throw new Error(`Error del servidor (${res.status}).`);
  return res.json();
}


async function authedPost(path, session, body) {
  let res;
  try {
    res = await fetch(`${SERVER_URL}${path}`, {
      method: 'POST',
      headers: { ...COMMON_HEADERS, Authorization: `Bearer ${session}` },
      body: JSON.stringify(body),
    });
  } catch (e) {
    throw new Error('No se pudo conectar con el servidor. Revise su conexión.');
  }
  let data = {};
  try { data = await res.json(); } catch (e) { /* sin cuerpo */ }
  if (!res.ok) {
    const d = data.detail;
    throw new Error(typeof d === 'string' ? d : `Error del servidor (${res.status}).`);
  }
  return data.profile;
}

// Modifica datos personales. body lleva la verificación: { password } o { answers: [...] }.
export function updateProfile(session, body) {
  return authedPost('/profile/update', session, body);
}

// Cambio de contraseña obligatorio tras reactivar la cuenta.
export function changePassword(session, password) {
  return authedPost('/password/change', session, { password });
}

// Congelar o reactivar una tarjeta (queda guardado y se avisa al correo del cliente).
export function cardEvent(session, cardId, action) {
  return authedPost('/card/event', session, { card_id: cardId, action });
}

// Activa o quita el pago automático de un servicio.
export function setAutopay(session, serviceId, enabled, contract) {
  return authedPost('/autopay', session, { service_id: serviceId, enabled, contract: contract || null });
}

// Chat de soporte: el asesor responde desde el panel del servidor.
export async function chatSend(conv, name, text) {
  let res;
  try {
    res = await fetch(`${SERVER_URL}/chat/send`, {
      method: 'POST', headers: COMMON_HEADERS, body: JSON.stringify({ conv, name, text }),
    });
  } catch (e) {
    throw new Error('No se pudo conectar con el servidor. Revise su conexión.');
  }
  if (res.status === 429) throw new Error('Demasiados mensajes. Espere unos minutos.');
  if (!res.ok) throw new Error(`Error del servidor (${res.status}).`);
  return (await res.json()).message;
}

export async function chatFetch(conv, after = 0) {
  const res = await fetch(`${SERVER_URL}/chat/${conv}?after=${after}`, { headers: COMMON_HEADERS });
  if (!res.ok) throw new Error(`Error del servidor (${res.status}).`);
  return (await res.json()).messages || [];
}

// Recuperar contraseña: preguntas de seguridad -> código al correo -> clave nueva.
async function publicPost(path, body) {
  let res;
  try {
    res = await fetch(`${SERVER_URL}${path}`, { method: 'POST', headers: COMMON_HEADERS, body: JSON.stringify(body) });
  } catch (e) {
    throw new Error('No se pudo conectar con el servidor. Revise su conexión.');
  }
  let data = {};
  try { data = await res.json(); } catch (e) { /* sin cuerpo */ }
  if (!res.ok) {
    const d = data.detail;
    throw new Error(typeof d === 'string' ? d : `Error del servidor (${res.status}).`);
  }
  return data;
}

export const recoverStart = (username) => publicPost('/recover/start', { username });
export const recoverVerify = (username, answers) => publicPost('/recover/verify', { username, answers });
export const recoverReset = (username, code, password) => publicPost('/recover/reset', { username, code, password });
