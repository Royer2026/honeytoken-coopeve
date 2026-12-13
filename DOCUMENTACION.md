# Documentación de la aplicación — HoneyToken Coopeve

Sistema móvil de engaño y respuesta automatizada vía ChatOps para la detección de fuga de
información en la banca móvil de la Cooperativa Coopeve, R.L. (prototipo académico; Coopeve es
una entidad ficticia y no se usan datos reales).

## 1. Cumplimiento de los objetivos

| Objetivo específico | Cómo se cumple en el prototipo |
|---|---|
| Analizar requerimientos y amenazas | Requisitos RF-01…RF-08 y RNF-01…RNF-07 (sección 3) y matriz de riesgos (`Matriz_Riesgos_Coopeve.pdf`). |
| Diseñar la arquitectura y ubicar los honeytokens | Arquitectura de la sección 2; 4 tipos de señuelo ubicados en la app, el login, la página web y el servidor. |
| Implementar app, telemetría y bot de Telegram | App React Native + Expo; captura de IP, GPS, dispositivo, idioma y zona horaria; alerta automática a Telegram y correo. |
| Validar con pruebas de intrusión controladas | Botón **"Ejecutar prueba de intrusión"** en el modo jurado (mide el tiempo real) + 13 pruebas automáticas (`servidor/tests`). Resultados visibles en el panel. |

## 2. Arquitectura

```
 [App móvil / web]  ──HTTPS──►  [Servidor FastAPI en Render]  ──►  [PostgreSQL]
  React Native + Expo              /alert, /login, /otp, /panel         alertas y usuarios
  (coopeve-web)                          │
                                         ├──►  Bot de Telegram  (grupo de seguridad)
                                         └──►  Correo (Brevo)   (ALERT_EMAIL_TO)
```

Flujo al activarse un señuelo:
1. El intruso toca el botón ACH (o usa una credencial/ruta trampa).
2. La app pide el GPS y envía la telemetría con la hora del toque (`client_ts`).
3. El servidor responde de inmediato con un mensaje neutro (no delata la trampa).
4. En segundo plano: guarda la alerta, consulta la geolocalización por IP, envía Telegram y correo
   y registra el resultado de cada envío y el **tiempo de respuesta**.
5. El equipo de seguridad ve la alerta en Telegram, en su correo y en el panel `/panel`.

### Señuelos (honeytokens)

| Señuelo | Ubicación | Identificador en el panel |
|---|---|---|
| Botón "Acceso a Servidor de Pruebas ACH" | Más → Servicios empresariales | `Acceso_Servidor_ACH_01` |
| Credenciales trampa | Usuarios `soporte.ach`, `admin.ach` en el login | `Credencial_Trampa:…` |
| Rutas trampa del servidor | `/admin`, `/backup`, `/ach-interno`, `/api/v1/ach/export` | `Ruta_Trampa:…` |
| Rutas trampa de la página | `/admin`, `/backup`, `/intranet`, `/wp-admin`… | `Ruta_Trampa_Web:…` |
| Prueba controlada (validación) | Modo jurado de la app | `Prueba_Controlada_ACH` |

### Herramientas

| Capa | Herramienta |
|---|---|
| Frontend | React Native 0.86, Expo SDK 57, react-native-web |
| Backend | Python 3.12, FastAPI, SQLAlchemy |
| Base de datos | PostgreSQL (Render); SQLite en local |
| Notificación | Telegram Bot API, Brevo (correo) |
| Infraestructura | Render (servidor y página web) |

## 3. Trazabilidad de requisitos (IEEE 830)

| Código | Requisito | Dónde se cumple | Verificación |
|---|---|---|---|
| RF-01 | Login con usuarios de prueba | Pantallas Login y Registro | Prueba automática RF-01 |
| RF-02 | Saldos y movimientos simulados | Inicio, Cuentas, Movimientos, detalle | Prueba RF-02 |
| RF-03 | Transferencias simuladas | Transferir, Pago Móvil, código por correo | Prueba RF-03 |
| RF-04 | Honeytoken oculto | 4 señuelos | Pruebas RF-04, Seguridad |
| RF-05 | Captura de IP, fecha, modelo, SO y GPS | `api.js` → `/alert` | Prueba RF-04/05/07 |
| RF-06 | Alerta a Telegram | `_send_telegram` | Prueba RF-06 |
| RF-07 | Guardar en base de datos | Tabla `alerts` | Prueba RF-04/05/07 |
| RF-08 | Tabla y gráficos en el panel | `/panel` (tabla, 3 gráficos, CSV) | Pruebas RF-08 |
| RNF-01 | Alerta en < 5 s | Tiempo medido en cada alerta; KPI "Alertas < 5 s" | Prueba RNF-01 y prueba en vivo |
| RNF-02 | Telemetría solo al activar la trampa (Ley 81 de 2019) | GPS solo con permiso del sistema | Prueba RNF-02 |
| RNF-03 | Servidor disponible (HTTP 200) | `GET /` | Prueba RNF-03 |
| RNF-04 | Uso sin instalación compleja | Enlace web o QR | Manual |
| RNF-05 | Portabilidad | iPhone, Android y navegador | Manual |
| RNF-06 | Sin consumo salvo al activarse | Solo se ejecuta al tocar el señuelo | Revisión de código |
| RNF-07 | Código abierto | React Native, Python | — |

## 4. API del servidor

| Método y ruta | Uso |
|---|---|
| `GET /` | Estado del servidor |
| `POST /register`, `POST /login` | Cuentas de prueba (contraseña: 8+, mayúscula y carácter especial; guardada con PBKDF2) |
| `POST /otp/send`, `POST /otp/verify` | Código de seguridad para transferencias (5 min, 5 intentos) |
| `POST /alert` | Recibe la telemetría de un señuelo |
| `GET /prueba/{ref}` | Resultado de una prueba de intrusión controlada (solo pruebas) |
| `GET /panel` | Panel de alertas (usuario `seguridad` + `PANEL_PASSWORD`) |
| `GET /panel/export.csv` | Exporta toda la evidencia en CSV (Excel) |
| `GET /panel/prueba-correo` | Envía un correo de prueba a `ALERT_EMAIL_TO` |

Variables de entorno en Render: `DATABASE_URL`, `TELEGRAM_TOKEN`, `TELEGRAM_CHAT_ID`,
`BREVO_API_KEY`, `SMTP_USER`, `ALERT_EMAIL_TO`, `PANEL_PASSWORD`, `HONEY_USERS`, `BANK_NAME`.

## 5. Aseguramiento de la calidad

Pruebas automáticas (no envían alertas reales; usan una base temporal):

```
cd servidor
python tests/test_servidor.py
```

Resultado esperado: `13/13 pruebas pasaron`.

Prueba de intrusión controlada en vivo (para el jurado):
1. Abra la app y toque 5 veces **"Versión 2.0"** (en Más o en Configuración) → Modo jurado.
2. Toque **"Ejecutar prueba de intrusión"**.
3. La app muestra el tiempo medido y si Telegram y el correo confirmaron la entrega.
4. La alerta aparece en Telegram y en `/panel` con la etiqueta "Pruebas controladas".

Nota: en el plan gratuito de Render el servidor se duerme tras 15 minutos sin uso; la primera
petición puede tardar unos 50 s. Abra la app un minuto antes de la demostración.

## 6. Manual de usuario

**Cliente (o jurado):**
- Inicie sesión con la cuenta demo o cree una cuenta.
- Consulte saldos, cuentas y movimientos (toque uno para ver el detalle).
- Transfiera o use Pago Móvil; se pide un código enviado a su correo.

**Equipo de seguridad:**
- Recibe cada alerta en Telegram y en el correo de seguridad, con mapa.
- En `/panel` ve la tabla de incidentes, los gráficos, el tiempo de respuesta y el estado de los envíos.
- Con **"Exportar evidencia (CSV)"** descarga todas las alertas para el informe forense.
