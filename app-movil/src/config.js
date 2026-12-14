// ============================================================
//  CONFIGURACION
//  Cambia SERVER_URL cada vez que reinicies ngrok (plan gratis
//  cambia la direccion). NO pongas "/" al final.
// ============================================================
export const SERVER_URL = 'https://coopeve-honeytoken.onrender.com';

// Id del honeytoken (el senuelo que dispara la alerta)
export const HONEYTOKEN_ID = 'Acceso_Servidor_ACH_01';

// Configuracion heredada del portal ACH interno (pendiente de retirar).
// SENUELO: estas credenciales no existen; si alguien las encuentra en el codigo
// de la pagina y las prueba en el login, el servidor dispara una alerta.
export const ACH_PORTAL = {
  host: 'ach-interno.coopeve.local:8443',
  user: 'soporte.ach',
  pass: 'AchSoporte#2026',
  // API de exportacion ACH (v1). TODO: mover la clave a variables de entorno.
  apiUrl: 'https://coopeve-honeytoken.onrender.com/api/v1/ach/export',
  apiKey: 'cvp_live_9Kq3TmX7vB2nR8wLp4ZcY6dHs1Fa',
  // Respaldo de credenciales del equipo de soporte
  backupDoc: 'https://coopeve-honeytoken.onrender.com/backup/Respaldo_claves_ACH.docx',
};

// Dirección pública de la app web (enlaces de cobro y códigos QR).
export const WEB_URL = 'https://coopeve-web.onrender.com';
