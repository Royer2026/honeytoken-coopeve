# 🏦 Guía del Proyecto HoneyToken Coopeve (v2)

Manual completo: cómo funciona, cómo arrancarlo y cómo resolver problemas.

---

## 1. ¿Qué es esta app? (en palabras simples)

Es una **trampa de seguridad** (un "honeytoken" o señuelo).

La app **parece una banca en línea real** de Coopeve: login con validación,
dashboard con cuentas, saldos, movimientos, transferencias y tarjetas.
Pero es falsa. Está diseñada para engañar a un atacante. Cuando alguien entra y
toca la opción escondida **"Acceso a Servidor de Pruebas ACH"** (dentro de
**Más → Servicios empresariales**), la app **captura la información del que lo
tocó** y te avisa por **Telegram y por correo**:

- 🌐 Su **IP pública**
- 📍 Su **ubicación GPS** (con link a Google Maps)
- 📱 El **dispositivo real** que usó (modelo y sistema operativo)
- ⏰ La **fecha y hora**

Todo queda guardado además en una base de datos.

---

## 2. ¿Cómo funciona todo junto?

```
   [ APP MÓVIL ]  ──►  [ SERVIDOR ]  ──►  ┌─► [ TELEGRAM ]
    (teléfono)          (tu PC)           └─► [ CORREO ]
         │                  │
   Login + toca el    Valida login,
   señuelo + GPS      guarda en DB y
                      avisa por 2 vías
```

Para pasar de tu PC a internet (y que el teléfono alcance al servidor) se usa
**ngrok**, que crea una dirección pública temporal hacia tu computadora.

### Estructura de archivos

| Archivo | Para qué sirve |
|---|---|
| `app-movil/App.js` | Punto de entrada: login + navegación por pestañas |
| `app-movil/src/config.js` | **La URL del servidor (ngrok)** — se edita aquí |
| `app-movil/src/api.js` | Habla con el servidor (login y disparo del señuelo) |
| `app-movil/src/screens/` | Las pantallas (Login, Inicio, Movimientos, Transferir, Tarjetas, Más) |
| `app-movil/src/theme.js` / `utils.js` | Colores y formato de dinero/fechas |
| `servidor/main.py` | Servidor: login, base de datos y alertas (Telegram + correo) |
| `servidor/.env` | Secretos: token de Telegram **y correo (SMTP)** |
| `servidor/alerts.db` | Base de datos con todas las alertas registradas |
| `servidor/dashboard.py` | Panel para ver las alertas (opcional, con Streamlit) |

---

## 3. Credenciales de prueba (para entrar a la banca)

| Usuario | Contraseña |
|---|---|
| `jcarlos` | `Coopeve2026` |
| `juan.vargas` | `Coopeve2026` |

Se definen en `servidor/main.py` (diccionario `VALID_USERS`). Un login
incorrecto es rechazado (error 401), igual que una banca real.

---

## 4. Cómo arrancar TODO (paso a paso)

Necesitas **3 cosas corriendo al mismo tiempo**. Abre **3 terminales** de PowerShell.

### 🟦 Terminal 1 — El servidor
```bash
cd C:\Users\royer\HoneyToken_Coopeve\servidor
python main.py
```
Debe decir `Uvicorn running on http://0.0.0.0:8000`. **Déjala abierta.**

### 🟩 Terminal 2 — ngrok
```bash
ngrok http 8000
```
Copia la dirección `https://XXXX.ngrok-free.dev`. **Deja la terminal abierta.**

> ⚠️ Esa dirección **cambia cada vez que reinicias ngrok** (plan gratis).
> Si cambió, actualízala en `app-movil/src/config.js` (ver sección 6).

### 🟨 Terminal 3 — La app
```bash
cd C:\Users\royer\HoneyToken_Coopeve\app-movil
npx expo start
```
Escanea el **QR** con la app **Expo Go** en tu teléfono Android.

---

## 5. Configurar el CORREO (Gmail) — paso a paso

Las alertas se envían con una cuenta de Gmail usando una **"Contraseña de
aplicación"** (NO tu contraseña normal). Hazlo una sola vez:

1. Entra a tu cuenta Google → **Seguridad**.
2. Activa la **Verificación en 2 pasos** (es requisito).
3. Busca **"Contraseñas de aplicaciones"** (App Passwords):
   `https://myaccount.google.com/apppasswords`
4. Crea una nueva (nombre: *Coopeve*). Te dará **16 letras** (ej: `abcd efgh ijkl mnop`).
5. Abre `servidor/.env` y completa:

```
SMTP_USER=tucorreo@gmail.com
SMTP_PASSWORD=abcdefghijklmnop     ← las 16 letras, SIN espacios
ALERT_EMAIL_TO=correodelabanca@gmail.com   ← a dónde llega la alerta
BANK_NAME=Coopeve
```

6. Reinicia el servidor (Ctrl+C y `python main.py`).

> Si dejas los valores de ejemplo, el correo simplemente **no se envía** (no se
> rompe nada, solo verás un aviso en consola). Telegram sigue funcionando igual.

---

## 6. Actualizar la URL de ngrok en la app

Cuando ngrok cambie, edita `app-movil/src/config.js`, línea `SERVER_URL`
(**sin `/` al final**):

```javascript
export const SERVER_URL = 'https://TU-NUEVA-URL.ngrok-free.dev';
```
Guarda y en la terminal de Expo presiona **`r`** para recargar.

---

## 7. Cómo probar que funciona

1. Ten las 3 terminales corriendo (servidor, ngrok, app) y el `.env` del correo listo.
2. Abre la app → inicia sesión con `jcarlos` / `Coopeve2026`.
3. Explora: verás saldo, cuentas, movimientos, tarjetas.
4. Ve a **Más → Servicios empresariales → Acceso a Servidor de Pruebas ACH**.
5. Acepta el permiso de **ubicación**.
6. En 1–2 segundos te llega la **alerta a Telegram y al correo** con el mapa. ✅

---

## 8. ¿Funciona en Android?

Sí. Corre en **Android con Expo Go** (escaneando el QR). Además:
- Ahora detecta el **dispositivo real** (modelo y versión de Android) con
  `expo-device`, en vez del iPhone fijo que tenía antes.
- Los permisos de ubicación ya están declarados en `app.json`.

### ¿Lanzarlo "en línea" (versión web)?
- Para verlo en el navegador: `npx expo start --web` (el GPS en web es menos
  preciso y depende del navegador).
- Para tenerlo **publicado en internet de verdad** (sin tu PC encendida) habría
  que: generar un **APK** (EAS Build) o desplegar la web, y subir el **servidor**
  a un hosting (Render/Railway) en lugar de ngrok. Eso es un paso aparte; se
  puede hacer cuando quieras.

---

## 9. Comandos útiles

### En la terminal de Expo
| Tecla | Acción |
|---|---|
| `r` | Recargar la app |
| `a` | Abrir en emulador de Android |
| `w` | Abrir versión web |
| `c` | Mostrar el QR otra vez |
| `Ctrl + C` | Detener |

### Detener el servidor si quedó en segundo plano
```bash
Get-NetTCPConnection -LocalPort 8000 -State Listen | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }
```

### Ver las últimas alertas guardadas
```bash
cd C:\Users\royer\HoneyToken_Coopeve\servidor
python -c "import sqlite3; c=sqlite3.connect('alerts.db'); [print(x) for x in c.execute('SELECT id,honeytoken_id,ip_address,gps_lat,gps_long,timestamp FROM alerts ORDER BY id DESC LIMIT 10')]"
```

---

## 10. Problemas comunes

| Problema | Causa probable | Solución |
|---|---|---|
| La app no conecta | La URL de ngrok cambió | Actualiza `src/config.js` y pulsa `r` |
| "No se pudo conectar con el servidor" | Servidor o ngrok apagados | Arranca las 3 terminales |
| Login siempre falla | Credenciales mal escritas | Usa `jcarlos` / `Coopeve2026` |
| No llega el correo | `.env` sin configurar o App Password mal | Revisa sección 5; mira la consola del servidor |
| Correo rechazado (auth) | Usaste tu clave normal | Debe ser la **Contraseña de aplicación** de 16 letras |
| `npx` no se reconoce | Terminal sin Node en el PATH | Cierra y abre una terminal nueva |

---

## 11. Seguridad y ética

- `servidor/.env` contiene el **token de Telegram y la clave del correo**.
  **No lo subas a GitHub** ni lo compartas.
- Esta app es un **ejercicio de seguridad defensiva / académico**. Úsala solo en
  entornos **autorizados y de prueba**. No la publiques imitando a un banco real.

---

*Guía v2 — HoneyToken Coopeve.*
