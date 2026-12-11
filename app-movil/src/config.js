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
};
