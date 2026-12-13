"""Pruebas de intrusion controladas contra el servidor publicado.

Lanza N alertas de prueba (Prueba_Controlada_*), espera a que el servidor
confirme el envio a Telegram y al correo, y guarda los tiempos en un CSV.
Uso:  python pruebas_controladas.py [N] [URL]
"""
import csv
import datetime
import os
import sys
import time

import requests

N = int(sys.argv[1]) if len(sys.argv) > 1 else 20
URL = sys.argv[2] if len(sys.argv) > 2 else "https://coopeve-honeytoken.onrender.com"
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "pruebas_controladas.csv")
ESCENARIOS = [  # (señuelo simulado, dispositivo, sistema)
    ("Prueba_Controlada_ACH", "Samsung SM-A546E", "Android 14"),
    ("Prueba_Controlada_Credencial", "iPhone 15", "iOS 18.1"),
    ("Prueba_Controlada_Ruta", "Navegador web", "Windows 11"),
    ("Prueba_Controlada_APIKey", "Script", "Linux"),
]
GPS = [(8.9824, -79.5199), (8.4273, -82.4308), (9.3547, -79.9015), (8.1, -80.98)]

requests.get(URL + "/", timeout=90)  # despierta el servidor si estaba dormido
filas = []
for i in range(N):
    tok, dev, so = ESCENARIOS[i % len(ESCENARIOS)]
    lat, lon = GPS[i % len(GPS)]
    t0 = time.time()
    r = requests.post(URL + "/alert", json={
        "honeytoken_id": tok, "device_model": dev, "os_version": so, "gps_lat": lat, "gps_long": lon,
        "channel": "prueba-controlada", "client_lang": "es-PA", "dwell_secs": 30 + i}, timeout=30)
    t_resp = time.time() - t0
    ref = r.json().get("ref")
    res = {}
    while time.time() - t0 < 30:
        res = requests.get(f"{URL}/prueba/{ref}", timeout=15).json()
        if res.get("ready"):
            break
        time.sleep(0.25)
    t_e2e = time.time() - t0
    fila = {"n": i + 1, "fecha": datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S"), "senuelo": tok,
            "dispositivo": dev, "respuesta_http_s": round(t_resp, 3),
            "servidor_a_telegram_s": res.get("server_secs"), "extremo_a_extremo_s": round(t_e2e, 3),
            "telegram": res.get("telegram"), "correo": res.get("email"),
            "ciudad_ip": res.get("city"), "gps": res.get("gps")}
    filas.append(fila)
    print(fila, flush=True)
    time.sleep(3)

with open(OUT, "w", newline="", encoding="utf-8-sig") as f:
    w = csv.DictWriter(f, fieldnames=list(filas[0]))
    w.writeheader()
    w.writerows(filas)
print("Guardado en", OUT)
