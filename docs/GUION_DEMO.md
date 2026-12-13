# Guion de la demostración — HoneyToken Coopeve (3 minutos)

## Antes de empezar (10 minutos antes)

1. **Despertar el servidor:** abrir <https://coopeve-honeytoken.onrender.com>. Debe decir `"status":"online"`.
2. **Abrir en pestañas:**
   - la app: <https://coopeve-web.onrender.com>
   - el panel: <https://coopeve-honeytoken.onrender.com/panel> (usuario `seguridad`)
3. **Telegram abierto** en el celular o en Telegram Desktop, en el grupo de alertas, con el sonido activado.
4. **Correo abierto** en `royertrejos2026@gmail.com`.
5. **Celular con la app instalada:** el APK en Android, o en iPhone desde Safari → Compartir → *Agregar a inicio*.
6. **Plan B:** tener el **video de respaldo** en el escritorio (ver abajo).

## Guion

| Tiempo | Qué se muestra | Qué se dice |
|---|---|---|
| 0:00–0:20 | La app en el celular, pantalla de login | "Esta es Coopeve, una banca en línea **ficticia**. Para un cliente o un atacante se ve y se comporta como un banco real." |
| 0:20–0:50 | Entrar con `jcarlos`; mostrar saldos, préstamos, una transferencia con código | "Todo funciona: saldos, deudas, pagos, transferencias con código de seguridad. Así el atacante no sospecha." |
| 0:50–1:20 | **Más → Servicios empresariales → Acceso a Servidor de Pruebas ACH** | "Un atacante busca accesos internos. Este botón es un **honeytoken**: nadie legítimo lo necesita. Al tocarlo, finge conectarse…" |
| 1:20–1:40 | **Telegram suena** y llega el correo; leer IP, ciudad, dispositivo, GPS y tiempo en la app | "…y en menos de 5 segundos el equipo de seguridad recibe la alerta con quién, desde dónde y con qué equipo." |
| 1:40–2:20 | **Panel:** mapa de ataques, severidad, huella del cliente, gráficos | "Cada evento queda guardado. El mapa muestra de dónde vienen y la huella dice si fue una persona o una herramienta automática como sqlmap o curl." |
| 2:20–2:45 | Señuelos: credencial y API key en el código de la página, documento Word trampa | "No solo hay un botón: hay **7 señuelos** en la app, la página, el servidor y hasta un documento Word que avisa cuando lo abren." |
| 2:45–3:00 | Modo jurado → **Prueba de intrusión** (resultado en segundos) | "Lo validamos con pruebas controladas: tiempo promedio de 0.92 s, 100 % de alertas por debajo de 5 s (ver capítulo de resultados)." |

> El modo jurado se abre en **Más** tocando 5 veces el texto "Coopeve R.L. · Versión 2.0" al final de la pantalla.

## Preguntas probables del jurado

- **¿No es ilegal capturar el GPS?** Solo se pide con el permiso del sistema operativo y solo al tocar el señuelo (RNF-02, Ley 81 de 2019). Un cliente normal nunca lo toca.
- **¿Qué pasa si el atacante descubre la trampa?** La respuesta es neutra (`{"status":"ok"}`) y la pantalla parece un error de conexión real; nada delata la trampa.
- **¿Y si lo atacan muchas veces?** Hay límite de alertas por IP para no saturar Telegram, y el panel se bloquea tras 5 contraseñas erróneas.
- **¿Dónde queda la evidencia?** En PostgreSQL y exportable en CSV desde el panel (botón *Exportar evidencia*).

## Video de respaldo (por si falla el internet)

Grabar la demo completa **una vez, con internet bueno**:

1. En Windows, abrir la app o la página y presionar **Win + Alt + R** para empezar a grabar con la Xbox Game Bar. Se detiene con la misma combinación. El video queda en *Vídeos → Capturas*.
   - Para grabar el celular: en Android, *Grabar pantalla* desde los ajustes rápidos; en iPhone, Centro de control → botón de grabación.
2. Seguir el guion de arriba, con Telegram visible en el mismo video para que se vea llegar la alerta.
3. Si hace falta, recortar en **Clipchamp** (viene con Windows 11) y exportar en 1080p.
4. Guardarlo en el escritorio **y** en una memoria USB.
