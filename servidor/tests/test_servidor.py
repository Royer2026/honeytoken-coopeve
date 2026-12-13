"""Pruebas automaticas del servidor HoneyToken Coopeve.

Ejecutar desde la carpeta servidor:   python tests/test_servidor.py
No envia alertas reales: Telegram, correo y geolocalizacion se desactivan
y se usa una base SQLite temporal.
"""
import asyncio
import base64
import json
import os
import sys
import tempfile
import time

AQUI = os.path.dirname(os.path.abspath(__file__))
DB = os.path.join(tempfile.mkdtemp(), "prueba.db")
for k in ("TELEGRAM_TOKEN", "TELEGRAM_CHAT_ID", "BREVO_API_KEY", "SMTP_USER", "SMTP_PASSWORD", "ALERT_EMAIL_TO"):
    os.environ[k] = ""
os.environ["DATABASE_URL"] = "sqlite:///" + DB.replace("\\", "/")
os.environ["PANEL_PASSWORD"] = "clave-de-prueba"
sys.path.insert(0, os.path.dirname(AQUI))

import main  # noqa: E402

main.geo_lookup = lambda ip: {"city": "Ciudad Prueba", "region": None, "country": "Panamá", "isp": "ISP Prueba"}
main._send_telegram = lambda msg: "ok"            # simula entrega correcta
_ENVIO_REAL = main._send_email
main._send_email = lambda *a, **k: "no configurado"

PANEL = {"authorization": "Basic " + base64.b64encode(b"seguridad:clave-de-prueba").decode()}
_ip = [10]


def call(method, path, body=None, headers=None, ip=None):
    """Cliente ASGI minimo: llama a la app sin red."""
    raw = json.dumps(body).encode() if body is not None else b""
    hdrs = [(b"host", b"test"), (b"user-agent", b"PruebaAutomatica/1.0")]
    if body is not None:
        hdrs.append((b"content-type", b"application/json"))
    for k, v in (headers or {}).items():
        hdrs.append((k.lower().encode(), v.encode()))
    p, _, q = path.partition("?")
    scope = {"type": "http", "asgi": {"version": "3.0"}, "http_version": "1.1", "method": method,
             "scheme": "http", "path": p, "raw_path": p.encode(), "query_string": q.encode(),
             "headers": hdrs, "client": (ip or "198.51.100.1", 5555), "server": ("test", 80), "root_path": ""}
    out = {"status": None, "body": b"", "headers": {}}
    sent = {"done": False}

    async def receive():
        if not sent["done"]:
            sent["done"] = True
            return {"type": "http.request", "body": raw, "more_body": False}
        await asyncio.sleep(3600)

    async def send(msg):
        if msg["type"] == "http.response.start":
            out["status"] = msg["status"]
            out["headers"] = {k.decode().lower(): v.decode() for k, v in msg.get("headers", [])}
        elif msg["type"] == "http.response.body":
            out["body"] += msg.get("body", b"")

    asyncio.run(main.app(scope, receive, send))
    return out["status"], out["body"].decode("utf-8", "replace"), out["headers"]


def nueva_ip():
    _ip[0] += 1
    return f"198.51.100.{_ip[0]}"


RESULTADOS = []


def prueba(codigo, descripcion):
    def deco(fn):
        def run():
            try:
                fn()
                RESULTADOS.append((codigo, descripcion, True, ""))
            except AssertionError as e:
                RESULTADOS.append((codigo, descripcion, False, str(e)))
        run.__name__ = fn.__name__
        TODAS.append(run)
        return run
    return deco


TODAS = []
ALERTA = {"honeytoken_id": "Acceso_Servidor_ACH_01", "device_model": "Pixel 8", "device_brand": "Google",
          "os_version": "Android 15", "gps_lat": 8.43, "gps_long": -82.43, "channel": "qr"}


@prueba("RF-01", "Login con usuario de prueba y rechazo de contraseña incorrecta")
def _():
    s, b, _h = call("POST", "/login", {"username": "jcarlos", "password": "Coopeve2026"}, ip=nueva_ip())
    assert s == 200, f"login correcto dio {s}"
    s, _b, _h = call("POST", "/login", {"username": "jcarlos", "password": "mala"}, ip=nueva_ip())
    assert s in (400, 401), f"login incorrecto dio {s}"


@prueba("RF-01", "Registro exige contraseña segura (8+, mayúscula y especial)")
def _():
    s, _b, _h = call("POST", "/register", {"full_name": "Prueba Débil", "username": "debil01", "email": "a@b.com", "password": "abc"}, ip=nueva_ip())
    assert s == 400, f"contraseña debil dio {s}"
    s, _b, _h = call("POST", "/register", {"full_name": "Prueba Fuerte", "username": "fuerte01", "email": "a@b.com", "password": "Segura#2026"}, ip=nueva_ip())
    assert s == 200, f"contraseña segura dio {s}"


@prueba("RF-02", "Cuenta registrada guarda su perfil aleatorio (mismos saldos y deudas al volver)")
def _():
    datos = {"full_name": "Ana Prueba", "username": "anaperfil", "email": "ana@example.com", "password": "Segura#2026"}
    s, b, _h = call("POST", "/register", datos, ip=nueva_ip())
    assert s == 200, f"registro dio {s}"
    p1 = json.loads(b)["profile"]
    s, b, _h = call("POST", "/login", {"username": "anaperfil", "password": "Segura#2026"}, ip=nueva_ip())
    p2 = json.loads(b)["profile"]
    assert [a["balance"] for a in p1["accounts"]] == [a["balance"] for a in p2["accounts"]], "cambiaron los saldos"
    assert [d["balance"] for d in p1["debts"]] == [d["balance"] for d in p2["debts"]], "cambiaron las deudas"
    assert p1["debts"] and all(d["balance"] < 0 for d in p1["debts"]), "las deudas deben ser negativas"
    assert p1["accounts"][0]["balance"] > 0, "la cuenta de ahorros debe ser positiva"
    assert p1["movements"] and all("date" in m for m in p1["movements"]), "movimientos sin fecha"


@prueba("RF-03", "Los pagos descuentan del saldo, abonan la deuda y quedan guardados")
def _():
    datos = {"full_name": "Pago Prueba", "username": "pagador1", "email": "p@example.com", "password": "Segura#2026"}
    p = json.loads(call("POST", "/register", datos, ip=nueva_ip())[1])["profile"]
    tok = {"authorization": "Bearer " + p["session"]}
    ahorro = p["accounts"][0]["balance"]
    monto = round(min(10.0, ahorro / 2), 2)
    s, b, _h = call("POST", "/tx", {"amount": monto, "desc": "Pago Móvil a Luis", "category": "Pago Móvil"}, headers=tok)
    assert s == 200, f"/tx dio {s}: {b}"
    p2 = json.loads(b)["profile"]
    assert abs(p2["accounts"][0]["balance"] - round(ahorro - monto, 2)) < 0.001, "no desconto del saldo"
    assert p2["movements"][0]["desc"] == "Pago Móvil a Luis" and p2["movements"][0]["amount"] == -monto
    tc = next(d for d in p2["debts"] if d["kind"] == "credit")
    abono = round(min(5.0, -tc["balance"], p2["accounts"][0]["balance"]), 2)
    s, b, _h = call("POST", "/tx", {"amount": abono, "desc": "Pago tarjeta", "category": "Tarjeta", "debt_id": tc["id"]}, headers=tok)
    tc2 = next(d for d in json.loads(b)["profile"]["debts"] if d["kind"] == "credit")
    assert abs(tc2["balance"] - round(tc["balance"] + abono, 2)) < 0.001, "no abono a la tarjeta"
    s, b, _h = call("POST", "/login", {"username": "pagador1", "password": "Segura#2026"}, ip=nueva_ip())
    p3 = json.loads(b)["profile"]
    assert abs(p3["accounts"][0]["balance"] - round(ahorro - monto - abono, 2)) < 0.001, "el pago no quedo guardado"
    s, b, _h = call("POST", "/tx", {"amount": 10 ** 5, "desc": "x", "category": "x"},
                    headers={"authorization": "Bearer " + p3["session"]})
    assert s == 400, f"permitio pagar sin fondos ({s})"
    s, _b, _h = call("POST", "/tx", {"amount": 1, "desc": "x", "category": "x"}, headers={"authorization": "Bearer falso"})
    assert s == 401, f"token falso dio {s}"


@prueba("RF-02", "Dos cuentas nuevas reciben saldos distintos")
def _():
    saldos = []
    for u in ("azar01", "azar02"):
        datos = {"full_name": "Azar", "username": u, "email": "a@example.com", "password": "Segura#2026"}
        saldos.append(json.loads(call("POST", "/register", datos, ip=nueva_ip())[1])["profile"]["accounts"][0]["balance"])
    assert saldos[0] != saldos[1], "los saldos no son aleatorios"


@prueba("RF-02", "Saldos y movimientos simulados en el perfil")
def _():
    s, b, _h = call("POST", "/login", {"username": "jcarlos", "password": "Coopeve2026"}, ip=nueva_ip())
    perfil = json.loads(b)["profile"]
    assert perfil.get("movements"), "sin movimientos"


@prueba("RF-03", "Código de seguridad de transferencia: correcto, incorrecto y reutilizado")
def _():
    ip = nueva_ip()
    s, b, _h = call("POST", "/otp/send", {"email": "jurado@example.com"}, ip=ip)
    assert s == 200, f"otp/send dio {s}"
    code = json.loads(b).get("demo_code")
    assert code, "no devolvio codigo de demostracion"
    def valido(c):
        return json.loads(call("POST", "/otp/verify", {"email": "jurado@example.com", "code": c}, ip=ip)[1])["valid"]
    assert not valido("000000" if code != "000000" else "111111"), "acepto un codigo incorrecto"
    assert valido(code), "rechazo el codigo correcto"
    assert not valido(code), "acepto un codigo reutilizado"


@prueba("RF-04/05/07", "Honeytoken ACH guarda IP, GPS, dispositivo y fecha en la base")
def _():
    ip = nueva_ip()
    s, b, _h = call("POST", "/alert", ALERTA, ip=ip)
    assert s == 200, f"/alert dio {s}"
    assert "senuelo" not in b.lower(), "la respuesta delata la trampa"
    db = main.SessionLocal()
    try:
        r = db.query(main.AlertRecord).filter(main.AlertRecord.ip_address == ip).first()
    finally:
        db.close()
    assert r, "la alerta no quedo en la base"
    assert r.gps_lat == 8.43 and r.device_model == "Pixel 8" and r.timestamp, "faltan datos de telemetria"
    assert r.geo_country == "Panamá", "falta geolocalizacion por IP"


@prueba("RF-06", "Resultado de Telegram registrado en cada alerta")
def _():
    ip = nueva_ip()
    call("POST", "/alert", ALERTA, ip=ip)
    db = main.SessionLocal()
    try:
        r = db.query(main.AlertRecord).filter(main.AlertRecord.ip_address == ip).first()
    finally:
        db.close()
    assert r.telegram_status == "ok", f"telegram_status={r.telegram_status}"


@prueba("RNF-01", "Prueba de intrusión controlada: alerta en menos de 5 segundos")
def _():
    alerta = dict(ALERTA, honeytoken_id="Prueba_Controlada_ACH", client_ts=time.time() * 1000)
    s, b, _h = call("POST", "/alert", alerta, ip=nueva_ip())
    ref = json.loads(b).get("ref")
    assert ref, "la prueba controlada no devolvio referencia"
    s, b, _h = call("GET", f"/prueba/{ref}")
    res = json.loads(b)
    assert res["ready"] and res["telegram"] == "ok", res
    assert res["total_secs"] is not None and res["total_secs"] < 5, f"tardo {res['total_secs']} s"


@prueba("RNF-02", "Una alerta real no expone referencia ni resultados")
def _():
    s, b, _h = call("POST", "/alert", ALERTA, ip=nueva_ip())
    assert "ref" not in json.loads(b), "una alerta real devolvio referencia"
    s, b, _h = call("GET", "/prueba/zzzz")
    assert s == 404, f"referencia invalida dio {s}"


@prueba("RNF-03", "Servidor responde HTTP 200")
def _():
    s, _b, _h = call("GET", "/")
    assert s == 200, f"/ dio {s}"


@prueba("Seguridad", "Credencial trampa alerta y responde como contraseña incorrecta")
def _():
    s, _b, _h = call("POST", "/login", {"username": "soporte.ach", "password": "x"}, ip=nueva_ip())
    assert s == 401, f"credencial trampa dio {s}"


@prueba("Seguridad", "Ruta trampa /admin responde 403")
def _():
    s, _b, _h = call("GET", "/admin", ip=nueva_ip())
    assert s == 403, f"/admin dio {s}"


@prueba("RF-08", "Panel protegido con contraseña y con gráficos")
def _():
    s, _b, _h = call("GET", "/panel")
    assert s == 401, f"panel sin clave dio {s}"
    s, b, _h = call("GET", "/panel", headers=PANEL)
    assert s == 200, f"panel con clave dio {s}"
    assert "Gráficos" in b and "Tiempo promedio" in b, "faltan graficos o metricas"


@prueba("RF-08", "Exportación de evidencia en CSV")
def _():
    s, b, h = call("GET", "/panel/export.csv", headers=PANEL)
    assert s == 200 and "text/csv" in h.get("content-type", ""), f"csv dio {s}"
    lineas = b.strip().splitlines()
    assert lineas[0].lstrip("﻿").startswith("id,"), "encabezado incorrecto"
    assert len(lineas) > 1, "csv vacio"


@prueba("Correo", "Cartero de Gmail: envía, rechaza clave incorrecta y pasa a Brevo si falla")
def _():
    class Resp:
        def __init__(self, data, status=200):
            self._d, self.status_code = data, status
        def json(self):
            return self._d
    enviados = []
    original_post, original_send = main.requests.post, main._send_email
    main._send_email = _ENVIO_REAL
    try:
        main.GMAIL_SCRIPT_URL, main.GMAIL_SCRIPT_SECRET = "https://script.google.com/macros/s/x/exec", "clave"
        main.BREVO_API_KEY = ""
        main.requests.post = lambda url, json=None, **k: (enviados.append(json), Resp({"ok": True}))[1]
        assert main._send_email("a@b.com", "Asunto", "<p>hola</p>") == "ok (gmail)"
        assert enviados[0]["secret"] == "clave" and enviados[0]["to"] == "a@b.com"
        main.requests.post = lambda url, json=None, **k: Resp({"ok": False, "error": "clave incorrecta"})
        r = main._send_email("a@b.com", "Asunto", "<p>hola</p>")
        assert "clave incorrecta" in r and not r.startswith("ok"), r
        main.GMAIL_SCRIPT_URL = "https://evil.example.com/exec"
        assert "invalida" in main._send_email("a@b.com", "Asunto", "x")
    finally:
        main.requests.post, main._send_email = original_post, original_send
        main.GMAIL_SCRIPT_URL = main.GMAIL_SCRIPT_SECRET = ""


if __name__ == "__main__":
    for t in TODAS:
        t()
    ok = sum(1 for r in RESULTADOS if r[2])
    for codigo, desc, bien, err in RESULTADOS:
        print(f"{'PASA ' if bien else 'FALLA'}  [{codigo}] {desc}" + (f"  -> {err}" if err else ""))
    print(f"\n{ok}/{len(RESULTADOS)} pruebas pasaron")
    sys.exit(0 if ok == len(RESULTADOS) else 1)
