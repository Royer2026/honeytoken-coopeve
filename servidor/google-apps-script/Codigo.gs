/**
 * Cartero de Gmail para HoneyToken Coopeve.
 *
 * El servidor (Render) le pide a este script que envíe un correo, y el script
 * lo envía DESDE tu propia cuenta de Gmail. Así las alertas llegan directo a la
 * bandeja de entrada, sin depender de Brevo.
 *
 * Instalación (una sola vez):
 *  0. IMPORTANTE: los clientes ven la dirección desde la que sale el correo.
 *     Usa una cuenta de Gmail creada solo para esto (ej. coopeve.notificaciones@gmail.com),
 *     nunca una cuenta personal, para no exponer el correo de nadie del equipo.
 *  1. Abre https://script.google.com con ESA cuenta → "Nuevo proyecto".
 *  2. Borra lo que aparece y pega TODO este archivo.
 *  3. Configuración del proyecto (engranaje) → Propiedades del script →
 *     agrega la propiedad CLAVE con una palabra secreta inventada por ti.
 *  4. Elige la función "probar" arriba y toca "Ejecutar": Google pide permiso
 *     para enviar correos en tu nombre → acepta. Te llegará un correo de prueba.
 *  5. "Implementar" → "Nueva implementación" → tipo "Aplicación web":
 *       Ejecutar como: Yo      Quién tiene acceso: Cualquier usuario
 *     Copia la URL que termina en /exec.
 *  6. En Render pon GMAIL_SCRIPT_URL = esa URL y GMAIL_SCRIPT_SECRET = la misma CLAVE.
 */
// La clave se guarda en Propiedades del script (no en el código): se puede
// cambiar sin volver a publicar.
function clave() {
  return PropertiesService.getScriptProperties().getProperty('CLAVE') || '';
}

function doPost(e) {
  try {
    const d = JSON.parse(e.postData.contents);
    const CLAVE = clave();
    if (CLAVE.length < 6 || d.secret !== CLAVE) {
      return responder({ ok: false, error: 'clave incorrecta' });
    }
    const to = String(d.to || '').trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) {
      return responder({ ok: false, error: 'destinatario invalido' });
    }
    MailApp.sendEmail({
      to: to,
      subject: String(d.subject || 'Coopeve').slice(0, 200),
      htmlBody: String(d.html || ''),
      body: 'Active la vista HTML para ver este mensaje.',
      name: String(d.name || 'Coopeve Seguridad').slice(0, 60),
    });
    return responder({ ok: true, cuota_restante: MailApp.getRemainingDailyQuota() });
  } catch (err) {
    return responder({ ok: false, error: String(err).slice(0, 300) });
  }
}

// Responde a quien abra la URL en el navegador (comprobación rápida).
function doGet() {
  return responder({ ok: true, servicio: 'cartero Coopeve activo' });
}

function responder(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

// Ejecútala una vez desde el editor para dar el permiso de envío.
function probar() {
  MailApp.sendEmail(Session.getActiveUser().getEmail(),
    'Coopeve: el cartero de Gmail funciona',
    'Si ves este correo, el script ya puede enviar las alertas del honeytoken.');
}
