# Capítulo de resultados — Pruebas de intrusión controladas

## Metodología

- **Fecha:** 13 de diciembre de 2026.
- **Objetivo:** el **servidor publicado** en Render (plan gratuito, región Oregón), con las notificaciones reales activas: Telegram y correo por el cartero de Gmail.
- **Pruebas:** 20 activaciones controladas del honeytoken (`Prueba_Controlada_*`). Se alternaron cuatro escenarios simulados: botón ACH en Android, credencial trampa en iPhone, ruta trampa desde un navegador y API key desde un script. Hubo 3 s de pausa entre pruebas.
- **Herramienta:** [`resultados/pruebas_controladas.py`](resultados/pruebas_controladas.py). Los datos crudos están en [`resultados/pruebas_controladas.csv`](resultados/pruebas_controladas.csv) y los gráficos se generan con [`resultados/graficos.py`](resultados/graficos.py).
- **Tiempos medidos:**
  - **Respuesta HTTP:** cuánto tarda el servidor en responder al "atacante". Debe ser rápido y neutro para no levantar sospechas.
  - **Servidor → Telegram:** desde que el servidor recibe la activación hasta que Telegram **confirma** la entrega. Es la métrica del **RNF-01** y la mide el propio servidor.
  - **Extremo a extremo:** desde que el equipo de prueba envía la activación hasta que el servidor reporta como terminados **Telegram y correo**. Incluye el envío del correo y la espera entre consultas (cada 0.25 s), así que es una cota superior.

## Resultados

| Métrica (20 pruebas) | Promedio | Mediana | Mínimo | Máximo | < 5 s |
|---|---|---|---|---|---|
| Respuesta HTTP al atacante | 0.20 s | 0.18 s | 0.18 s | 0.45 s | 20/20 |
| **Servidor → Telegram confirmado (RNF-01)** | **0.92 s** | **0.76 s** | **0.69 s** | **3.54 s** | **20/20 (100 %)** |
| Extremo a extremo (Telegram + correo) | 3.03 s | 3.00 s | 2.54 s | 5.65 s | 19/20 |

| Entrega | Resultado |
|---|---|
| Alertas entregadas a Telegram | **20/20 (100 %)** |
| Correos entregados (cartero de Gmail) | **20/20 (100 %)** |
| Geolocalización por IP | 20/20 (Panama City) |
| GPS registrado | 20/20 |

![Tiempo de alerta por prueba](resultados/grafico_tiempos.png)

![Comparación de tiempos](resultados/grafico_comparacion.png)

## Análisis

1. **Se cumple el RNF-01.** El 100 % de las alertas llegó a Telegram en menos de 5 s, con un promedio de 0.92 s, unas cinco veces por debajo de la meta.
2. **La respuesta al atacante es inmediata y neutra** (0.20 s en promedio, siempre `{"status":"ok"}`). El atacante no nota demora ni ninguna diferencia que delate la trampa.
3. **Valor atípico (prueba 8).** Telegram tardó 3.54 s en confirmar, posiblemente por variación de la red o del propio Telegram. Aun así quedó dentro de la meta.
4. **El correo es un canal secundario.** Sumarlo eleva el tiempo total a unos 3 s, y una vez (5.65 s) pasó de 5 s. Por eso Telegram es el canal principal de la alerta inmediata y el correo sirve como respaldo y registro.
5. **Limitación.** En el plan gratuito, Render se duerme tras 15 minutos sin visitas, y la primera petición después puede tardar de 30 a 60 s. Se mitigó con un ping automático cada 14 minutos (GitHub Actions, `.github/workflows/keepalive.yml`) en horario de 8:00 a 20:00. En producción real se usaría un plan sin suspensión.

## Conclusión

Las pruebas controladas validan el objetivo específico de **verificar el funcionamiento del honeytoken mediante pruebas de intrusión**:

- todas las activaciones quedaron registradas en la base de datos con IP, ubicación, dispositivo y GPS;
- todas se notificaron por Telegram y por correo;
- el tiempo de alerta cumplió la meta de menos de 5 s en el 100 % de los casos.
