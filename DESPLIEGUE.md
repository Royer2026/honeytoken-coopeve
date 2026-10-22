# 🚀 Guía de Despliegue en Línea — HoneyToken Coopeve

Objetivo: que funcione **sin tu PC encendida**. Dos partes:
- **Servidor** → hospedado en **Render** (gratis) con URL permanente.
- **App** → un **APK** instalable hecho con **EAS Build**.

Ya dejé todo preparado (git, `render.yaml`, `Procfile`, `eas.json`, `.gitignore`).
Solo faltan los pasos que necesitan **tus cuentas**.

---

## Cuentas gratuitas que necesitas (una vez)
1. **GitHub** → https://github.com/signup
2. **Render** → https://render.com (entra con tu GitHub)
3. **Expo** → https://expo.dev/signup

---

## PARTE A — Subir el proyecto a GitHub

> Git ya quedó instalado y el repositorio creado con el primer commit.
> Abre una terminal **nueva** (para que tome `git` en el PATH).

1. Crea un repositorio **vacío** en GitHub (sin README), por ejemplo `honeytoken-coopeve`.
2. En la terminal:
```bash
cd C:\Users\royer\HoneyToken_Coopeve
git remote add origin https://github.com/TU_USUARIO/honeytoken-coopeve.git
git push -u origin main
```
La primera vez se abrirá una ventana para iniciar sesión en GitHub. Acéptala.

> ✅ Tu archivo `.env` (secretos) **NO se sube**: está en `.gitignore`.

---

## PARTE B — Desplegar el servidor en Render

1. En Render: **New +** → **Blueprint** → conecta tu repo `honeytoken-coopeve`.
   Render detecta el `render.yaml` y propone el servicio `coopeve-honeytoken`.
   (Si prefieres manual: **New Web Service** → Root Directory `servidor`,
   Build `pip install -r requirements.txt`,
   Start `uvicorn main:app --host 0.0.0.0 --port $PORT`.)
2. En **Environment**, agrega estas variables (las mismas de tu `.env`):
   - `TELEGRAM_TOKEN`
   - `TELEGRAM_CHAT_ID`
   - `SMTP_USER`
   - `SMTP_PASSWORD`  (la App Password de 16 letras)
   - `ALERT_EMAIL_TO`
   - `SMTP_HOST` = `smtp.gmail.com`  ·  `SMTP_PORT` = `587`  ·  `BANK_NAME` = `Coopeve`
3. **Create / Deploy**. En 2–3 minutos te da una URL como:
   `https://coopeve-honeytoken.onrender.com`
4. Ábrela en el navegador: debe responder `{"status":"online", ...}`. ✅

> ⚠️ **Plan gratis de Render:**
> - El servicio **se duerme** tras 15 min sin uso; la primera petición después
>   tarda ~30–50 s en despertar (luego va normal).
> - La base de datos SQLite **se reinicia** en cada despliegue. Las alertas igual
>   llegan por **Telegram y correo**, así que no se pierden los avisos.

---

## PARTE C — Apuntar la app al servidor en línea

Edita `app-movil/src/config.js` y pon la URL de Render (sin `/` al final):
```javascript
export const SERVER_URL = 'https://coopeve-honeytoken.onrender.com';
```
Guárdalo. (Opcional: `git add -A && git commit -m "Apuntar a Render" && git push`.)

---

## PARTE D — Generar el APK con EAS Build

> Necesitas la cuenta de **Expo**.

```bash
cd C:\Users\royer\HoneyToken_Coopeve\app-movil
npx eas-cli login            # inicia sesión en Expo
npx eas-cli init             # crea el projectId (lo escribe en app.json)
npx eas-cli build -p android --profile preview
```
- La compilación corre **en la nube de Expo** (~10–15 min).
- Al terminar te da un **link para descargar el `.apk`**.
- Pásalo al teléfono Android e instálalo (activa "Instalar apps de orígenes
  desconocidos" si lo pide).

Ese APK ya apunta al servidor de Render: **funciona en cualquier lugar, sin tu PC
ni ngrok.** 🎉

---

## Resumen del flujo final
```
Atacante instala el APK  ──►  Toca el señuelo ACH  ──►  Servidor en Render
                                                            │
                                                   ┌────────┴────────┐
                                                 Telegram          Correo
```

---

## Si algo falla
| Problema | Solución |
|---|---|
| `git` no se reconoce | Abre una terminal **nueva** (se agregó al PATH al instalarlo) |
| Render: build falla | Revisa que Root Directory sea `servidor` |
| La app no conecta | Verifica `SERVER_URL` en `src/config.js` (sin `/` al final) |
| Primera petición muy lenta | Es Render despertando del modo reposo (normal en el plan free) |
| No llega correo | Revisa las variables SMTP en Render (App Password correcta) |
| `eas build` pide crear proyecto | Responde que sí; `eas init` lo configura |
```
