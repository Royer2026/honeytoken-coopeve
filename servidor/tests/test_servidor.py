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
import urllib.parse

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


_ip = [10]


def call(method, path, body=None, headers=None, ip=None):
    """Cliente ASGI minimo: llama a la app sin red."""
    # body puede ser un dict (JSON) o bytes ya codificados (formularios del panel).
    raw = body if isinstance(body, bytes) else (json.dumps(body).encode() if body is not None else b"")
    hdrs = [(b"host", b"test"), (b"user-agent", b"PruebaAutomatica/1.0")]
    if body is not None and not isinstance(body, bytes):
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


FORM = {"content-type": "application/x-www-form-urlencoded"}


def panel_login(clave="clave-de-prueba", usuario="seguridad", ip=None):
    """Inicia sesion en el panel con el formulario; devuelve (estado, cabecera cookie)."""
    s, _b, h = call("POST", "/panel/login", urllib.parse.urlencode({"user": usuario, "password": clave}).encode(), FORM, ip=ip)
    ck = h.get("set-cookie", "").split(";")[0]
    return s, ({"cookie": ck} if ck else {})


PANEL = panel_login()[1]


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
    s, _b, _h = call("POST", "/register", {"full_name": "Prueba Fuerte", "username": "fuerte01", "email": "fuerte01@b.com", "password": "Segura#2026"}, ip=nueva_ip())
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
        datos = {"full_name": "Azar", "username": u, "email": f"{u}@example.com", "password": "Segura#2026"}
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
    s, _b, h = call("GET", "/panel", headers={"accept": "text/html"})
    assert s == 303 and h.get("location") == "/panel/login", "un navegador sin sesion debe ir al formulario"
    basic = {"authorization": "Basic " + base64.b64encode(b"seguridad:clave-de-prueba").decode()}
    assert call("GET", "/panel", headers=basic)[0] == 401, "ya no debe aceptar la clave guardada del navegador"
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


def esperar_alerta(ip, prefijo, segundos=4):
    """Las alertas del middleware y del panel se guardan en otro hilo: se espera un poco."""
    import time as _t
    fin = _t.time() + segundos
    while _t.time() < fin:
        db = main.SessionLocal()
        try:
            r = db.query(main.AlertRecord).filter(main.AlertRecord.ip_address == ip,
                                                  main.AlertRecord.honeytoken_id.like(prefijo + "%")).first()
        finally:
            db.close()
        if r:
            return r
        _t.sleep(0.1)
    return None


@prueba("Señuelo", "API key falsa: responde 401 creíble y dispara alerta")
def _():
    key = next(iter(main.HONEY_API_KEYS))
    ip = nueva_ip()
    s, b, _h = call("GET", "/api/v1/cuentas", headers={"x-api-key": key}, ip=ip)
    assert s == 401 and "revocada" in b, f"{s} {b}"
    assert esperar_alerta(ip, "API_Key_Trampa"), "no se registro la alerta de API key"
    s, b, _h = call("GET", "/api/v1/cuentas", ip=nueva_ip())
    assert s == 401 and "X-API-Key" in b, "sin clave debe pedirla como una API real"


@prueba("Señuelo", "Documento trampa: avisa al descargarlo y al abrirlo")
def _():
    import io, zipfile
    ip = nueva_ip()
    s, b, h = call("GET", main.DOC_TRAP_PATH, ip=ip)
    assert s == 200 and "wordprocessingml" in h.get("content-type", ""), f"descarga dio {s}"
    r = esperar_alerta(ip, "Documento_Trampa:descarga")
    assert r, "la descarga no genero alerta"
    # el Word debe enlazar el membrete del servidor (asi avisa al abrirse)
    st, raw = None, None
    import asyncio as _a
    ip2 = nueva_ip()
    s2, _b2, h2 = call("GET", main.DOC_BEACON_PATH + "?d=abcd1234", ip=ip2)
    assert s2 == 200 and h2.get("content-type") == "image/png", "el membrete no responde"
    assert esperar_alerta(ip2, "Documento_Trampa:abierto:abcd1234"), "abrir el documento no genero alerta"
    doc = main.build_trap_docx("https://x.test/media/membrete-coopeve.png?d=1")
    z = zipfile.ZipFile(io.BytesIO(doc))
    rels = z.read("word/_rels/document.xml.rels").decode()
    assert 'TargetMode="External"' in rels and "membrete-coopeve.png" in rels, "falta el enlace externo"
    assert "soporte.ach" in z.read("word/document.xml").decode(), "faltan las credenciales falsas"


@prueba("Seguridad", "Panel: 5 claves erróneas bloquean la IP y disparan alerta")
def _():
    ip = nueva_ip()
    for i in range(main.PANEL_MAX_FAILS - 1):
        s, ck = panel_login("incorrecta", ip=ip)
        assert s == 401 and not ck, f"intento {i + 1} dio {s}"
    s, _ck = panel_login("incorrecta", ip=ip)
    assert s == 429, f"el quinto intento debia bloquear y dio {s}"
    s, _ck = panel_login(ip=ip)
    assert s == 429, "bloqueada, ni con la clave correcta debe entrar"
    assert esperar_alerta(ip, "Fuerza_Bruta_Panel"), "no hubo alerta de fuerza bruta"
    s, ck = panel_login(ip=nueva_ip())
    assert s == 303 and call("GET", "/panel", headers=ck)[0] == 200, "otra IP debe poder entrar"
    assert call("POST", "/panel/logout", headers=ck)[0] == 303
    assert call("GET", "/panel", headers=ck)[0] == 401, "la sesion sigue viva tras cerrar sesion"


@prueba("RF-05", "Huella del atacante: tipo de cliente, idioma, pantalla y tiempo en la app")
def _():
    assert main.classify_client("sqlmap/1.7#stable (https://sqlmap.org)").startswith("Herramienta")
    assert main.classify_client("curl/8.4.0") == "Herramienta automatizada · curl"
    assert "Chrome" in main.classify_client("Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/131.0 Safari/537.36")
    ip = nueva_ip()
    datos = dict(ALERTA, client_lang="es-PA", screen="412x915", dwell_secs=83, referrer="https://wa.me/")
    s, _b, _h = call("POST", "/alert", datos, ip=ip)
    assert s == 200
    db = main.SessionLocal()
    try:
        r = db.query(main.AlertRecord).filter(main.AlertRecord.ip_address == ip).first()
    finally:
        db.close()
    assert r.client_lang == "es-PA" and r.screen == "412x915" and r.dwell_secs == 83, "faltan datos de huella"
    assert r.client_kind and r.referrer == "https://wa.me/"
    s, b, _h = call("GET", "/panel", headers=PANEL)
    assert "Mapa de ataques" in b and "Huella del cliente" in b, "el panel no muestra mapa o huella"


@prueba("Señuelo", "Portal de colaboradores y exportación masiva quedan registrados con su severidad")
def _():
    for token, grupo, sev in (("Portal_Colaboradores:COOP-01234", "Portal de colaboradores (app)", "Crítica"),
                              ("Exportacion_Masiva", "Exportación masiva (app)", "Alta")):
        ip = nueva_ip()
        datos = dict(ALERTA, honeytoken_id=token, gps_lat=None, gps_long=None,
                     alert_email="código COOP-01234 · clave Ab••••z (8 caract.)")
        s, _b, _h = call("POST", "/alert", datos, ip=ip)
        assert s == 200
        db = main.SessionLocal()
        try:
            r = db.query(main.AlertRecord).filter(main.AlertRecord.ip_address == ip).first()
        finally:
            db.close()
        assert r and r.honeytoken_id == token, f"no se guardo {token}"
        assert main._decoy_group(token) == grupo and main._severity(token)[0] == sev


QA = [{"question": "¿Nombre de su madre?", "answer": "María José"},
      {"question": "¿Nombre de su abuela paterna?", "answer": "Rosa"}]


def _registrar(usuario):
    datos = {"full_name": "Cliente Prueba", "email": f"{usuario}@example.com", "username": usuario,
             "password": "Segura#2026", "phone": "6382-4449", "security": QA}
    s, b, _h = call("POST", "/register", datos)
    assert s == 200, f"registro respondio {s}: {b}"
    return json.loads(b)["profile"]


@prueba("Perfil", "Registro con celular y preguntas de seguridad (respuestas nunca se devuelven)")
def _():
    p = _registrar("perfil1")
    assert p["phone"] == "63824449", "no guardo el celular"
    assert p["securityQuestions"] == [q["question"] for q in QA], "no devuelve las preguntas"
    assert "Rosa" not in json.dumps(p) and "security_qa" not in p, "se filtraron las respuestas"


@prueba("Perfil", "Modificar datos exige contraseña o respuestas correctas")
def _():
    p = _registrar("perfil2")
    auth = {"authorization": "Bearer " + p["session"]}
    s, _b, _h = call("POST", "/profile/update", {"address": "David, Chiriquí"}, headers=auth)
    assert s == 403, f"sin verificacion respondio {s}"
    s, _b, _h = call("POST", "/profile/update", {"password": "Otra#2026", "address": "X"}, headers=auth)
    assert s == 403, "acepto una contraseña incorrecta"
    s, b, _h = call("POST", "/profile/update", {"password": "Segura#2026", "address": "David, Chiriquí"}, headers=auth)
    assert s == 200 and json.loads(b)["profile"]["address"] == "David, Chiriquí", "no guardo con contraseña"
    s, b, _h = call("POST", "/profile/update", {"answers": ["maria jose", "ROSA"], "phone": "6111-2222"}, headers=auth)
    assert s == 200 and json.loads(b)["profile"]["phone"] == "61112222", "no acepto las respuestas"
    s, _b, _h = call("POST", "/profile/update", {"answers": ["Ana", "Rosa"], "phone": "6000-0000"}, headers=auth)
    assert s == 403, "acepto una respuesta incorrecta"
    s, _b, _h = call("POST", "/profile/update", {"address": "X"})
    assert s == 401, "sin sesion deberia ser 401"


@prueba("Perfil", "Pago automático se activa y se quita por servicio")
def _():
    p = _registrar("perfil3")
    auth = {"authorization": "Bearer " + p["session"]}
    s, b, _h = call("POST", "/autopay", {"service_id": "agua", "enabled": True, "contract": "10458823"}, headers=auth)
    assert s == 200 and json.loads(b)["profile"]["autopay"]["agua"]["contract"] == "10458823"
    s, b, _h = call("POST", "/login", {"username": "perfil3", "password": "Segura#2026"})
    p2 = json.loads(b)["profile"]
    assert "agua" in p2["autopay"], "no quedo guardado al volver a entrar"
    auth = {"authorization": "Bearer " + p2["session"]}
    s, b, _h = call("POST", "/autopay", {"service_id": "agua", "enabled": False}, headers=auth)
    assert s == 200 and "agua" not in json.loads(b)["profile"]["autopay"]


@prueba("Perfil", "No se repite el correo en otra cuenta (registro ni edición)")
def _():
    _registrar("correo1")
    datos = {"full_name": "Otro Cliente", "email": "CORREO1@example.com", "username": "correo2",
             "password": "Segura#2026", "phone": "6382-4449", "security": QA}
    s, b, _h = call("POST", "/register", datos)
    assert s == 409 and "correo" in b, f"acepto un correo repetido: {s} {b}"
    p = _registrar("correo3")
    auth = {"authorization": "Bearer " + p["session"]}
    s, _b, _h = call("POST", "/profile/update", {"password": "Segura#2026", "email": "correo1@example.com"}, headers=auth)
    assert s == 409, f"permitio cambiar a un correo ajeno: {s}"


@prueba("Pagos", "Pago Móvil: máximo B/.500 por envío y B/.500 acumulados al día")
def _():
    p = _registrar("pmlimite")
    auth = {"authorization": "Bearer " + p["session"]}
    tx = lambda m: call("POST", "/tx", {"amount": m, "desc": "Pago Móvil a Ana", "category": "Pago Móvil"}, headers=auth)
    s, b, _h = tx(500.01)
    assert s == 400 and "transacción" in b, f"permitio mas del maximo por envio: {s}"
    assert tx(300)[0] == 200 and tx(200)[0] == 200, "rechazo envios dentro del limite"
    s, b, _h = tx(20)
    assert s == 400 and "diario" in b, f"permitio superar el limite diario: {s} {b}"
    s, _b, _h = call("POST", "/tx", {"amount": 20, "desc": "Netflix", "category": "Servicios"}, headers=auth)
    assert s == 200, "el limite de Pago Móvil no debe afectar otros pagos"


@prueba("Perfil", "Recuperar clave: preguntas, código al correo y contraseña nueva")
def _():
    _registrar("recupera1")
    ip = nueva_ip()
    s, b, _h = call("POST", "/recover/start", {"username": "recupera1"}, ip=ip)
    assert json.loads(b)["questions"] == [q["question"] for q in QA]
    s, b, _h = call("POST", "/recover/start", {"username": "no.existe"}, ip=ip)
    assert s == 200 and len(json.loads(b)["questions"]) == 2, "debe responder igual a un usuario inexistente"
    s, _b, _h = call("POST", "/recover/reset", {"username": "recupera1", "code": "000000", "password": "Nueva#2027"}, ip=ip)
    assert s == 403, "permitio cambiar la clave sin responder las preguntas"
    s, _b, _h = call("POST", "/recover/verify", {"username": "recupera1", "answers": ["Ana", "Rosa"]}, ip=ip)
    assert s == 403, "acepto respuestas incorrectas"
    s, b, _h = call("POST", "/recover/verify", {"username": "recupera1", "answers": ["maría josé", "rosa"]}, ip=ip)
    assert s == 200, f"respuestas correctas devolvieron {s}: {b}"
    code = json.loads(b)["demo_code"]
    s, _b, _h = call("POST", "/recover/reset", {"username": "recupera1", "code": "999999" if code != "999999" else "111111", "password": "Nueva#2027"}, ip=ip)
    assert s == 400, "acepto un codigo incorrecto"
    s, b, _h = call("POST", "/recover/reset", {"username": "recupera1", "code": code, "password": "Nueva#2027"}, ip=ip)
    assert s == 200, f"reset devolvio {s}: {b}"
    assert call("POST", "/login", {"username": "recupera1", "password": "Segura#2026"})[0] == 401, "la clave vieja sigue sirviendo"
    assert call("POST", "/login", {"username": "recupera1", "password": "Nueva#2027"})[0] == 200, "la clave nueva no sirve"


@prueba("Soporte", "Chat: el cliente escribe, el asesor responde desde el panel y la app lo recibe")
def _():
    conv = "conv_prueba_1234567890"
    avisos = []
    main._send_telegram, antes = (lambda msg: avisos.append(msg) or "ok"), main._send_telegram
    try:
        s, b, _h = call("POST", "/chat/send", {"conv": conv, "name": "Cliente Prueba", "text": "Necesito ayuda"}, ip=nueva_ip())
        assert s == 200, f"envio respondio {s}"
    finally:
        main._send_telegram = antes
    assert avisos and "Chat de soporte" in avisos[0], "no aviso al equipo por Telegram"
    s, _b, _h = call("POST", f"/panel/chat/{conv}", None)
    assert s == 401, "el panel de chat debe pedir clave"
    hdr = dict(PANEL, **FORM)
    form = urllib.parse.urlencode({"text": "Hola, soy su asesor"}).encode()
    s, _b, _h = call("POST", f"/panel/chat/{conv}", form, hdr)
    assert s == 303, f"respuesta del asesor devolvio {s}"
    s, b, _h = call("GET", f"/chat/{conv}")
    msgs = json.loads(b)["messages"]
    assert [m["sender"] for m in msgs] == ["cliente", "asesor"], f"mensajes: {msgs}"
    s, b, _h = call("GET", f"/chat/{conv}?after={msgs[0]['id']}")
    assert len(json.loads(b)["messages"]) == 1, "after no filtra"
    s, b, _h = call("GET", "/panel/chat", headers=PANEL)
    assert "Hola, soy su asesor" in b and "Cliente Prueba" in b


@prueba("Perfil", "Avisos de seguridad llegan al correo del cliente y a la campana")
def _():
    import time as _t
    enviados = []
    main._send_email, antes = (lambda to, asunto, cuerpo: enviados.append((to, asunto)) or "ok (prueba)"), main._send_email
    esperar = lambda n: [_t.sleep(0.05) for _ in range(60) if len(enviados) < n]
    try:
        _registrar("avisos1")
        s, b, _h = call("POST", "/login", {"username": "avisos1", "password": "Segura#2026"})
        p = json.loads(b)["profile"]
        assert p["notices"][0]["title"] == "Nuevo inicio de sesión", "el login no quedo en la campana"
        esperar(1)
        assert ("avisos1@example.com", "[Coopeve] Nuevo inicio de sesión") in enviados, f"correos: {enviados}"
        auth = {"authorization": "Bearer " + p["session"]}
        s, b, _h = call("POST", "/tx", {"amount": 12.5, "desc": "Pago Móvil a Ana", "category": "Pago Móvil"}, headers=auth)
        assert json.loads(b)["profile"]["notices"][0]["title"] == "Pago Móvil enviado"
        s, b, _h = call("POST", "/card/event", {"card_id": "card_1", "action": "freeze"}, headers=auth)
        assert s == 200 and json.loads(b)["profile"]["notices"][0]["title"] == "Tarjeta congelada"
        assert "card_1" in json.loads(b)["profile"]["frozen_cards"]
        enviados.clear()
        s, b, _h = call("POST", "/profile/update", {"password": "Segura#2026", "email": "nuevo.avisos1@example.com"}, headers=auth)
        assert s == 200
        esperar(2)
        destinos = {to for to, _a in enviados}
        assert {"avisos1@example.com", "nuevo.avisos1@example.com"} <= destinos, "debe avisar al correo viejo y al nuevo"
        enviados.clear()
        ip = nueva_ip()
        call("POST", "/alert", dict(ALERTA, alert_email="nuevo.avisos1@example.com"), ip=ip)
        esperar_alerta(ip, "Acceso_Servidor_ACH")
        assert all(to != "nuevo.avisos1@example.com" for to, _a in enviados), "una trampa no debe avisar a la cuenta"
    finally:
        main._send_email = antes


@prueba("Seguridad", "Activar un señuelo suspende la cuenta; el panel la reactiva")
def _():
    p = _registrar("bloqueo1")
    auth = {"authorization": "Bearer " + p["session"]}
    # El usuario con sesion activa la trampa ACH -> se suspende su cuenta
    s, b, _h = call("POST", "/alert", dict(ALERTA, honeytoken_id="Acceso_Servidor_ACH"), headers=auth, ip=nueva_ip())
    assert s == 200 and json.loads(b).get("locked") is True, f"no suspendio la cuenta: {b}"
    assert main.is_blocked("bloqueo1"), "la cuenta no quedo marcada como bloqueada"
    # La sesion quedo cerrada
    s, _b, _h = call("POST", "/tx", {"amount": 1, "desc": "x", "category": "x"}, headers=auth)
    assert s == 401, "la sesion deberia estar cerrada"
    # Con la clave correcta ya no entra: mensaje de soporte
    s, b, _h = call("POST", "/login", {"username": "bloqueo1", "password": "Segura#2026"})
    assert s == 403 and "soporte" in b.lower(), f"deberia pedir contactar a soporte: {s} {b}"
    # Aparece en el panel
    assert "Cuentas suspendidas por seguridad" in call("GET", "/panel", headers=PANEL)[1]
    # Reactivar desde el panel: pide un codigo enviado al correo del administrador
    main.ALERT_EMAIL_TO, _ae = "admin@example.com", main.ALERT_EMAIL_TO
    try:
        assert call("POST", "/panel/accounts/bloqueo1/unblock", {"code": "000000"})[0] == 401, "sin sesion no se reactiva"
        s, b, _h = call("POST", "/panel/accounts/bloqueo1/code", None, headers=PANEL)
        code = json.loads(b)["demo_code"]
        malo = "000000" if code != "000000" else "111111"
        assert call("POST", "/panel/accounts/bloqueo1/unblock", {"code": malo}, headers=PANEL)[0] == 400, "acepto un codigo incorrecto"
        s, _b, _h = call("POST", "/panel/accounts/bloqueo1/unblock", {"code": code}, headers=PANEL)
        assert s == 200 and not main.is_blocked("bloqueo1"), "no se reactivo con el codigo correcto"
    finally:
        main.ALERT_EMAIL_TO = _ae
    # Reactivada: entra, pero debe crear una contraseña nueva
    s, b, _h = call("POST", "/login", {"username": "bloqueo1", "password": "Segura#2026"})
    assert s == 200, f"tras reactivar deberia entrar y dio {s}"
    p2 = json.loads(b)["profile"]
    assert p2["mustChangePassword"] is True, "deberia exigir cambio de contraseña"
    auth2 = {"authorization": "Bearer " + p2["session"]}
    s, _b, _h = call("POST", "/password/change", {"password": "Segura#2026"}, headers=auth2)
    assert s == 400, "no debe aceptar la misma contraseña"
    s, b, _h = call("POST", "/password/change", {"password": "Nueva#2099"}, headers=auth2)
    assert s == 200 and json.loads(b)["profile"]["mustChangePassword"] is False, "no quito el cambio pendiente"
    # Entra con la nueva y ya no pide cambio
    s, b, _h = call("POST", "/login", {"username": "bloqueo1", "password": "Nueva#2099"})
    assert s == 200 and json.loads(b)["profile"]["mustChangePassword"] is False
    # Sin cambio pendiente, el endpoint no permite cambiar sin verificacion
    auth3 = {"authorization": "Bearer " + json.loads(b)["profile"]["session"]}
    assert call("POST", "/password/change", {"password": "Otra#2099"}, headers=auth3)[0] == 400
    # Una trampa sin sesion (curl) NO bloquea ninguna cuenta
    call("POST", "/alert", dict(ALERTA, honeytoken_id="Acceso_Servidor_ACH"), ip=nueva_ip())
    assert not main.is_blocked("bloqueo1"), "una trampa sin sesion no debe bloquear"


@prueba("Panel", "Apagar una trampa exige código al correo; apagada no alerta; encender es directo")
def _():
    main.ALERT_EMAIL_TO, antes = "seguridad@example.com", main.ALERT_EMAIL_TO
    try:
        assert call("POST", "/panel/traps/ach/off", {"code": "123456"})[0] == 401, "sin sesion no se apaga"
        s, b, _h = call("POST", "/panel/traps/ach/off", {"code": "000000"}, headers=PANEL)
        assert s == 400, "apago sin pedir codigo"
        s, b, _h = call("POST", "/panel/traps/ach/code", None, headers=PANEL)
        code = json.loads(b)["demo_code"]
        s, _b, _h = call("POST", "/panel/traps/ach/off", {"code": code}, headers=PANEL)
        assert s == 200 and not main.trap_enabled("Acceso_Servidor_ACH"), "no se apago"
        ip = nueva_ip()
        call("POST", "/alert", dict(ALERTA, honeytoken_id="Acceso_Servidor_ACH"), ip=ip)
        assert not esperar_alerta(ip, "Acceso_Servidor_ACH", 1.5), "una trampa apagada genero alerta"
        assert "Apagada" in call("GET", "/panel", headers=PANEL)[1]
        assert call("POST", "/panel/traps/ach/on", None, headers=PANEL)[0] == 200 and main.trap_enabled("Acceso_Servidor_ACH")
    finally:
        main.ALERT_EMAIL_TO = antes
        main.set_trap("ach", True)


@prueba("Panel", "Monitor en vivo: conectados, visitas y tiempo conectado")
def _():
    sid = "visita_prueba_000001"
    assert call("POST", "/presence", {"sid": "x"})[0] == 422, "acepto un id invalido"
    assert call("POST", "/presence", {"sid": sid})[0] == 200
    assert call("POST", "/presence", {"sid": sid, "logged": True})[0] == 200
    s, b, _h = call("GET", "/panel/live.json", headers=PANEL)
    d = json.loads(b)
    assert s == 200 and d["online"] >= 1 and d["online_logged"] >= 1 and len(d["series"]) == 60
    call("POST", "/presence", {"sid": sid, "bye": True})
    d2 = json.loads(call("GET", "/panel/live.json", headers=PANEL)[1])
    assert d2["online"] == d["online"] - 1, "al cerrar la app debe salir de conectados"
    assert call("GET", "/panel/live.json")[0] == 401


if __name__ == "__main__":
    for t in TODAS:
        t()
    ok = sum(1 for r in RESULTADOS if r[2])
    for codigo, desc, bien, err in RESULTADOS:
        print(f"{'PASA ' if bien else 'FALLA'}  [{codigo}] {desc}" + (f"  -> {err}" if err else ""))
    print(f"\n{ok}/{len(RESULTADOS)} pruebas pasaron")
    sys.exit(0 if ok == len(RESULTADOS) else 1)
