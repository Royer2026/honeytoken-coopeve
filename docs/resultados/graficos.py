"""Genera los graficos del capitulo de resultados a partir de pruebas_controladas.csv."""
import csv
import os
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

D = os.path.dirname(os.path.abspath(__file__))
rows = list(csv.DictReader(open(os.path.join(D, "pruebas_controladas.csv"), encoding="utf-8-sig")))
n = [int(r["n"]) for r in rows]
srv = [float(r["servidor_a_telegram_s"]) for r in rows]
http = [float(r["respuesta_http_s"]) for r in rows]
e2e = [float(r["extremo_a_extremo_s"]) for r in rows]
plt.rcParams.update({"font.family": "Segoe UI", "font.size": 10, "axes.spines.top": False, "axes.spines.right": False})

fig, ax = plt.subplots(figsize=(8, 3.6), dpi=150)
ax.bar(n, srv, color="#0e7a3a", label="Servidor → Telegram confirmado")
ax.axhline(5, color="#dc2626", ls="--", lw=1.2, label="Meta RNF-01 (5 s)")
ax.set_xlabel("Prueba controlada n.º"); ax.set_ylabel("Segundos"); ax.set_xticks(n)
ax.set_ylim(0, 6); ax.legend(frameon=False, loc="upper right")
ax.set_title("Tiempo de alerta por prueba (servidor publicado en Render)", loc="left", fontweight="bold")
fig.tight_layout(); fig.savefig(os.path.join(D, "grafico_tiempos.png")); plt.close(fig)

fig, ax = plt.subplots(figsize=(8, 3.6), dpi=150)
ax.plot(n, e2e, marker="o", color="#6d28d9", label="Extremo a extremo (incluye correo)")
ax.plot(n, srv, marker="o", color="#0e7a3a", label="Servidor → Telegram")
ax.plot(n, http, marker="o", color="#0369a1", label="Respuesta HTTP al atacante")
ax.axhline(5, color="#dc2626", ls="--", lw=1.2, label="5 s")
ax.set_xlabel("Prueba controlada n.º"); ax.set_ylabel("Segundos"); ax.set_xticks(n); ax.set_ylim(0, 6.5)
ax.legend(frameon=False, ncol=2, loc="upper right", fontsize=8.5)
ax.set_title("Comparación de tiempos medidos", loc="left", fontweight="bold")
fig.tight_layout(); fig.savefig(os.path.join(D, "grafico_comparacion.png")); plt.close(fig)
print("ok")
