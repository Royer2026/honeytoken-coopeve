from fastapi import FastAPI, Request, BackgroundTasks, HTTPException, Depends
from fastapi.responses import HTMLResponse, PlainTextResponse, JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from typing import Optional
from dotenv import load_dotenv
import sys
import os
import copy
import json
import random
import html
import time
import secrets
import hashlib
import re
import threading
from collections import defaultdict, deque

# Hacer que los print() se impriman al instante en los logs (sin buffer)
try:
    sys.stdout.reconfigure(line_buffering=True)
except Exception:
    pass
import smtplib
import ssl
from email.message import EmailMessage
import requests
import datetime
from sqlalchemy import create_engine, Column, Integer, String, Float, DateTime, Text, func
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker

# ---------------------------------------------------------------------------
# Configuracion / variables de entorno
# ---------------------------------------------------------------------------
load_dotenv()
TOKEN = os.getenv("TELEGRAM_TOKEN")
CHAT_ID = os.getenv("TELEGRAM_CHAT_ID")
DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./alerts.db")
# Render entrega las URL de PostgreSQL como "postgres://", pero SQLAlchemy
# necesita "postgresql://".
if DATABASE_URL.startswith("postgres://"):
    DATABASE_URL = "postgresql://" + DATABASE_URL[len("postgres://"):]
# Driver explicito: SQLAlchemy 2.1+ usa "psycopg" (v3) por defecto y
# requirements.txt instala psycopg2-binary. Sin esto el servidor no arranca.
if DATABASE_URL.startswith("postgresql://"):
    DATABASE_URL = "postgresql+psycopg2://" + DATABASE_URL[len("postgresql://"):]
IS_SQLITE = DATABASE_URL.startswith("sqlite")

# Panel web de alertas (/panel). Si no hay contrasena configurada, el panel
# queda apagado (responde 404).
PANEL_USER = os.getenv("PANEL_USER", "seguridad")
PANEL_PASSWORD = os.getenv("PANEL_PASSWORD")

# Credenciales trampa: cualquier intento de login con estos usuarios dispara
# una alerta (nadie legitimo los conoce; aparecen "olvidados" en la app web).
HONEY_USERS = {u.strip().lower() for u in os.getenv("HONEY_USERS", "soporte.ach,admin.ach").split(",") if u.strip()}

# Correo (Gmail SMTP por defecto) -> esta cuenta ENVIA (el "cartero")
SMTP_HOST = os.getenv("SMTP_HOST", "smtp.gmail.com")
SMTP_PORT = int(os.getenv("SMTP_PORT", "587"))
SMTP_USER = os.getenv("SMTP_USER")            # Gmail de la banca que envia
SMTP_PASSWORD = os.getenv("SMTP_PASSWORD")    # App Password de 16 caracteres
# Correo por defecto si la alerta no trae uno (respaldo del equipo de seguridad)
ALERT_EMAIL_TO = os.getenv("ALERT_EMAIL_TO")
BANK_NAME = os.getenv("BANK_NAME", "Coopeve")

# Brevo (API HTTP de correo). Render gratis bloquea SMTP, por eso se usa Brevo.
BREVO_API_KEY = os.getenv("BREVO_API_KEY")
# Cartero de Gmail (Google Apps Script): envia desde la propia cuenta de Gmail.
# Es la opcion preferida; Brevo y SMTP quedan como respaldo.
GMAIL_SCRIPT_URL = (os.getenv("GMAIL_SCRIPT_URL") or "").strip()
GMAIL_SCRIPT_SECRET = os.getenv("GMAIL_SCRIPT_SECRET") or ""

# ---------------------------------------------------------------------------
# Base de datos: SQLite en local, PostgreSQL en Render (permanente)
# ---------------------------------------------------------------------------
def _make_engine(url):
    sqlite = url.startswith("sqlite")
    return create_engine(
        url,
        connect_args={"check_same_thread": False} if sqlite else {},
        pool_pre_ping=True,
    )


DB_FALLBACK_URL = "sqlite:///./alerts.db"
DB_NOTE = ""   # se llena si hubo que usar la base de respaldo
try:
    engine = _make_engine(DATABASE_URL)
except Exception as e:   # p. ej. falta el driver de PostgreSQL
    print(f"[DB] No se pudo preparar {DATABASE_URL.split(':')[0]}: {e}. Uso SQLite de respaldo.")
    DB_NOTE = f"PostgreSQL no disponible ({type(e).__name__}); usando SQLite temporal"
    DATABASE_URL, IS_SQLITE = DB_FALLBACK_URL, True
    engine = _make_engine(DATABASE_URL)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


class AlertRecord(Base):
    __tablename__ = "alerts"
    id = Column(Integer, primary_key=True, index=True)
    honeytoken_id = Column(String)
    ip_address = Column(String)
    device_model = Column(String)
    device_brand = Column(String)   # marca/fabricante del equipo
    os_version = Column(String)
    user_agent = Column(String)     # navegador/cliente que hizo la peticion
    accept_language = Column(String)  # idioma preferido del atacante
    timezone = Column(String)       # zona horaria del dispositivo
    gps_lat = Column(Float)
    gps_long = Column(Float)
    geo_city = Column(String)       # geolocalizacion aproximada por IP
    geo_region = Column(String)
    geo_country = Column(String)
    geo_isp = Column(String)        # proveedor de internet
    alert_email = Column(String)    # correo de la cuenta usada por el atacante (solo dato)
    channel = Column(String)        # canal por donde llego el atacante (qr, whatsapp...)
    timestamp = Column(DateTime, default=datetime.datetime.utcnow)
    status = Column(String, default="Pendiente")
    telegram_status = Column(String)  # resultado del envio por Telegram ("ok" o el error)
    email_status = Column(String)     # resultado del envio por correo ("ok" o el error)
    # Metricas de respuesta (RNF-01: la alerta debe llegar a Telegram en < 5 s)
    server_secs = Column(Float)       # desde que el servidor recibe la alerta hasta que Telegram confirma
    total_secs = Column(Float)        # desde el toque en el dispositivo hasta que Telegram confirma
    ref = Column(String)              # referencia para consultar el resultado de una prueba controlada
    # Huella extra del atacante
    client_kind = Column(String)      # "Navegador · Chrome", "Herramienta automatizada · curl"...
    client_lang = Column(String)      # idioma configurado en el equipo
    screen = Column(String)           # resolucion de pantalla
    dwell_secs = Column(Float)        # segundos que paso en la app antes de tocar el senuelo
    referrer = Column(String)         # desde que pagina llego
    geo_lat = Column(Float)           # coordenadas aproximadas por IP (para el mapa)
    geo_lon = Column(Float)


class User(Base):
    __tablename__ = "users"
    id = Column(Integer, primary_key=True, index=True)
    username = Column(String, unique=True, index=True)
    email = Column(String)
    password = Column(String)
    full_name = Column(String)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    # Perfil bancario ficticio generado al azar al registrarse (JSON). Se guarda
    # para que la cuenta muestre siempre los mismos saldos, deudas y tarjetas.
    profile_json = Column(Text)
    session_hash = Column(String)   # sha256 del token de sesion (para guardar pagos)


class BlockedAccount(Base):
    """Cuenta suspendida por activar un honeytoken. Se reactiva desde la consola."""
    __tablename__ = "blocked_accounts"
    username = Column(String, primary_key=True)
    email = Column(String)
    reason = Column(String)       # grupo del senuelo que la bloqueo
    token = Column(String)        # honeytoken_id exacto
    at = Column(DateTime)


class Setting(Base):
    """Ajustes del panel que deben sobrevivir reinicios (p. ej. trampas apagadas)."""
    __tablename__ = "settings"
    key = Column(String, primary_key=True)
    value = Column(Text)


class Visit(Base):
    """Una visita a la app (sin datos personales): para el monitor de conectados en vivo."""
    __tablename__ = "visits"
    sid = Column(String, primary_key=True)        # id aleatorio que genera la app al abrirse
    start = Column(DateTime, index=True)
    last = Column(DateTime, index=True)
    logged = Column(Integer, default=0)           # 1 si inicio sesion durante la visita
    kind = Column(String)                         # "Navegador · Chrome", "App Android"...


class ChatMessage(Base):
    """Chat de soporte: el cliente escribe desde la app y un asesor responde desde /panel/chat."""
    __tablename__ = "chat_messages"
    id = Column(Integer, primary_key=True, index=True)
    conv = Column(String, index=True)     # id aleatorio de la conversacion (lo genera la app)
    name = Column(String)                 # nombre del cliente
    sender = Column(String)               # "cliente" o "asesor"
    text = Column(Text)
    ts = Column(DateTime, default=datetime.datetime.utcnow)



def _use_sqlite_fallback(err):
    global engine, DATABASE_URL, IS_SQLITE, DB_NOTE
    print(f"[DB] PostgreSQL no responde: {err}. Uso SQLite de respaldo.")
    DB_NOTE = f"PostgreSQL no responde ({type(err).__name__}); usando SQLite temporal"
    DATABASE_URL, IS_SQLITE = DB_FALLBACK_URL, True
    engine = _make_engine(DATABASE_URL)
    SessionLocal.configure(bind=engine)


def _create_tables_with_retry(intentos: int = 10, espera: float = 3.0):
    """Crea las tablas; si la base aun no acepta conexiones (p. ej. PostgreSQL
    de Render recien creado), reintenta unos segundos en vez de caerse."""
    for i in range(1, intentos + 1):
        try:
            Base.metadata.create_all(bind=engine)
            return
        except Exception as e:
            if i == intentos:
                if IS_SQLITE:
                    raise
                # No tumbar el servidor (ni el despliegue) por la base: las
                # alertas por Telegram/correo siguen funcionando con SQLite.
                _use_sqlite_fallback(e)
                Base.metadata.create_all(bind=engine)
                return
            print(f"[DB] Base no disponible (intento {i}/{intentos}): {e}; reintento en {espera}s")
            time.sleep(espera)


_create_tables_with_retry()


def _migrate_alert_columns():
    """Agrega columnas nuevas a tablas 'alerts' ya existentes (SQLite o PostgreSQL).

    create_all() no modifica tablas creadas antes, asi que si la base ya
    existia (p. ej. alerts.db local) faltarian las columnas nuevas y los
    INSERT fallarian. Aqui las agregamos de forma segura si faltan.
    """
    nuevas = {
        "device_brand": "VARCHAR",
        "user_agent": "VARCHAR",
        "accept_language": "VARCHAR",
        "timezone": "VARCHAR",
        "geo_city": "VARCHAR",
        "geo_region": "VARCHAR",
        "geo_country": "VARCHAR",
        "geo_isp": "VARCHAR",
        "channel": "VARCHAR",
        "telegram_status": "VARCHAR",
        "email_status": "VARCHAR",
        "server_secs": "FLOAT",
        "total_secs": "FLOAT",
        "ref": "VARCHAR",
        "client_kind": "VARCHAR",
        "client_lang": "VARCHAR",
        "screen": "VARCHAR",
        "dwell_secs": "FLOAT",
        "referrer": "VARCHAR",
        "geo_lat": "FLOAT",
        "geo_lon": "FLOAT",
    }
    try:
        from sqlalchemy import inspect, text
        insp = inspect(engine)
        if "alerts" not in insp.get_table_names():
            return
        existentes = {c["name"] for c in insp.get_columns("alerts")}
        faltantes = {k: v for k, v in nuevas.items() if k not in existentes}
        if not faltantes:
            return
        with engine.begin() as conn:
            for nombre, tipo in faltantes.items():
                conn.execute(text(f"ALTER TABLE alerts ADD COLUMN {nombre} {tipo}"))
        print(f"[DB] Migracion: columnas agregadas -> {', '.join(faltantes)}")
    except Exception as e:
        print(f"[DB] Migracion omitida ({e})")


_migrate_alert_columns()


def _migrate_user_columns():
    """Agrega users.profile_json en bases creadas antes de esta version."""
    try:
        from sqlalchemy import inspect, text
        insp = inspect(engine)
        if "users" not in insp.get_table_names():
            return
        existentes = {c["name"] for c in insp.get_columns("users")}
        nuevas = {"profile_json": "TEXT", "session_hash": "VARCHAR"}
        with engine.begin() as conn:
            for col, tipo in nuevas.items():
                if col not in existentes:
                    conn.execute(text(f"ALTER TABLE users ADD COLUMN {col} {tipo}"))
                    print(f"[DB] Columna users.{col} agregada.")
    except Exception as e:
        print(f"[DB] No se pudo migrar users: {e}")


_migrate_user_columns()


def geo_lookup(ip: str) -> dict:
    """Geolocalizacion aproximada por IP (ciudad, pais, ISP) con ip-api.com.

    Servicio gratuito sin API key. Si falla o la IP es privada, devuelve vacio.
    """
    vacio = {"city": None, "region": None, "country": None, "isp": None, "lat": None, "lon": None}
    if not ip or ip in ("127.0.0.1", "::1", "testclient") or ip.startswith(("10.", "192.168.", "172.")):
        return vacio
    try:
        resp = requests.get(
            f"http://ip-api.com/json/{ip}",
            params={"fields": "status,city,regionName,country,isp,lat,lon"},
            timeout=8,
        )
        data = resp.json()
        if data.get("status") == "success":
            return {
                "city": data.get("city"),
                "region": data.get("regionName"),
                "country": data.get("country"),
                "isp": data.get("isp"),
                "lat": data.get("lat"),
                "lon": data.get("lon"),
            }
    except Exception as e:
        print(f"[GeoIP] error: {e}")
    return vacio

# ---------------------------------------------------------------------------
# App
# ---------------------------------------------------------------------------
app = FastAPI(title="HoneyToken Coopeve Server")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ---------------------------------------------------------------------------
# Datos bancarios base (demo). A cada usuario se le arma su perfil con esto,
# personalizando el nombre y el correo.
# ---------------------------------------------------------------------------
BASE_PROFILE = {
    "accounts": [
        {"id": "acc_ahorro", "type": "Cuenta de Ahorros", "number": "04-01 **** **** 4821", "currency": "PAB", "balance": 12500.00},
        {"id": "acc_corriente", "type": "Cuenta Corriente", "number": "04-01 **** **** 9033", "currency": "PAB", "balance": 3854.50},
        {"id": "acc_aportes", "type": "Cuenta de Aportaciones", "number": "04-05 **** **** 1174", "currency": "PAB", "balance": 2430.75},
    ],
    "cards": [
        {"id": "card_1", "brand": "VISA", "name": "Coopeve Clasica", "number": "4521 **** **** 7788", "expiry": "08/28", "type": "Debito"},
        {"id": "card_2", "brand": "Mastercard", "name": "Coopeve Oro", "number": "5312 **** **** 2043", "expiry": "11/27", "type": "Credito"},
    ],
    "movements": [],  # se generan con fechas recientes en build_profile()
}

# Movimientos demo: "days_ago" = hace cuantos dias ocurrieron. Asi la app
# siempre muestra actividad reciente (Hoy, Ayer, Esta semana...).
BASE_MOVEMENTS = [
    {"id": 1, "desc": "Supermercado Super 99", "days_ago": 0, "amount": -84.60, "currency": "PAB", "category": "Compras"},
    {"id": 2, "desc": "Pago salario Coopeve S.A.", "days_ago": 1, "amount": 1850.00, "currency": "PAB", "category": "Ingreso"},
    {"id": 3, "desc": "Netflix", "days_ago": 2, "amount": -12.99, "currency": "PAB", "category": "Suscripciones"},
    {"id": 4, "desc": "Pago Móvil a Luis Pérez", "days_ago": 3, "amount": -45.00, "currency": "PAB", "category": "Pago Móvil"},
    {"id": 5, "desc": "Gasolinera Terpel", "days_ago": 5, "amount": -30.00, "currency": "PAB", "category": "Combustible"},
    {"id": 6, "desc": "Depósito en efectivo", "days_ago": 9, "amount": 500.00, "currency": "PAB", "category": "Ingreso"},
    {"id": 7, "desc": "Farmacia Arrocha", "days_ago": 12, "amount": -27.35, "currency": "PAB", "category": "Salud"},
]


def recent_movements() -> list:
    # Hora de Panama (UTC-5, sin horario de verano)
    hoy = (datetime.datetime.utcnow() - datetime.timedelta(hours=5)).date()
    movs = []
    for m in BASE_MOVEMENTS:
        item = {k: v for k, v in m.items() if k != "days_ago"}
        item["date"] = (hoy - datetime.timedelta(days=m["days_ago"])).isoformat()
        movs.append(item)
    return movs

# Usuario demo que siempre existe (sin correo propio -> usa el de respaldo)
DEMO_USERS = {
    "jcarlos": {"password": "Coopeve2026", "email": ALERT_EMAIL_TO or "", "full_name": "Juan Carlos Vargas"},
}


# ---------------------------------------------------------------------------
# Perfil bancario aleatorio y realista (Panama, B/. = USD)
# ---------------------------------------------------------------------------
def _cuota(principal: float, tasa_anual: float, meses: int) -> float:
    """Cuota mensual fija de un prestamo (sistema frances)."""
    i = tasa_anual / 100 / 12
    return round(principal * i / (1 - (1 + i) ** -meses), 2)


def _num(rng, prefijo: str) -> str:
    return f"{prefijo} **** **** {rng.randint(1000, 9999)}"


def generate_profile(rng: random.Random = None) -> dict:
    """Crea saldos, deudas, tarjetas y movimientos plausibles para un cliente.

    Las cuentas de deposito tienen saldo positivo (la corriente puede estar en
    sobregiro) y las deudas (prestamos y saldo de tarjeta) van en negativo.
    """
    rng = rng or random.Random()
    r2 = lambda x: round(x, 2)
    salario = rng.choice(range(650, 4201, 25))           # salario mensual
    quincena = r2(salario / 2)

    # --- Cuentas de deposito ---
    ahorro = r2(min(salario * rng.lognormvariate(0.6, 0.8), 60000))
    ahorro = max(ahorro, r2(rng.uniform(35, 180)))
    if rng.random() < 0.25:   # sobregiro en la cuenta corriente
        corriente = -r2(rng.uniform(45, 480))
    else:
        corriente = r2(rng.uniform(60, salario * 1.4))
    accounts = [
        {"id": "acc_ahorro", "type": "Cuenta de Ahorros", "number": _num(rng, "04-01"), "currency": "PAB",
         "balance": ahorro, "kind": "deposit"},
        {"id": "acc_corriente", "type": "Cuenta Corriente", "number": _num(rng, "04-01"), "currency": "PAB",
         "balance": corriente, "kind": "deposit",
         **({"overdraft_limit": 500.0} if corriente < 0 else {})},
    ]
    # Cuentas propias de una cooperativa: aportaciones (capital del asociado,
    # no se retira mientras sea socio) y, a veces, un ahorro navideño programado.
    aporte_mensual = rng.choice([20, 25, 30, 40, 50])
    accounts.append({"id": "acc_aportes", "type": "Cuenta de Aportaciones", "number": _num(rng, "04-05"),
                     "currency": "PAB", "balance": r2(aporte_mensual * rng.randint(8, 120) + rng.uniform(0, 20)),
                     "kind": "deposit", "restricted": True, "monthly": float(aporte_mensual)})
    navidad = rng.random() < 0.45
    if navidad:
        cuota_nav = rng.choice([15, 20, 25, 40, 50, 75])
        accounts.append({"id": "acc_navidad", "type": "Ahorro Navideño", "number": _num(rng, "04-07"),
                         "currency": "PAB", "balance": r2(cuota_nav * rng.randint(10, 23)),
                         "kind": "deposit", "restricted": True, "monthly": float(cuota_nav)})

    # --- Deudas (saldo negativo = lo que el cliente debe) ---
    hoy = (datetime.datetime.utcnow() - datetime.timedelta(hours=5)).date()
    debts = []
    limite = rng.choice([500, 750, 1000, 1500, 2500, 3500, 5000])
    usado = r2(limite * rng.uniform(0.05, 0.92))
    tc_last4 = rng.randint(1000, 9999)
    debts.append({
        "id": "debt_tc", "type": "Tarjeta de Crédito Coopeve Oro", "kind": "credit",
        "number": f"5312 **** **** {tc_last4}", "currency": "PAB", "balance": -usado,
        "limit": float(limite), "available": r2(limite - usado),
        "min_payment": r2(max(25.0, usado * 0.03)), "rate": 24.0,
        "next_due": (hoy + datetime.timedelta(days=rng.randint(3, 27))).isoformat(),
    })
    # Capacidad de pago: como un banco, las cuotas no pasan del ~45 % del salario.
    capacidad = [salario * 0.45 - max(25.0, usado * 0.03)]

    def prestamo(did, tipo, monto_min, monto_max, tasa_min, tasa_max, plazos):
        tasa = round(rng.uniform(tasa_min, tasa_max), 2)
        meses = rng.choice(plazos)
        i = tasa / 100 / 12
        alcanza = capacidad[0] * (1 - (1 + i) ** -meses) / i   # monto maximo que puede pagar
        monto_max = min(monto_max, alcanza)
        if monto_max < monto_min:
            return None
        monto = round(rng.uniform(monto_min, monto_max) / 100) * 100
        pagadas = rng.randint(2, int(meses * 0.85))
        cuota = _cuota(monto, tasa, meses)
        capacidad[0] -= cuota
        saldo = monto * (1 + i) ** pagadas - cuota * ((1 + i) ** pagadas - 1) / i
        return {
            "id": did, "type": tipo, "kind": "loan", "number": _num(rng, "07-11"), "currency": "PAB",
            "balance": -r2(max(saldo, cuota)), "original": float(monto), "rate": tasa,
            "monthly_payment": cuota, "term_months": meses, "paid_installments": pagadas,
            "next_due": (hoy + datetime.timedelta(days=rng.randint(2, 28))).isoformat(),
        }
    candidatos = []
    if salario >= 1500 and rng.random() < 0.3:
        candidatos.append(("debt_hipoteca", "Préstamo Hipotecario", 60000, 220000, 5.25, 7.5, [240, 300, 360]))
    if rng.random() < 0.35:
        candidatos.append(("debt_auto", "Préstamo de Auto", 8000, 38000, 6.5, 9.75, [60, 72, 84]))
    if rng.random() < 0.7:
        candidatos.append(("debt_personal", "Préstamo Personal", 1000, 20000, 9.5, 16.5, [36, 48, 60, 72, 84]))
    for c in candidatos:
        loan = prestamo(*c)
        if loan:
            debts.append(loan)

    cards = [
        {"id": "card_1", "brand": "VISA", "name": "Coopeve Clasica", "number": f"4521 **** **** {rng.randint(1000, 9999)}",
         "expiry": f"{rng.randint(1, 12):02d}/{rng.randint(27, 31)}", "type": "Debito"},
        {"id": "card_2", "brand": "Mastercard", "name": "Coopeve Oro", "number": f"5312 **** **** {tc_last4}",
         "expiry": f"{rng.randint(1, 12):02d}/{rng.randint(27, 31)}", "type": "Credito",
         "limit": float(limite), "balance": -usado},
    ]

    # --- Movimientos de los ultimos ~25 dias (days_ago se convierte en fecha al iniciar sesion) ---
    movs = []
    def mov(desc, days, amount, category, account="acc_ahorro", currency="PAB"):
        movs.append({"desc": desc, "days_ago": days, "amount": r2(amount), "currency": currency,
                     "category": category, "account": account})
    empresa = rng.choice(["Coopeve S.A.", "Grupo Rey", "Copa Airlines", "Ministerio de Educación",
                          "Cable & Wireless", "Caja de Seguro Social", "Banco Agrícola"])
    d1 = rng.randint(0, 3)
    mov(f"Pago salario {empresa}", d1, quincena, "Ingreso")
    mov(f"Pago salario {empresa}", d1 + 15, quincena, "Ingreso")
    tiendas = [("Supermercado Super 99", "Compras", 25, 160), ("Supermercado El Rey", "Compras", 20, 140),
               ("Riba Smith", "Compras", 30, 190), ("Farmacia Arrocha", "Salud", 8, 65),
               ("Gasolinera Terpel", "Combustible", 20, 60), ("Gasolinera Delta", "Combustible", 15, 55),
               ("Restaurante El Trapiche", "Compras", 18, 75), ("Novey", "Compras", 12, 120),
               ("Pedidos Ya", "Compras", 9, 38)]
    for _ in range(rng.randint(5, 9)):
        desc, cat, lo, hi = rng.choice(tiendas)
        mov(desc, rng.randint(0, 25), -rng.uniform(lo, hi), cat,
            "acc_ahorro" if rng.random() < 0.6 else "acc_corriente")
    for desc, lo, hi in [("ENSA - Electricidad", 35, 140), ("IDAAN - Agua", 9, 25), ("+Móvil - Celular", 20, 55)]:
        if rng.random() < 0.8:
            mov(desc, rng.randint(2, 24), -rng.uniform(lo, hi), "Servicios", "acc_corriente")
    if rng.random() < 0.6:
        mov("Netflix", rng.randint(0, 25), -rng.choice([7.99, 12.99, 17.99]), "Suscripciones", "acc_corriente")
    d_ap = rng.randint(1, 20)
    mov("Aporte mensual a la cooperativa", d_ap, aporte_mensual, "Aporte", "acc_aportes")
    mov("Débito aporte mensual", d_ap, -aporte_mensual, "Aporte")
    if navidad:
        d_nv = rng.randint(1, 20)
        mov("Ahorro programado Navidad", d_nv, cuota_nav, "Ahorro", "acc_navidad")
        mov("Débito ahorro navideño", d_nv, -cuota_nav, "Ahorro")
    if rng.random() < 0.6:
        nombre = rng.choice(["Luis Pérez", "María González", "Ana Rodríguez", "Carlos Batista", "José Castillo"])
        mov(f"Pago Móvil a {nombre}", rng.randint(0, 20), -rng.uniform(10, 80), "Pago Móvil")
    for d in debts:
        if d["kind"] == "loan":
            mov(f"Pago {d['type']}", rng.randint(3, 24), -d["monthly_payment"], "Préstamo")
        else:
            mov("Pago Tarjeta de Crédito Coopeve Oro", rng.randint(3, 24),
                -max(d["min_payment"], r2(rng.uniform(d["min_payment"], max(d["min_payment"], usado * 0.4)))), "Tarjeta")
    movs.sort(key=lambda m: m["days_ago"])
    for i, m in enumerate(movs, 1):
        m["id"] = i
        # Fecha fija: los movimientos no "se mueven" con los dias, como en un banco real.
        m["date"] = (hoy - datetime.timedelta(days=m.pop("days_ago"))).isoformat()
    return {"accounts": accounts, "debts": debts, "cards": cards, "movements": movs}


def _dated_movements(movs: list) -> list:
    hoy = (datetime.datetime.utcnow() - datetime.timedelta(hours=5)).date()
    out = []
    for m in movs:
        item = {k: v for k, v in m.items() if k != "days_ago"}
        if "date" not in item:   # perfiles guardados antes de usar fechas fijas
            item["date"] = (hoy - datetime.timedelta(days=m.get("days_ago", 0))).isoformat()
        out.append(item)
    out.sort(key=lambda m: (m["date"], m.get("id", 0)), reverse=True)
    return out


def _migrate_old_accounts(data: dict) -> bool:
    """Perfiles antiguos: la 'Cuenta en Dolares' pasa a ser 'Cuenta de Aportaciones'."""
    changed = False
    for a in data.get("accounts", []):
        if a.get("id") == "acc_dolares":
            a.update({"id": "acc_aportes", "type": "Cuenta de Aportaciones", "currency": "PAB",
                      "restricted": True, "monthly": 25.0})
            a["number"] = "04-05" + a.get("number", "")[5:]
            changed = True
    if changed:
        for m in data.get("movements", []):
            if m.get("account") == "acc_dolares" or m.get("currency") == "USD":
                m["account"], m["currency"] = "acc_corriente", "PAB"
    return changed


def user_profile_data(user) -> dict:
    """Perfil guardado del usuario; si no tiene (cuentas antiguas) se crea y se guarda."""
    if user.profile_json:
        try:
            data = json.loads(user.profile_json)
            if _migrate_old_accounts(data):
                db = SessionLocal()
                try:
                    u = db.get(User, user.id)
                    if u:
                        u.profile_json = json.dumps(data, ensure_ascii=False)
                        db.commit()
                finally:
                    db.close()
            return data
        except ValueError:
            pass
    data = generate_profile()
    db = SessionLocal()
    try:
        u = db.get(User, user.id)
        if u:
            u.profile_json = json.dumps(data, ensure_ascii=False)
            db.commit()
    finally:
        db.close()
    return data


def _new_session(user_id: int) -> str:
    """Crea un token de sesion para el usuario y guarda solo su hash."""
    token = secrets.token_urlsafe(32)
    db = SessionLocal()
    try:
        u = db.get(User, user_id)
        if u:
            u.session_hash = hashlib.sha256(token.encode()).hexdigest()
            db.commit()
    finally:
        db.close()
    return token


def build_profile(full_name: str, email: str, data: dict = None) -> dict:
    full_name = (full_name or "Cliente Coopeve").strip()
    parts = full_name.split()
    first_name = " ".join(parts[:2]) if parts else full_name
    if data:
        profile = copy.deepcopy(data)
        profile["movements"] = _dated_movements(profile.get("movements", []))
    else:
        profile = copy.deepcopy(BASE_PROFILE)
        profile["debts"] = []
        profile["movements"] = recent_movements()
    profile["fullName"] = full_name
    profile["firstName"] = first_name
    profile["email"] = email or ""
    # Datos personales editables. Las respuestas de seguridad nunca salen del servidor.
    personal = profile.pop("personal", None) or {}
    profile["phone"] = personal.get("phone") or ""
    profile["address"] = personal.get("address") or ""
    qa = profile.pop("security_qa", None) or []
    profile["securityQuestions"] = [q.get("q") for q in qa if q.get("q")]
    profile["autopay"] = profile.get("autopay") or {}
    profile["mustChangePassword"] = bool(profile.pop("must_change_pw", False))
    return profile


# ---------------------------------------------------------------------------
# Modelos de entrada
# ---------------------------------------------------------------------------
class SecurityQA(BaseModel):
    question: str = Field(max_length=120)
    answer: str = Field(max_length=80)


class RegisterData(BaseModel):
    full_name: str
    email: str
    username: str
    password: str
    phone: Optional[str] = Field(default=None, max_length=20)
    security: Optional[list[SecurityQA]] = None


PHONE_RE = re.compile(r"6\d{7}")


def _norm_answer(a: str) -> str:
    """Respuesta de seguridad comparable: minusculas, sin tildes ni espacios de mas."""
    import unicodedata
    a = unicodedata.normalize("NFD", (a or "").strip().lower())
    a = "".join(c for c in a if unicodedata.category(c) != "Mn")
    return re.sub(r"\s+", " ", a)


def _security_qa(items) -> list:
    """Valida y guarda las preguntas con la respuesta en hash (PBKDF2)."""
    out, vistas = [], set()
    for it in items or []:
        q = (it.question or "").strip()
        a = _norm_answer(it.answer)
        if not q or len(a) < 2:
            raise HTTPException(status_code=400, detail="Responda cada pregunta de seguridad (mínimo 2 letras).")
        if q in vistas:
            raise HTTPException(status_code=400, detail="Elija preguntas de seguridad distintas.")
        vistas.add(q)
        out.append({"q": q, "a": hash_password(a)})
    if out and len(out) < 2:
        raise HTTPException(status_code=400, detail="Configure al menos 2 preguntas de seguridad.")
    return out[:3]


class LoginData(BaseModel):
    username: str
    password: str


class AlertData(BaseModel):
    # Optional[...] = None acepta que lleguen como null (GPS denegado, correo
    # vacio, etc.). Con "str = None" Pydantic v2 rechaza el null y responde 422.
    # max_length evita que alguien sature la base con textos gigantes.
    honeytoken_id: str = Field(max_length=80)
    device_model: str = Field(max_length=120)
    device_brand: Optional[str] = Field(default=None, max_length=80)  # marca/fabricante
    os_version: str = Field(max_length=80)
    timezone: Optional[str] = Field(default=None, max_length=60)      # zona horaria
    gps_lat: Optional[float] = Field(default=None, ge=-90, le=90)
    gps_long: Optional[float] = Field(default=None, ge=-180, le=180)
    user_agent: Optional[str] = Field(default=None, max_length=300)
    alert_email: Optional[str] = Field(default=None, max_length=120)  # correo de la cuenta logueada (solo dato)
    channel: Optional[str] = Field(default=None, max_length=40)       # canal de origen (?c=qr)
    client_ts: Optional[float] = Field(default=None, ge=0)            # hora del toque en el equipo (ms epoch)
    client_lang: Optional[str] = Field(default=None, max_length=40)   # idioma del equipo (es-PA, en-US...)
    screen: Optional[str] = Field(default=None, max_length=40)        # resolucion de pantalla
    dwell_secs: Optional[float] = Field(default=None, ge=0, le=604800)  # tiempo en la app antes del senuelo
    referrer: Optional[str] = Field(default=None, max_length=200)     # pagina de origen


# ---------------------------------------------------------------------------
# Limite de alertas (anti-saturacion)
# ---------------------------------------------------------------------------
# - Por IP: maximo 5 alertas cada 10 minutos.
# - Duplicados: la misma IP + mismo token en menos de 60 s no se vuelve a notificar.
# - Global: maximo 60 notificaciones por hora (protege Telegram/correo de bots).
# Lo que se descarta igual responde "success" para no delatar al senuelo.
_rl_lock = threading.Lock()
_rl_ip = defaultdict(deque)
_rl_last = {}
_rl_global = deque()


def allow_alert(ip: str, token: str) -> bool:
    now = time.time()
    with _rl_lock:
        last = _rl_last.get((ip, token))
        if last and now - last < 60:
            return False
        q = _rl_ip[ip]
        while q and now - q[0] > 600:
            q.popleft()
        if len(q) >= 5:
            return False
        while _rl_global and now - _rl_global[0] > 3600:
            _rl_global.popleft()
        if len(_rl_global) >= 60:
            return False
        q.append(now)
        _rl_global.append(now)
        _rl_last[(ip, token)] = now
        return True


def client_ip(request: Request) -> str:
    ip = request.headers.get("x-forwarded-for", request.client.host if request.client else "")
    if ip and "," in ip:
        ip = ip.split(",")[0].strip()
    return ip or "desconocida"


# ---------------------------------------------------------------------------
# Envio de alertas (Telegram + Correo + DB)
# ---------------------------------------------------------------------------
def _send_telegram(message_html: str) -> str:
    if not TOKEN or not CHAT_ID:
        print("[Telegram] No configurado; se omite.")
        return "no configurado (falta TELEGRAM_TOKEN/CHAT_ID)"
    url = f"https://api.telegram.org/bot{TOKEN}/sendMessage"
    payload = {"chat_id": CHAT_ID, "text": message_html, "parse_mode": "HTML"}
    try:
        resp = requests.post(url, json=payload, timeout=10)
        if not resp.ok:
            msg = f"rechazo {resp.status_code}: {resp.text[:300]}"
            print(f"[Telegram] {msg}")
            return msg
        print("[Telegram] Alerta enviada.")
        return "ok"
    except Exception as e:
        msg = f"error: {e}"
        print(f"[Telegram] {msg}")
        return msg


def _send_via_gmail_script(to_email: str, subject: str, body_html: str):
    """Envia con el script de Google. Devuelve None si salio bien o el texto del error."""
    if not GMAIL_SCRIPT_URL.startswith("https://script.google.com/"):
        return "gmail: GMAIL_SCRIPT_URL invalida (debe empezar con https://script.google.com/)"
    try:
        # Apps Script responde con una redireccion; requests la sigue y trae el JSON.
        resp = requests.post(GMAIL_SCRIPT_URL, json={
            "secret": GMAIL_SCRIPT_SECRET, "to": to_email, "subject": subject,
            "html": body_html, "name": f"{BANK_NAME} Seguridad",
        }, timeout=25)
        try:
            data = resp.json()
        except ValueError:
            return f"gmail: respuesta inesperada {resp.status_code} (revise que la implementacion sea 'Cualquier usuario')"
        if data.get("ok"):
            return None
        return f"gmail: {str(data.get('error'))[:200]}"
    except Exception as e:
        return f"gmail error: {e}"


def _send_email(to_email: str, subject: str, body_html: str) -> str:
    if not to_email:
        print("[Email] Sin destinatario; se omite.")
        return "sin destinatario"

    sender = SMTP_USER or ALERT_EMAIL_TO
    brevo_error = None

    # --- Opcion preferida: Gmail via Google Apps Script (HTTPS, funciona en Render) ---
    gmail_error = None
    if GMAIL_SCRIPT_URL:
        gmail_error = _send_via_gmail_script(to_email, subject, body_html)
        if gmail_error is None:
            print(f"[Email/Gmail] Enviado a {to_email}.")
            return "ok (gmail)"
        print(f"[Email/Gmail] {gmail_error}; se intenta Brevo.")
        brevo_error = gmail_error

    # Las claves de API de Brevo empiezan con "xkeysib-". Si la clave no tiene
    # ese formato (p. ej. quedo el texto de ejemplo), no se intenta Brevo.
    brevo_ok = bool(BREVO_API_KEY) and BREVO_API_KEY.startswith("xkeysib-")
    if BREVO_API_KEY and not brevo_ok:
        brevo_error = "BREVO_API_KEY invalida (debe empezar con xkeysib-)"
        print(f"[Email/Brevo] {brevo_error}; se intenta SMTP.")

    # --- Opcion preferida: Brevo (API HTTP, funciona en Render) ---
    if brevo_ok:
        if not sender:
            return "falta remitente (SMTP_USER)"
        try:
            resp = requests.post(
                "https://api.brevo.com/v3/smtp/email",
                headers={
                    "api-key": BREVO_API_KEY,
                    "Content-Type": "application/json",
                    "accept": "application/json",
                },
                json={
                    "sender": {"name": f"{BANK_NAME} Seguridad", "email": sender},
                    "to": [{"email": to_email}],
                    "subject": subject,
                    "htmlContent": body_html,
                },
                timeout=20,
            )
            if resp.status_code in (200, 201):
                print(f"[Email/Brevo] Alerta enviada a {to_email}.")
                return "ok (brevo)"
            brevo_error = (f"{gmail_error} | " if gmail_error else "") + f"brevo {resp.status_code}: {resp.text[:250]}"
            print(f"[Email/Brevo] {brevo_error}; se intenta SMTP.")
        except Exception as e:
            brevo_error = (f"{gmail_error} | " if gmail_error else "") + f"brevo error: {e}"
            print(f"[Email/Brevo] {brevo_error}; se intenta SMTP.")

    # --- Respaldo: SMTP (solo en hosts que permitan el puerto SMTP) ---
    if not (SMTP_USER and SMTP_PASSWORD):
        msg = brevo_error or "no configurado (falta GMAIL_SCRIPT_URL, BREVO_API_KEY o SMTP_USER/SMTP_PASSWORD)"
        print(f"[Email] {msg}; se omite.")
        return msg
    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = f"{BANK_NAME} Seguridad <{SMTP_USER}>"
    msg["To"] = to_email
    msg.set_content("Active la vista HTML para ver esta alerta de seguridad.")
    msg.add_alternative(body_html, subtype="html")
    try:
        context = ssl.create_default_context()
        with smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=20) as server:
            server.starttls(context=context)
            server.login(SMTP_USER, SMTP_PASSWORD)
            server.send_message(msg)
        print(f"[Email] Alerta enviada a {to_email}.")
        return "ok (smtp)"
    except Exception as e:
        msg = f"smtp error: {e}" + (f" | antes: {brevo_error}" if brevo_error else "")
        print(f"[Email] {msg}")
        return msg


def _fmt_dwell(v):
    if v is None:
        return "N/D"
    v = int(v)
    if v < 60:
        return f"{v} s"
    if v < 3600:
        return f"{v // 60} min {v % 60} s"
    return f"{v // 3600} h {(v % 3600) // 60} min"


# Trampas que se pueden apagar desde el panel: (clave, nombre, prefijos del honeytoken_id)
TRAPS = [
    ("ach", "Botón ACH (app)", ("Acceso_Servidor_ACH",)),
    ("portal", "Portal de colaboradores (app)", ("Portal_Colaboradores",)),
    ("export", "Exportación masiva (app)", ("Exportacion_Masiva",)),
    ("cred", "Credenciales trampa", ("Credencial_Trampa", "Recuperacion_Trampa")),
    ("rutas_srv", "Rutas trampa del servidor", ("Ruta_Trampa:",)),
    ("rutas_web", "Rutas trampa de la página", ("Ruta_Trampa_Web",)),
    ("apikey", "API key trampa", ("API_Key_Trampa",)),
    ("doc", "Documento trampa", ("Documento_Trampa",)),
    ("panel", "Fuerza bruta al panel", ("Fuerza_Bruta_Panel",)),
    ("prueba", "Pruebas controladas", ("Prueba_Controlada",)),
]
TRAP_NAMES = {k: n for k, n, _ in TRAPS}
_traps_off_cache = None
_traps_lock = threading.Lock()


def trap_key(token: str):
    t = token or ""
    for k, _n, prefijos in TRAPS:
        if t.startswith(prefijos):
            return k
    return None


def traps_off() -> set:
    """Claves de trampas apagadas (se guardan en la base para sobrevivir reinicios)."""
    global _traps_off_cache
    with _traps_lock:
        if _traps_off_cache is None:
            db = SessionLocal()
            try:
                row = db.get(Setting, "traps_off")
                _traps_off_cache = set(json.loads(row.value)) if row and row.value else set()
            except Exception as e:
                print(f"[Trampas] No se pudo leer el estado: {e}")
                return set()
            finally:
                db.close()
        return set(_traps_off_cache)


def set_trap(key: str, enabled: bool):
    global _traps_off_cache
    off = traps_off()
    (off.discard if enabled else off.add)(key)
    db = SessionLocal()
    try:
        row = db.get(Setting, "traps_off") or Setting(key="traps_off")
        row.value = json.dumps(sorted(off))
        db.merge(row)
        db.commit()
    finally:
        db.close()
    with _traps_lock:
        _traps_off_cache = off


def trap_enabled(token: str) -> bool:
    k = trap_key(token)
    return k is None or k not in traps_off()


def send_alert(data: AlertData, public_ip: str, user_agent: str = None, accept_language: str = None,
               received_at: float = None, ref: str = None):
    """Guarda en DB y notifica por Telegram y Correo (al correo del usuario)."""
    if not trap_enabled(data.honeytoken_id):
        print(f"[Alerta] Trampa apagada desde el panel, se ignora: {data.honeytoken_id}")
        return
    # Las alertas van SIEMPRE al equipo de seguridad (ALERT_EMAIL_TO), nunca a
    # la cuenta que activo el senuelo: si un atacante se registra con su propio
    # correo, avisarle le revelaria la trampa. Su correo queda solo como dato.
    recipient = ALERT_EMAIL_TO
    account_email = data.alert_email or None
    ua = user_agent or data.user_agent or "Desconocido"
    channel = data.channel or "directo"

    # Geolocalizacion aproximada por IP (ciudad/pais/ISP del atacante)
    geo = geo_lookup(public_ip)
    geo_line = ", ".join([x for x in (geo["city"], geo["region"], geo["country"]) if x]) or "No disponible"
    kind = classify_client(ua)

    # Guardar en DB (si falla, NO debe impedir las notificaciones)
    record_id = None
    try:
        db = SessionLocal()
        try:
            rec = AlertRecord(
                honeytoken_id=data.honeytoken_id,
                ip_address=public_ip,
                device_model=data.device_model,
                device_brand=data.device_brand,
                os_version=data.os_version,
                user_agent=ua,
                accept_language=accept_language,
                timezone=data.timezone,
                gps_lat=data.gps_lat,
                gps_long=data.gps_long,
                geo_city=geo["city"],
                geo_region=geo["region"],
                geo_country=geo["country"],
                geo_isp=geo["isp"],
                alert_email=account_email,
                channel=channel,
                ref=ref,
                client_kind=kind,
                client_lang=data.client_lang,
                screen=data.screen,
                dwell_secs=data.dwell_secs,
                referrer=data.referrer,
                geo_lat=geo.get("lat"),
                geo_lon=geo.get("lon"),
            )
            db.add(rec)
            db.commit()
            record_id = rec.id
        finally:
            db.close()
    except Exception as e:
        print(f"[DB] Error guardando alerta (se continua): {e}")

    fecha = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    has_gps = data.gps_lat is not None and data.gps_long is not None
    gps_text = f"{data.gps_lat}, {data.gps_long}" if has_gps else "No disponible (permiso denegado)"
    maps_link = f"https://www.google.com/maps?q={data.gps_lat},{data.gps_long}" if has_gps else None
    mapa_tg = f"\U0001F5FA️ <b>Mapa:</b> {maps_link}\n" if maps_link else ""
    mapa_btn = (f'<a href="{maps_link}" style="display:inline-block;margin-top:16px;background:#0e7a3a;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;font-size:14px">&#128506;&#65039; Ver ubicacion en Google Maps</a>' if maps_link else '')

    # Todo lo que viene del atacante se escapa antes de meterlo en HTML
    # (Telegram y correo): evita que inyecte etiquetas o enlaces falsos.
    e = lambda v: html.escape(str(v)) if v is not None else ""
    device_txt = e(data.device_model + (f" / {data.device_brand}" if data.device_brand else ""))
    tz_txt = f" | TZ: {e(data.timezone)}" if data.timezone else ""
    token_txt = e(data.honeytoken_id)
    os_txt = e(data.os_version)
    ua_txt = e(ua[:300])
    lang_txt = e(accept_language or "N/D")
    rcpt_txt = e(account_email or "N/D (sin sesion o usuario demo)")
    ch_txt = e(channel)
    geo_txt = e(geo_line)
    isp_txt = e(geo["isp"] or "N/D")
    ip_txt = e(public_ip)
    kind_txt = e(kind)
    dwell_txt = _fmt_dwell(data.dwell_secs)
    extra_tg = (f"\U0001F9E9 <b>Tipo de cliente:</b> {kind_txt}\n"
                + (f"⏱️ <b>Tiempo en la app antes del señuelo:</b> {dwell_txt}\n" if data.dwell_secs is not None else "")
                + (f"\U0001F5A5️ <b>Pantalla:</b> {e(data.screen)}\n" if data.screen else "")
                + (f"\U0001F524 <b>Idioma del equipo:</b> {e(data.client_lang)}\n" if data.client_lang else "")
                + (f"\U0001F517 <b>Llegó desde:</b> {e(data.referrer)}\n" if data.referrer else ""))
    extra_mail = "".join(
        f'<tr><td style="padding:8px 0;color:#64748b">{k}</td><td style="padding:8px 0;word-break:break-all">{v}</td></tr>'
        for k, v in (("Tipo de cliente", kind_txt),
                     ("Tiempo en la app", dwell_txt if data.dwell_secs is not None else None),
                     ("Pantalla", e(data.screen) if data.screen else None),
                     ("Idioma del equipo", e(data.client_lang) if data.client_lang else None),
                     ("Llegó desde", e(data.referrer) if data.referrer else None)) if v)

    telegram_html = (
        f"\U0001F6A8 <b>ALERTA DE SEGURIDAD: HONEYTOKEN ACTIVADO</b> \U0001F6A8\n\n"
        f"\U0001F539 <b>Token:</b> {token_txt}\n"
        f"\U0001F4CC <b>Canal:</b> {ch_txt}\n"
        f"\U0001F464 <b>Cuenta usada:</b> {rcpt_txt}\n"
        f"\U0001F310 <b>IP Publica:</b> {ip_txt}\n"
        f"\U0001F3E2 <b>Ubicacion por IP:</b> {geo_txt}\n"
        f"\U0001F4E1 <b>Proveedor (ISP):</b> {isp_txt}\n"
        f"\U0001F4F1 <b>Dispositivo:</b> {device_txt} ({os_txt}){tz_txt}\n"
        f"\U0001F9ED <b>GPS:</b> {gps_text}\n"
        f"{mapa_tg}"
        f"\U0001F310 <b>Navegador:</b> {e(ua[:200])}\n"
        f"\U0001F5E3️ <b>Idioma:</b> {lang_txt}\n"
        f"{extra_tg}"
        f"⏰ <b>Fecha:</b> {fecha}\n\n"
        f"⚠️ Alerta guardada en DB y notificada."
    )

    email_html = f"""
    <div style="font-family:Arial,Helvetica,sans-serif;max-width:600px;margin:auto;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden">
      <div style="background:#b91c1c;color:#fff;padding:20px 24px">
        <h2 style="margin:0;font-size:18px">&#128680; ALERTA DE SEGURIDAD &mdash; {BANK_NAME}</h2>
        <p style="margin:6px 0 0;font-size:13px;opacity:.9">Se activo un senuelo (HoneyToken) en la Banca en Linea</p>
      </div>
      <div style="padding:24px;color:#1e293b">
        <table style="width:100%;border-collapse:collapse;font-size:14px">
          <tr><td style="padding:8px 0;color:#64748b;width:150px">Token</td><td style="padding:8px 0"><b>{token_txt}</b></td></tr>
          <tr><td style="padding:8px 0;color:#64748b">Canal</td><td style="padding:8px 0">{ch_txt}</td></tr>
          <tr><td style="padding:8px 0;color:#64748b">Cuenta usada</td><td style="padding:8px 0">{rcpt_txt}</td></tr>
          <tr><td style="padding:8px 0;color:#64748b">IP publica</td><td style="padding:8px 0">{ip_txt}</td></tr>
          <tr><td style="padding:8px 0;color:#64748b">Ubicacion por IP</td><td style="padding:8px 0">{geo_txt}</td></tr>
          <tr><td style="padding:8px 0;color:#64748b">Proveedor (ISP)</td><td style="padding:8px 0">{isp_txt}</td></tr>
          <tr><td style="padding:8px 0;color:#64748b">Dispositivo</td><td style="padding:8px 0">{device_txt} ({os_txt})</td></tr>
          <tr><td style="padding:8px 0;color:#64748b">Zona horaria</td><td style="padding:8px 0">{e(data.timezone or 'N/D')}</td></tr>
          <tr><td style="padding:8px 0;color:#64748b">GPS</td><td style="padding:8px 0">{gps_text}</td></tr>
          <tr><td style="padding:8px 0;color:#64748b">Navegador</td><td style="padding:8px 0;word-break:break-all">{ua_txt}</td></tr>
          <tr><td style="padding:8px 0;color:#64748b">Idioma</td><td style="padding:8px 0">{lang_txt}</td></tr>
          {extra_mail}
          <tr><td style="padding:8px 0;color:#64748b">Fecha</td><td style="padding:8px 0">{fecha}</td></tr>
        </table>
        {mapa_btn}
        <p style="margin-top:20px;font-size:12px;color:#94a3b8">Sistema de seguridad defensiva de {BANK_NAME}. Alerta registrada en la base de datos.</p>
      </div>
    </div>
    """

    tg_result = _send_telegram(telegram_html)
    # Tiempo de respuesta medido al confirmar Telegram (el canal principal de alerta).
    done = time.time()
    server_secs = round(done - received_at, 3) if received_at else None
    total_secs = None
    if data.client_ts:
        t = done - data.client_ts / 1000.0
        if 0 <= t < 600:   # descarta relojes del equipo muy desfasados
            total_secs = round(t, 3)
    mail_result = _send_email(recipient, f"[{BANK_NAME}] Alerta de seguridad: HoneyToken activado", email_html)

    # Guardar el resultado de cada envio: en el panel se ve si el correo fallo y por que.
    if record_id is not None:
        try:
            db = SessionLocal()
            try:
                rec = db.get(AlertRecord, record_id)
                if rec:
                    rec.telegram_status = (tg_result or "")[:300]
                    rec.email_status = (mail_result or "")[:300]
                    rec.server_secs = server_secs
                    rec.total_secs = total_secs
                    db.commit()
            finally:
                db.close()
        except Exception as e:
            print(f"[DB] No se pudo guardar el resultado de envio: {e}")


_TOOLS = [("sqlmap", "sqlmap"), ("nikto", "Nikto"), ("nmap", "Nmap"), ("masscan", "masscan"),
          ("zgrab", "zgrab"), ("nuclei", "Nuclei"), ("gobuster", "Gobuster"), ("dirbuster", "DirBuster"),
          ("wfuzz", "wfuzz"), ("ffuf", "ffuf"), ("burp", "Burp Suite"), ("hydra", "Hydra"),
          ("curl/", "curl"), ("wget/", "Wget"), ("python-requests", "Python requests"), ("python-urllib", "Python urllib"),
          ("aiohttp", "Python aiohttp"), ("httpx", "Python httpx"), ("go-http-client", "Go"), ("postmanruntime", "Postman"),
          ("insomnia", "Insomnia"), ("okhttp", "OkHttp"), ("java/", "Java"), ("libwww-perl", "Perl"),
          ("powershell", "PowerShell")]


def classify_client(ua: str) -> str:
    """Que tipo de cliente hizo la peticion: un navegador, la app o una herramienta de ataque."""
    u = (ua or "").lower()
    if not u or u == "desconocido":
        return "Desconocido"
    if "coopeve-app" in u or "expo" in u or "cfnetwork" in u:
        return "App móvil"
    for key, name in _TOOLS:
        if key in u:
            if name in ("OkHttp",):
                return "App móvil · Android"
            return f"Herramienta automatizada · {name}"
    if "bot" in u or "spider" in u or "crawl" in u:
        return "Robot / rastreador"
    for key, name in (("edg/", "Edge"), ("opr/", "Opera"), ("samsungbrowser", "Samsung Internet"),
                      ("firefox/", "Firefox"), ("chrome/", "Chrome"), ("safari/", "Safari")):
        if key in u:
            return f"Navegador · {name}"
    return "Otro cliente"


def _fire_alert_thread(data, ip, ua, lang):
    """Dispara una alerta fuera de una ruta (middleware, autenticacion del panel)."""
    threading.Thread(target=send_alert, args=(data, ip, ua, lang), daemon=True).start()


def web_alert(request: Request, token: str, background_tasks: BackgroundTasks, extra_ua: str = None):
    """Alerta por senuelos del lado del servidor (rutas y credenciales trampa).

    No hay GPS ni modelo de equipo: se registra IP, navegador e idioma.
    """
    ip = client_ip(request)
    if not allow_alert(ip, token):
        return
    ua = request.headers.get("user-agent") or extra_ua or "Desconocido"
    data = AlertData(
        honeytoken_id=token[:80],
        device_model="N/D (acceso web)",
        os_version="N/D",
        user_agent=ua[:300],
        channel=(request.query_params.get("c") or "web")[:40],
        referrer=(request.headers.get("referer") or None) and request.headers.get("referer")[:200],
    )
    background_tasks.add_task(send_alert, data, ip, ua, request.headers.get("accept-language"))


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------
@app.get("/")
async def root():
    return {"status": "online", "message": f"Servidor de HoneyToken {BANK_NAME} activo"}


# ---------------------------------------------------------------------------
# Contrasenas: reglas tipo banca y guardado con hash (nunca en texto plano)
# ---------------------------------------------------------------------------
def password_problems(pw: str) -> list:
    faltan = []
    if len(pw or "") < 8:
        faltan.append("mínimo 8 caracteres")
    if not re.search(r"[A-Z]", pw or ""):
        faltan.append("una letra mayúscula")
    if not re.search(r"[^A-Za-z0-9]", pw or ""):
        faltan.append("un carácter especial (!@#$%...)")
    return faltan


def hash_password(pw: str) -> str:
    salt = secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", pw.encode(), salt.encode(), 200_000).hex()
    return f"pbkdf2${salt}${dk}"


def check_password(pw: str, stored: str) -> bool:
    if stored and stored.startswith("pbkdf2$"):
        _, salt, dk = stored.split("$", 2)
        calc = hashlib.pbkdf2_hmac("sha256", (pw or "").encode(), salt.encode(), 200_000).hex()
        return secrets.compare_digest(calc, dk)
    # Usuarios antiguos guardados antes del hash
    return bool(stored) and secrets.compare_digest(stored, pw or "")


# ---------------------------------------------------------------------------
# Avisos de seguridad de la cuenta: van al correo del CLIENTE y a la campana de la app.
# (Las alertas de las trampas NO: esas van solo al equipo de seguridad.)
# ---------------------------------------------------------------------------
def _ahora_pa() -> datetime.datetime:
    return datetime.datetime.utcnow() - datetime.timedelta(hours=5)


def _push_notice(data: dict, title: str, text: str) -> dict:
    """Agrega un aviso a la campana del perfil (se guardan los 20 mas recientes)."""
    n = data.setdefault("notices", [])
    nid = max([x.get("id", 0) for x in n] + [0]) + 1
    n.insert(0, {"id": nid, "ts": _ahora_pa().strftime("%d/%m/%Y %H:%M"), "title": title, "text": text})
    del n[20:]
    return n[0]


def _mail_notice(to: str, name: str, title: str, text: str, rows: list = None,
                 request: Request = None, with_place: bool = False):
    """Envia el aviso por correo en segundo plano (no demora la respuesta)."""
    if not to or "@" not in to:
        return
    ip = client_ip(request) if request else None
    ua = request.headers.get("user-agent") if request else None
    rows = list(rows or [])

    def run():
        filas = [("Fecha y hora", _ahora_pa().strftime("%d/%m/%Y %H:%M") + " (Panamá)")] + rows
        if ua:
            filas.append(("Dispositivo", classify_client(ua)))
        if with_place and ip:
            g = geo_lookup(ip)
            lugar = ", ".join(x for x in (g.get("city"), g.get("country")) if x)
            if lugar:
                filas.append(("Ubicación aproximada", lugar))
        tabla = "".join(f'<tr><td style="padding:6px 0;color:#64748b">{html.escape(str(k))}</td>'
                        f'<td style="padding:6px 0;text-align:right;font-weight:bold">{html.escape(str(v))}</td></tr>'
                        for k, v in filas)
        cuerpo = f"""
        <div style="font-family:Arial,Helvetica,sans-serif;max-width:480px;margin:auto;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden">
          <div style="background:#0e7a3a;color:#fff;padding:18px 22px"><b style="font-size:18px">{html.escape(BANK_NAME)}</b> &middot; Aviso de seguridad</div>
          <div style="padding:22px;color:#0f172a">
            <p>Hola, {html.escape((name or 'cliente').split()[0])}:</p>
            <p style="font-size:16px"><b>{html.escape(title)}</b><br>{html.escape(text)}</p>
            <table style="width:100%;font-size:14px;border-collapse:collapse">{tabla}</table>
            <p style="background:#fef3c7;border-radius:8px;padding:12px;font-size:13px;color:#92400e;margin-top:18px">
            <b>¿No fue usted?</b> Llame de inmediato al *2667 o congele su tarjeta desde la app.
            {html.escape(BANK_NAME)} nunca le pedirá su contraseña ni códigos por teléfono o correo.</p>
          </div>
        </div>"""
        _send_email(to, f"[{BANK_NAME}] {title}", cuerpo)

    threading.Thread(target=run, daemon=True).start()


def _notify_user(user_id: int, title: str, text: str, rows: list = None, request: Request = None,
                 with_place: bool = False, extra_to: str = None) -> Optional[dict]:
    """Guarda el aviso en la campana del usuario y le envia el correo. Devuelve el aviso."""
    db = SessionLocal()
    try:
        user = db.get(User, user_id)
        if not user:
            return None
        data = json.loads(user.profile_json) if user.profile_json else generate_profile()
        notice = _push_notice(data, title, text)
        user.profile_json = json.dumps(data, ensure_ascii=False)
        db.commit()
        email, name = user.email, user.full_name
    finally:
        db.close()
    _mail_notice(email, name, title, text, rows, request, with_place)
    if extra_to and extra_to.lower() != (email or "").lower():
        _mail_notice(extra_to, name, title, text, rows, request, with_place)
    return notice


# Trampas que, activadas por un usuario con sesion, suspenden su cuenta.
LOCKING_TRAPS = ("Acceso_Servidor_ACH", "Exportacion_Masiva")
ACCOUNT_BLOCKED_MSG = ("Su cuenta fue suspendida por seguridad tras detectar una "
                       "actividad no autorizada. Comuníquese con el soporte técnico de "
                       + BANK_NAME + " para reactivarla.")


def is_blocked(username: str) -> bool:
    if not username:
        return False
    db = SessionLocal()
    try:
        return db.get(BlockedAccount, username.lower()) is not None
    finally:
        db.close()


def block_account_by_token(token: str):
    """Suspende la cuenta cuya sesion activo un honeytoken: cierra su sesion y la marca."""
    h = hashlib.sha256(token.encode()).hexdigest()
    db = SessionLocal()
    try:
        user = db.query(User).filter(User.session_hash == h).first()
        if not user:
            return None
        user.session_hash = None
        db.commit()
        return user.id, user.username, user.email
    finally:
        db.close()


def mark_blocked(username: str, email: str, honeytoken: str):
    db = SessionLocal()
    try:
        row = db.get(BlockedAccount, username.lower()) or BlockedAccount(username=username.lower())
        row.email = email
        row.reason = _decoy_group(honeytoken)
        row.token = honeytoken
        row.at = datetime.datetime.utcnow()
        db.merge(row)
        db.commit()
    finally:
        db.close()


def unblock_account(username: str) -> bool:
    db = SessionLocal()
    try:
        row = db.get(BlockedAccount, (username or "").lower())
        if not row:
            return False
        db.delete(row)
        # Al reactivar, se obliga a crear una contrasena nueva en el proximo ingreso.
        user = db.query(User).filter(User.username == (username or "").lower()).first()
        if user:
            data = json.loads(user.profile_json) if user.profile_json else generate_profile()
            data["must_change_pw"] = True
            user.profile_json = json.dumps(data, ensure_ascii=False)
        db.commit()
        return True
    finally:
        db.close()


def _email_taken(db, email: str, except_id: Optional[int] = None) -> bool:
    """True si el correo ya pertenece a otra cuenta (sin distinguir mayusculas)."""
    e = (email or "").strip().lower()
    if not e or any(e == (d.get("email") or "").lower() for d in DEMO_USERS.values()):
        return bool(e)
    q = db.query(User).filter(func.lower(User.email) == e)
    if except_id is not None:
        q = q.filter(User.id != except_id)
    return q.first() is not None


@app.post("/register")
async def register(data: RegisterData):
    username = data.username.strip().lower()
    if not username or not data.password or not data.email:
        raise HTTPException(status_code=400, detail="Faltan datos obligatorios.")
    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", data.email.strip()):
        raise HTTPException(status_code=400, detail="Correo electrónico inválido.")
    faltan = password_problems(data.password)
    if faltan:
        raise HTTPException(status_code=400, detail="La contraseña debe tener: " + ", ".join(faltan) + ".")
    if username in DEMO_USERS or username in HONEY_USERS:
        raise HTTPException(status_code=409, detail="Ese usuario ya existe.")
    db = SessionLocal()
    try:
        existing = db.query(User).filter(User.username == username).first()
        if existing:
            raise HTTPException(status_code=409, detail="Ese usuario ya existe.")
        if _email_taken(db, data.email):
            raise HTTPException(status_code=409, detail="Ese correo ya está registrado en otra cuenta. Use otro o recupere su clave.")
        perfil = generate_profile()
        phone = re.sub(r"\D", "", data.phone or "")
        if data.phone and not PHONE_RE.fullmatch(phone):
            raise HTTPException(status_code=400, detail="Celular inválido: 8 dígitos que empiecen con 6.")
        perfil["personal"] = {"phone": phone, "address": ""}
        if data.security:
            perfil["security_qa"] = _security_qa(data.security)
        nuevo = User(
            username=username,
            email=data.email.strip(),
            password=hash_password(data.password),
            full_name=data.full_name.strip(),
            profile_json=json.dumps(perfil, ensure_ascii=False),
        )
        db.add(nuevo)
        db.commit()
        user_id = nuevo.id
    finally:
        db.close()
    # Auto-login: devolvemos el perfil ya listo
    profile = build_profile(data.full_name, data.email, perfil)
    profile["session"] = _new_session(user_id)
    return {"status": "success", "profile": profile}


@app.post("/login")
async def login(creds: LoginData, request: Request, background_tasks: BackgroundTasks):
    username = creds.username.strip().lower()

    # 0) Credencial trampa: alerta y responde igual que un login fallido.
    if username in HONEY_USERS:
        web_alert(request, f"Credencial_Trampa:{username}", background_tasks)
        # Se devuelve (no se lanza) para que FastAPI ejecute la alerta en segundo plano.
        return JSONResponse(status_code=401, content={"detail": "Usuario o contrasena incorrectos"})

    # 1) Usuario demo
    demo = DEMO_USERS.get(username)
    if demo and demo["password"] == creds.password:
        # Perfil fijo para la cuenta demo (misma semilla = mismos saldos siempre).
        datos = generate_profile(random.Random(f"demo-{username}"))
        return {"status": "success", "profile": build_profile(demo["full_name"], demo["email"], datos)}

    # 2) Usuario registrado en la DB
    db = SessionLocal()
    try:
        user = db.query(User).filter(User.username == username).first()
    finally:
        db.close()
    if user and check_password(creds.password, user.password):
        if is_blocked(username):
            raise HTTPException(status_code=403, detail=ACCOUNT_BLOCKED_MSG)
        _notify_user(user.id, "Nuevo inicio de sesión", "Se inició sesión en su Banca en Línea.",
                     request=request, with_place=True)
        db = SessionLocal()
        try:
            user = db.get(User, user.id)
        finally:
            db.close()
        profile = build_profile(user.full_name, user.email, user_profile_data(user))
        profile["session"] = _new_session(user.id)
        return {"status": "success", "profile": profile}

    raise HTTPException(status_code=401, detail="Usuario o contrasena incorrectos")


# ---------------------------------------------------------------------------
# Pagos: descuentan del saldo y quedan guardados en el perfil del usuario
# ---------------------------------------------------------------------------
class TxData(BaseModel):
    amount: float = Field(gt=0, le=100000)
    desc: str = Field(max_length=120)
    category: str = Field(max_length=40)
    account: Optional[str] = Field(default=None, max_length=40)   # cuenta de origen
    debt_id: Optional[str] = Field(default=None, max_length=40)   # prestamo o tarjeta que se abona


class DepositData(BaseModel):
    # Recarga de saldo (simulacion de demostracion): acredita una cuenta.
    amount: float = Field(gt=0, le=10000)
    account: Optional[str] = Field(default=None, max_length=40)   # cuenta destino
    source: Optional[str] = Field(default=None, max_length=60)    # origen declarado (otro banco, tarjeta, etc.)
    desc: Optional[str] = Field(default=None, max_length=120)


DEPOSIT_MAX = 10000.0        # maximo por recarga (simulacion)

PAGO_MOVIL_MAX_TX = 500.0    # maximo por envio
PAGO_MOVIL_DAILY = 500.0     # maximo acumulado por dia (hora de Panama)


def pago_movil_used_today(data: dict, hoy: str) -> float:
    """Suma lo enviado hoy por Pago Movil desde la app (solo movimientos hechos por el cliente)."""
    return round(sum(-m.get("amount", 0) for m in data.get("movements", [])
                     if m.get("sent") and m.get("category") == "Pago Móvil" and m.get("date") == hoy), 2)


def apply_tx(data: dict, tx: TxData) -> dict:
    """Aplica un pago al perfil (dict). Lanza HTTPException si no se puede."""
    amount = round(tx.amount, 2)
    accounts = data.get("accounts", [])
    acc = next((a for a in accounts if a["id"] == (tx.account or "acc_ahorro")), None) or (accounts[0] if accounts else None)
    if not acc or acc.get("currency", "PAB") != "PAB":
        raise HTTPException(status_code=400, detail="Cuenta de origen invalida.")
    if amount > round(acc["balance"], 2):
        raise HTTPException(status_code=400, detail="Fondos insuficientes.")
    hoy = (datetime.datetime.utcnow() - datetime.timedelta(hours=5)).date().isoformat()
    if tx.category.strip() == "Pago Móvil":
        if amount > PAGO_MOVIL_MAX_TX:
            raise HTTPException(status_code=400, detail=f"El máximo por transacción de Pago Móvil es B/.{PAGO_MOVIL_MAX_TX:,.2f}.")
        usado = pago_movil_used_today(data, hoy)
        if usado + amount > PAGO_MOVIL_DAILY + 0.005:
            raise HTTPException(status_code=400, detail=f"Supera el límite diario de Pago Móvil (B/.{PAGO_MOVIL_DAILY:,.2f}). Hoy le quedan B/.{max(0, PAGO_MOVIL_DAILY - usado):,.2f}.")
    debt = None
    if tx.debt_id:
        debt = next((d for d in data.get("debts", []) if d["id"] == tx.debt_id), None)
        if not debt:
            raise HTTPException(status_code=400, detail="Deuda no encontrada.")
        if amount > round(-debt["balance"], 2) + 0.005:
            raise HTTPException(status_code=400, detail="El monto supera lo adeudado.")
    acc["balance"] = round(acc["balance"] - amount, 2)
    if debt:
        debt["balance"] = round(min(0.0, debt["balance"] + amount), 2)
        if debt["kind"] == "credit":
            debt["available"] = round(debt["limit"] + debt["balance"], 2)
            debt["min_payment"] = round(max(25.0, -debt["balance"] * 0.03), 2) if debt["balance"] < 0 else 0.0
            for c in data.get("cards", []):
                if c.get("type") == "Credito":
                    c["balance"] = debt["balance"]
        elif amount >= debt.get("monthly_payment", 0) - 0.005:
            debt["paid_installments"] = min(debt["term_months"], debt["paid_installments"] + 1)
            try:
                due = datetime.date.fromisoformat(debt["next_due"])
                y, m = (due.year + 1, 1) if due.month == 12 else (due.year, due.month + 1)
                debt["next_due"] = due.replace(year=y, month=m, day=min(due.day, 28)).isoformat()
            except (KeyError, ValueError):
                pass
    movs = data.setdefault("movements", [])
    movs.append({"id": max([m.get("id", 0) for m in movs] + [0]) + 1, "desc": tx.desc.strip()[:120] or "Pago",
                 "date": hoy, "amount": -amount, "currency": "PAB", "category": tx.category.strip()[:40],
                 "account": acc["id"], "sent": True})
    return data


@app.post("/tx")
async def transaction(tx: TxData, request: Request):
    auth = request.headers.get("authorization", "")
    token = auth[7:].strip() if auth.lower().startswith("bearer ") else ""
    if not token:
        raise HTTPException(status_code=401, detail="Sesion requerida.")
    h = hashlib.sha256(token.encode()).hexdigest()
    db = SessionLocal()
    try:
        user = db.query(User).filter(User.session_hash == h).first()
        if not user:
            raise HTTPException(status_code=401, detail="Sesion vencida.")
        data = json.loads(user.profile_json) if user.profile_json else generate_profile()
        data = apply_tx(data, tx)
        cat = tx.category.strip()
        titulo = {"Pago Móvil": "Pago Móvil enviado", "Transferencia": "Transferencia realizada"}.get(
            cat, "Pago realizado")
        detalle = f"{tx.desc.strip()[:120]} por B/.{round(tx.amount, 2):,.2f}."
        _push_notice(data, titulo, detalle)
        user.profile_json = json.dumps(data, ensure_ascii=False)
        db.commit()
        profile = build_profile(user.full_name, user.email, data)
        email, name = user.email, user.full_name
    finally:
        db.close()
    _mail_notice(email, name, titulo, detalle,
                 [("Monto", f"B/.{round(tx.amount, 2):,.2f}"), ("Detalle", tx.desc.strip()[:120])], request)
    profile["session"] = token
    return {"status": "success", "profile": profile}


def apply_deposit(data: dict, dep: DepositData) -> dict:
    """Acredita una recarga de saldo al perfil (simulacion). Lanza HTTPException si no se puede."""
    amount = round(dep.amount, 2)
    if amount <= 0:
        raise HTTPException(status_code=400, detail="El monto debe ser mayor que cero.")
    if amount > DEPOSIT_MAX:
        raise HTTPException(status_code=400, detail=f"El maximo por recarga es B/.{DEPOSIT_MAX:,.2f}.")
    accounts = data.get("accounts", [])
    acc = next((a for a in accounts if a["id"] == (dep.account or "acc_ahorro")), None) or (accounts[0] if accounts else None)
    if not acc or acc.get("currency", "PAB") != "PAB":
        raise HTTPException(status_code=400, detail="Cuenta destino invalida.")
    if acc.get("restricted"):
        raise HTTPException(status_code=400, detail="No se puede recargar en esta cuenta.")
    acc["balance"] = round(acc["balance"] + amount, 2)
    hoy = (datetime.datetime.utcnow() - datetime.timedelta(hours=5)).date().isoformat()
    desc = (dep.desc or "").strip()[:120] or "Recarga de saldo"
    movs = data.setdefault("movements", [])
    movs.append({"id": max([m.get("id", 0) for m in movs] + [0]) + 1, "desc": desc,
                 "date": hoy, "amount": amount, "currency": "PAB", "category": "Ingreso",
                 "account": acc["id"]})
    return data


@app.post("/recargar")
async def recargar(dep: DepositData, request: Request):
    auth = request.headers.get("authorization", "")
    token = auth[7:].strip() if auth.lower().startswith("bearer ") else ""
    if not token:
        raise HTTPException(status_code=401, detail="Sesion requerida.")
    h = hashlib.sha256(token.encode()).hexdigest()
    db = SessionLocal()
    try:
        user = db.query(User).filter(User.session_hash == h).first()
        if not user:
            raise HTTPException(status_code=401, detail="Sesion vencida.")
        data = json.loads(user.profile_json) if user.profile_json else generate_profile()
        data = apply_deposit(data, dep)
        titulo = "Recarga de saldo"
        origen = (dep.source or "").strip()[:60]
        detalle = f"Se acreditaron B/.{round(dep.amount, 2):,.2f} a su cuenta" + (f" desde {origen}." if origen else ".")
        _push_notice(data, titulo, detalle)
        user.profile_json = json.dumps(data, ensure_ascii=False)
        db.commit()
        profile = build_profile(user.full_name, user.email, data)
        email, name = user.email, user.full_name
    finally:
        db.close()
    _mail_notice(email, name, titulo, detalle,
                 [("Monto", f"B/.{round(dep.amount, 2):,.2f}"), ("Origen", origen or "Recarga")], request)
    profile["session"] = token
    return {"status": "success", "profile": profile}


def _session_user(request: Request, db):
    auth = request.headers.get("authorization", "")
    token = auth[7:].strip() if auth.lower().startswith("bearer ") else ""
    if not token:
        raise HTTPException(status_code=401, detail="Sesion requerida.")
    user = db.query(User).filter(User.session_hash == hashlib.sha256(token.encode()).hexdigest()).first()
    if not user:
        raise HTTPException(status_code=401, detail="Sesion vencida. Vuelva a iniciar sesión.")
    return user, token


# Intentos fallidos de verificacion (contrasena o preguntas) por usuario: 5 en 15 min.
_verify_fails = defaultdict(deque)
_verify_lock = threading.Lock()


def _verify_owner(user, data: dict, password: Optional[str], answers: Optional[list]):
    with _verify_lock:
        q = _verify_fails[user.id]
        while q and time.time() - q[0] > 900:
            q.popleft()
        if len(q) >= 5:
            raise HTTPException(status_code=429, detail="Demasiados intentos. Espere 15 minutos.")
    ok = False
    if password:
        ok = check_password(password, user.password)
    elif answers:
        qa = data.get("security_qa") or []
        ok = bool(qa) and len(answers) == len(qa) and all(
            check_password(_norm_answer(a), item["a"]) for a, item in zip(answers, qa))
    if not ok:
        with _verify_lock:
            _verify_fails[user.id].append(time.time())
        raise HTTPException(status_code=403, detail="No pudimos verificar su identidad. Revise los datos.")
    with _verify_lock:
        _verify_fails.pop(user.id, None)


class ProfileUpdate(BaseModel):
    password: Optional[str] = Field(default=None, max_length=128)        # verificacion: contrasena
    answers: Optional[list[str]] = None                                  # o respuestas de seguridad
    full_name: Optional[str] = Field(default=None, max_length=80)
    email: Optional[str] = Field(default=None, max_length=120)
    phone: Optional[str] = Field(default=None, max_length=20)
    address: Optional[str] = Field(default=None, max_length=120)
    security: Optional[list[SecurityQA]] = None                          # nuevas preguntas


@app.post("/profile/update")
async def profile_update(body: ProfileUpdate, request: Request):
    db = SessionLocal()
    try:
        user, token = _session_user(request, db)
        data = json.loads(user.profile_json) if user.profile_json else generate_profile()
        _verify_owner(user, data, body.password, body.answers)
        if body.security is not None and not body.password:
            raise HTTPException(status_code=403, detail="Para cambiar las preguntas confirme con su contraseña.")
        personal = data.setdefault("personal", {})
        old_email = user.email
        cambios = []
        if body.full_name is not None and body.full_name.strip() != (user.full_name or ""):
            cambios.append("nombre")
        if body.email is not None and body.email.strip().lower() != (user.email or "").lower():
            cambios.append("correo electrónico")
        if body.phone is not None and re.sub(r"\D", "", body.phone) != personal.get("phone", ""):
            cambios.append("celular")
        if body.address is not None and body.address.strip() != personal.get("address", ""):
            cambios.append("dirección")
        if body.security is not None:
            cambios.append("preguntas de seguridad")
        if body.full_name is not None:
            if len(body.full_name.strip()) < 3:
                raise HTTPException(status_code=400, detail="Escriba su nombre completo.")
            user.full_name = body.full_name.strip()
        if body.email is not None:
            if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", body.email.strip()):
                raise HTTPException(status_code=400, detail="Correo electrónico inválido.")
            if _email_taken(db, body.email, except_id=user.id):
                raise HTTPException(status_code=409, detail="Ese correo ya está registrado en otra cuenta.")
            user.email = body.email.strip()
        if body.phone is not None:
            phone = re.sub(r"\D", "", body.phone)
            if phone and not PHONE_RE.fullmatch(phone):
                raise HTTPException(status_code=400, detail="Celular inválido: 8 dígitos que empiecen con 6.")
            personal["phone"] = phone
        if body.address is not None:
            personal["address"] = body.address.strip()
        if body.security is not None:
            data["security_qa"] = _security_qa(body.security)
        if cambios:
            texto = "Se modificaron sus datos: " + ", ".join(cambios) + "."
            _push_notice(data, "Datos de la cuenta modificados", texto)
        user.profile_json = json.dumps(data, ensure_ascii=False)
        db.commit()
        profile = build_profile(user.full_name, user.email, data)
        new_email, name = user.email, user.full_name
    finally:
        db.close()
    if cambios:
        # Si cambio el correo, tambien se avisa al correo anterior (el dueno real debe enterarse).
        _mail_notice(new_email, name, "Datos de la cuenta modificados", texto, request=request)
        if (old_email or "").lower() != (new_email or "").lower():
            _mail_notice(old_email, name, "Datos de la cuenta modificados", texto, request=request)
    profile["session"] = token
    return {"status": "success", "profile": profile}


class PasswordChange(BaseModel):
    password: str = Field(max_length=128)


@app.post("/password/change")
async def password_change(body: PasswordChange, request: Request):
    """Cambio de contrasena obligatorio tras reactivar la cuenta.

    Solo funciona si hay un cambio pendiente (must_change_pw). El usuario acaba de
    iniciar sesion, asi que no se le pide la contrasena anterior.
    """
    db = SessionLocal()
    try:
        user, token = _session_user(request, db)
        data = json.loads(user.profile_json) if user.profile_json else generate_profile()
        if not data.get("must_change_pw"):
            raise HTTPException(status_code=400, detail="No hay un cambio de contraseña pendiente.")
        faltan = password_problems(body.password)
        if faltan:
            raise HTTPException(status_code=400, detail="La contraseña debe tener: " + ", ".join(faltan) + ".")
        if check_password(body.password, user.password):
            raise HTTPException(status_code=400, detail="La nueva contraseña debe ser distinta de la anterior.")
        user.password = hash_password(body.password)
        data.pop("must_change_pw", None)
        _push_notice(data, "Contraseña actualizada", "Creó una contraseña nueva al reactivar su cuenta.")
        user.profile_json = json.dumps(data, ensure_ascii=False)
        db.commit()
        profile = build_profile(user.full_name, user.email, data)
        email, name = user.email, user.full_name
    finally:
        db.close()
    _mail_notice(email, name, "Contraseña actualizada",
                 "Creó una contraseña nueva al reactivar su cuenta.", request=request)
    profile["session"] = token
    return {"status": "success", "profile": profile}


class AutopayData(BaseModel):
    service_id: str = Field(max_length=30)
    enabled: bool
    contract: Optional[str] = Field(default=None, max_length=40)


@app.post("/autopay")
async def autopay(body: AutopayData, request: Request):
    db = SessionLocal()
    try:
        user, token = _session_user(request, db)
        data = json.loads(user.profile_json) if user.profile_json else generate_profile()
        ap = data.setdefault("autopay", {})
        if body.enabled:
            ap[body.service_id] = {"contract": (body.contract or "").strip(), "since": datetime.date.today().isoformat()}
        else:
            ap.pop(body.service_id, None)
        servicio = re.sub(r"[^\w áéíóúñÁÉÍÓÚÑ+.-]", "", body.service_id)[:30]
        titulo = "Pago automático activado" if body.enabled else "Pago automático desactivado"
        texto = f"Servicio: {servicio}."
        _push_notice(data, titulo, texto)
        user.profile_json = json.dumps(data, ensure_ascii=False)
        db.commit()
        profile = build_profile(user.full_name, user.email, data)
        email, name = user.email, user.full_name
    finally:
        db.close()
    _mail_notice(email, name, titulo, texto, request=request)
    profile["session"] = token
    return {"status": "success", "profile": profile}


class CardEvent(BaseModel):
    card_id: str = Field(max_length=30)
    action: str = Field(pattern=r"^(freeze|unfreeze)$")


@app.post("/card/event")
async def card_event(body: CardEvent, request: Request):
    db = SessionLocal()
    try:
        user, token = _session_user(request, db)
        data = json.loads(user.profile_json) if user.profile_json else generate_profile()
        card = next((c for c in data.get("cards", []) if c.get("id") == body.card_id), None)
        if not card:
            raise HTTPException(status_code=404, detail="Tarjeta no encontrada.")
        frozen = data.setdefault("frozen_cards", [])
        if body.action == "freeze" and body.card_id not in frozen:
            frozen.append(body.card_id)
        if body.action == "unfreeze" and body.card_id in frozen:
            frozen.remove(body.card_id)
        nombre = f"{card.get('name', 'Tarjeta')} •••• {card.get('number', '')[-4:]}"
        titulo = "Tarjeta congelada" if body.action == "freeze" else "Tarjeta reactivada"
        texto = f"{nombre}: " + ("nadie podrá usarla hasta que la reactive." if body.action == "freeze"
                                  else "ya puede usarla de nuevo.")
        _push_notice(data, titulo, texto)
        user.profile_json = json.dumps(data, ensure_ascii=False)
        db.commit()
        profile = build_profile(user.full_name, user.email, data)
        email, name = user.email, user.full_name
    finally:
        db.close()
    _mail_notice(email, name, titulo, texto, request=request)
    profile["session"] = token
    return {"status": "success", "profile": profile}


CONV_RE = re.compile(r"[A-Za-z0-9_-]{16,64}")
_chat_rl = defaultdict(deque)
_chat_lock = threading.Lock()


class ChatSend(BaseModel):
    conv: str = Field(max_length=64)
    name: Optional[str] = Field(default=None, max_length=80)
    text: str = Field(min_length=1, max_length=500)


def _chat_json(m):
    return {"id": m.id, "sender": m.sender, "text": m.text,
            "ts": (m.ts - datetime.timedelta(hours=5)).strftime("%H:%M") if m.ts else ""}


@app.post("/chat/send")
async def chat_send(body: ChatSend, request: Request, background_tasks: BackgroundTasks):
    if not CONV_RE.fullmatch(body.conv):
        raise HTTPException(status_code=400, detail="Conversacion invalida.")
    ip = client_ip(request)
    now = time.time()
    with _chat_lock:
        q = _chat_rl[ip]
        while q and now - q[0] > 600:
            q.popleft()
        if len(q) >= 30:
            raise HTTPException(status_code=429, detail="Demasiados mensajes. Espere unos minutos.")
        q.append(now)
    name = (body.name or "Cliente").strip()[:80] or "Cliente"
    db = SessionLocal()
    try:
        ultimo = db.query(ChatMessage).filter(ChatMessage.conv == body.conv).order_by(ChatMessage.id.desc()).first()
        m = ChatMessage(conv=body.conv, name=name, sender="cliente", text=body.text.strip()[:500])
        db.add(m)
        db.commit()
        out = _chat_json(m)
    finally:
        db.close()
    # Aviso al equipo cuando empieza una conversacion (o se retoma tras 30 min).
    if not ultimo or not ultimo.ts or (datetime.datetime.utcnow() - ultimo.ts).total_seconds() > 1800:
        background_tasks.add_task(_send_telegram,
            f"&#128172; <b>Chat de soporte</b>\n{html.escape(name)} pide hablar con un asesor:\n"
            f"<i>{html.escape(body.text.strip()[:200])}</i>\nResponda en /panel/chat")
    return {"status": "ok", "message": out}


@app.get("/chat/{conv}")
async def chat_get(conv: str, after: int = 0):
    if not CONV_RE.fullmatch(conv):
        raise HTTPException(status_code=400, detail="Conversacion invalida.")
    db = SessionLocal()
    try:
        ms = (db.query(ChatMessage).filter(ChatMessage.conv == conv, ChatMessage.id > after)
              .order_by(ChatMessage.id).limit(200).all())
        return {"messages": [_chat_json(m) for m in ms]}
    finally:
        db.close()


PRUEBA_PREFIX = "Prueba_Controlada"


@app.post("/alert")
async def trigger_alert(alert: AlertData, request: Request, background_tasks: BackgroundTasks):
    received_at = time.time()
    public_ip = client_ip(request)
    ref = secrets.token_hex(8)
    # Si un usuario con sesion activa una trampa de la app, se suspende su cuenta.
    locked = False
    if alert.honeytoken_id.startswith(LOCKING_TRAPS):
        auth = request.headers.get("authorization", "")
        tok = auth[7:].strip() if auth.lower().startswith("bearer ") else ""
        if tok:
            quien = block_account_by_token(tok)
            if quien:
                _uid, uname, uemail = quien
                mark_blocked(uname, uemail, alert.honeytoken_id)
                locked = True
    # Las pruebas controladas del modo jurado no se limitan por IP (se repiten en la demo).
    is_test = alert.honeytoken_id.startswith(PRUEBA_PREFIX)
    if is_test or allow_alert(public_ip, alert.honeytoken_id):
        user_agent = request.headers.get("user-agent")
        accept_language = request.headers.get("accept-language")
        background_tasks.add_task(send_alert, alert, public_ip, user_agent, accept_language, received_at, ref)
    else:
        print(f"[Alerta] Descartada por limite: {public_ip} / {alert.honeytoken_id}")
    # Respuesta neutra: no debe delatar al atacante que tocó una trampa.
    resp = {"status": "ok"}
    if locked:
        resp["locked"] = True
    if is_test:
        resp["ref"] = ref
    return resp


@app.get("/prueba/{ref}")
async def prueba_resultado(ref: str):
    """Resultado de una prueba de intrusion controlada (solo pruebas, nunca alertas reales)."""
    if not re.fullmatch(r"[0-9a-f]{16}", ref):
        raise HTTPException(status_code=404, detail="No encontrado")
    db = SessionLocal()
    try:
        r = db.query(AlertRecord).filter(AlertRecord.ref == ref).first()
        if not r or not (r.honeytoken_id or "").startswith(PRUEBA_PREFIX):
            return {"ready": False}
        return {
            "ready": r.telegram_status is not None,
            "telegram": r.telegram_status, "email": r.email_status,
            "server_secs": r.server_secs, "total_secs": r.total_secs,
            "ip": r.ip_address, "city": r.geo_city, "country": r.geo_country,
            "gps": r.gps_lat is not None,
        }
    finally:
        db.close()



# ---------------------------------------------------------------------------
# Codigo de seguridad (OTP) para transferencias, enviado al correo del cliente
# ---------------------------------------------------------------------------
# Si el correo no se puede enviar (Brevo sin configurar, cuenta demo sin correo),
# y OTP_DEMO_FALLBACK no es "0", se devuelve el codigo para mostrarlo en pantalla:
# asi los jueces siempre pueden completar una transferencia de prueba.
OTP_TTL = 300
OTP_DEMO_FALLBACK = os.getenv("OTP_DEMO_FALLBACK", "1") != "0"
_otp_lock = threading.Lock()
_otp_codes = {}                 # email -> {"code", "exp", "tries"}
_otp_sends = defaultdict(deque)  # clave (email o ip) -> marcas de tiempo


class OtpSend(BaseModel):
    email: Optional[str] = Field(default=None, max_length=120)
    purpose: Optional[str] = Field(default=None, max_length=20)   # transfer | card | recover


OTP_PURPOSES = {
    "panel": "apagar una trampa en la consola de detecci&oacute;n",
    "panel_unlock": "reactivar una cuenta de cliente en la consola",
    "transfer": "autorizar la transferencia",
    "card": "reactivar su tarjeta",
    "recover": "restablecer su contrase&ntilde;a",
}


class OtpVerify(BaseModel):
    email: Optional[str] = Field(default=None, max_length=120)
    code: str = Field(max_length=10)


def _otp_key(email):
    return (email or "").strip().lower() or "sin-correo"


def _mask(email):
    if not email or "@" not in email:
        return ""
    user, dom = email.split("@", 1)
    return (user[:1] + "***" + user[-1:] if len(user) > 2 else user[:1] + "***") + "@" + dom


def _otp_allowed(limits: dict) -> bool:
    """limits = {clave: maximo en 10 minutos}. Ej.: 5 por correo, 20 por red (IP),
    para que varios jueces en el mismo Wi-Fi puedan probar sin bloquearse."""
    now = time.time()
    with _otp_lock:
        for k, maximo in limits.items():
            q = _otp_sends[k]
            while q and now - q[0] > 600:
                q.popleft()
            if len(q) >= maximo:
                return False
        for k in limits:
            _otp_sends[k].append(now)
    return True


@app.post("/otp/send")
async def otp_send(body: OtpSend, request: Request):
    return _issue_code((body.email or "").strip(), client_ip(request), body.purpose)


def _issue_code(email: str, ip: str, purpose: Optional[str] = None) -> dict:
    key = _otp_key(email)
    if not _otp_allowed({"e:" + key: 5, "ip:" + ip: 20}):
        raise HTTPException(status_code=429, detail="Demasiadas solicitudes de código. Espere unos minutos.")
    motivo = OTP_PURPOSES.get(purpose or "transfer", OTP_PURPOSES["transfer"])
    code = f"{secrets.randbelow(1_000_000):06d}"
    with _otp_lock:
        _otp_codes[key] = {"code": code, "exp": time.time() + OTP_TTL, "tries": 0}

    sent = False
    if "@" in email:
        html_body = f"""
        <div style="font-family:Arial,Helvetica,sans-serif;max-width:480px;margin:auto;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden">
          <div style="background:#0e7a3a;color:#fff;padding:18px 22px"><b style="font-size:18px">{html.escape(BANK_NAME)}</b> &middot; Banca en L&iacute;nea</div>
          <div style="padding:22px;color:#0f172a">
            <p>Su c&oacute;digo de seguridad para {motivo} es:</p>
            <p style="font-size:32px;font-weight:bold;letter-spacing:8px;margin:10px 0">{code}</p>
            <p style="color:#475569;font-size:13px">Vence en 5 minutos. Nunca comparta este c&oacute;digo.
            Si usted no solicit&oacute; esta operaci&oacute;n, ignore este mensaje.</p>
          </div>
        </div>"""
        result = _send_email(email, f"[{BANK_NAME}] Su código de seguridad: {code}", html_body)
        sent = result.startswith("ok")
    resp = {"sent": sent, "masked": _mask(email), "ttl": OTP_TTL}
    if not sent and OTP_DEMO_FALLBACK:
        resp["demo_code"] = code
    return resp


@app.post("/otp/verify")
async def otp_verify(body: OtpVerify):
    key = _otp_key(body.email)
    with _otp_lock:
        item = _otp_codes.get(key)
        if not item or time.time() > item["exp"]:
            _otp_codes.pop(key, None)
            return {"valid": False, "reason": "expired"}
        item["tries"] += 1
        if item["tries"] > 5:
            _otp_codes.pop(key, None)
            return {"valid": False, "reason": "blocked"}
        ok = secrets.compare_digest(item["code"], (body.code or "").strip())
        if ok:
            _otp_codes.pop(key, None)
    return {"valid": ok, "reason": None if ok else "wrong"}


# ---------------------------------------------------------------------------
# Recuperar contrasena: 1) usuario -> preguntas, 2) respuestas -> codigo al correo,
# 3) codigo + contrasena nueva. Para no revelar que usuarios existen, a un usuario
# inexistente se le muestran preguntas "de relleno" que nunca se pueden acertar.
# ---------------------------------------------------------------------------
RECOVER_DECOY_QUESTIONS = [
    "¿Cuál es el nombre de su madre?", "¿Cuál es el nombre de su padre?",
    "¿Cuál es el nombre de su abuela materna?", "¿Cuál es el nombre de su abuela paterna?",
    "¿En qué ciudad nació?", "¿Cuál fue el nombre de su primera mascota?",
]
_recover_ok = {}            # username -> vence (respuestas correctas, falta el codigo)
_recover_fails = defaultdict(deque)
_recover_lock = threading.Lock()


class RecoverStart(BaseModel):
    username: str = Field(max_length=60)


class RecoverVerify(BaseModel):
    username: str = Field(max_length=60)
    answers: list[str] = Field(max_length=5)


class RecoverReset(BaseModel):
    username: str = Field(max_length=60)
    code: str = Field(max_length=10)
    password: str = Field(max_length=128)


def _recover_user(db, username: str):
    u = db.query(User).filter(User.username == username).first()
    qa = (json.loads(u.profile_json).get("security_qa") or []) if u and u.profile_json else []
    return u, qa


def _recover_guard(username: str, ip: str, fail: bool = False):
    """8 intentos fallidos por usuario y 20 por red cada 15 minutos."""
    now = time.time()
    with _recover_lock:
        for k, maximo in (("u:" + username, 8), ("ip:" + ip, 20)):
            q = _recover_fails[k]
            while q and now - q[0] > 900:
                q.popleft()
            if fail:
                q.append(now)
            elif len(q) >= maximo:
                raise HTTPException(status_code=429, detail="Demasiados intentos. Espere 15 minutos.")


@app.post("/recover/start")
async def recover_start(body: RecoverStart, request: Request, background_tasks: BackgroundTasks):
    username = body.username.strip().lower()
    if not username:
        raise HTTPException(status_code=400, detail="Escriba su usuario.")
    if username in HONEY_USERS:
        # Alguien intenta recuperar la clave de una credencial trampa: alerta.
        web_alert(request, f"Recuperacion_Trampa:{username}", background_tasks)
    _recover_guard(username, client_ip(request))
    db = SessionLocal()
    try:
        _, qa = _recover_user(db, username)
    finally:
        db.close()
    if qa:
        return {"questions": [item["q"] for item in qa]}
    rng = random.Random(hashlib.sha256(("relleno:" + username).encode()).hexdigest())
    return {"questions": rng.sample(RECOVER_DECOY_QUESTIONS, 2)}


@app.post("/recover/verify")
async def recover_verify(body: RecoverVerify, request: Request):
    username = body.username.strip().lower()
    ip = client_ip(request)
    _recover_guard(username, ip)
    db = SessionLocal()
    try:
        user, qa = _recover_user(db, username)
    finally:
        db.close()
    ok = bool(user and qa) and len(body.answers) == len(qa) and all(
        check_password(_norm_answer(a), item["a"]) for a, item in zip(body.answers, qa))
    if not ok:
        _recover_guard(username, ip, fail=True)
        raise HTTPException(status_code=403, detail="Las respuestas no coinciden con las registradas.")
    with _recover_lock:
        _recover_ok[username] = time.time() + 900
    return _issue_code(user.email, ip, "recover")


@app.post("/recover/reset")
async def recover_reset(body: RecoverReset, request: Request):
    username = body.username.strip().lower()
    with _recover_lock:
        vence = _recover_ok.get(username, 0)
    if time.time() > vence:
        raise HTTPException(status_code=403, detail="La verificación venció. Empiece de nuevo.")
    faltan = password_problems(body.password)
    if faltan:
        raise HTTPException(status_code=400, detail="La contraseña debe tener: " + ", ".join(faltan) + ".")
    db = SessionLocal()
    try:
        user, _ = _recover_user(db, username)
        if not user:
            raise HTTPException(status_code=403, detail="La verificación venció. Empiece de nuevo.")
        res = await otp_verify(OtpVerify(email=user.email, code=body.code))
        if not res["valid"]:
            msg = {"expired": "El código venció. Solicite otro.",
                   "blocked": "Demasiados intentos con este código. Solicite otro."}.get(res["reason"], "Código incorrecto.")
            raise HTTPException(status_code=400, detail=msg)
        user.password = hash_password(body.password)
        user.session_hash = None          # cierra cualquier sesion abierta
        db.commit()
        uid = user.id
    finally:
        db.close()
    _notify_user(uid, "Contraseña cambiada", "Su contraseña se cambió con la opción \"Olvidé mi clave\".",
                 request=request, with_place=True)
    with _recover_lock:
        _recover_ok.pop(username, None)
    return {"status": "success"}


# ---------------------------------------------------------------------------
# Rutas trampa: un escaner o curioso que las visite queda registrado.
# robots.txt las "esconde", lo que justamente atrae a los atacantes.
# ---------------------------------------------------------------------------
TRAP_PATHS = ["/admin", "/backup", "/ach-interno", "/api/v1/ach/export"]


@app.get("/robots.txt", response_class=PlainTextResponse)
async def robots():
    return "User-agent: *\n" + "".join(f"Disallow: {p}\n" for p in TRAP_PATHS + ["/backup/", "/api/v1/"])


def _make_trap(path: str):
    async def trap(request: Request, background_tasks: BackgroundTasks):
        web_alert(request, f"Ruta_Trampa:{path}", background_tasks)
        # Respuesta creible de "acceso restringido"
        return JSONResponse(status_code=403, content={"detail": "Acceso restringido. Requiere VPN corporativa."})
    return trap


for _p in TRAP_PATHS:
    app.add_api_route(_p, _make_trap(_p), methods=["GET", "POST"], include_in_schema=False)


# ---------------------------------------------------------------------------
# Senuelo: API key falsa. Aparece "olvidada" en el codigo de la pagina y en el
# documento trampa. Cualquier peticion que la use dispara una alerta.
# ---------------------------------------------------------------------------
HONEY_API_KEYS = {k.strip() for k in os.getenv(
    "HONEY_API_KEYS", "cvp_live_9Kq3TmX7vB2nR8wLp4ZcY6dHs1Fa").split(",") if k.strip()}


def _api_key_in(request: Request):
    cands = [request.headers.get("x-api-key"), request.query_params.get("api_key"),
             request.query_params.get("apikey"), request.query_params.get("key")]
    auth = request.headers.get("authorization") or ""
    if auth.lower().startswith(("bearer ", "token ", "apikey ")):
        cands.append(auth.split(" ", 1)[1].strip())
    return next((c.strip() for c in cands if c and c.strip() in HONEY_API_KEYS), None)


@app.middleware("http")
async def honey_api_key_middleware(request: Request, call_next):
    if HONEY_API_KEYS and _api_key_in(request):
        ip = client_ip(request)
        token = f"API_Key_Trampa:{request.url.path}"[:80]
        if allow_alert(ip, token):
            ua = request.headers.get("user-agent") or "Desconocido"
            data = AlertData(honeytoken_id=token, device_model="N/D (acceso API)", os_version="N/D",
                             user_agent=ua[:300], channel="api",
                             referrer=(request.headers.get("referer") or "")[:200] or None)
            _fire_alert_thread(data, ip, ua, request.headers.get("accept-language"))
        return JSONResponse(status_code=401, content={
            "error": "invalid_api_key", "message": "La clave de API fue revocada. Contacte a seguridad@coopeve.com."})
    return await call_next(request)


@app.api_route("/api/v1/{rest:path}", methods=["GET", "POST", "PUT", "DELETE"], include_in_schema=False)
async def api_v1_fake(rest: str):
    # API "interna" falsa: sin clave responde como una API real que la exige.
    return JSONResponse(status_code=401, content={"error": "missing_api_key",
                                                  "message": "Se requiere el encabezado X-API-Key."})


# ---------------------------------------------------------------------------
# Senuelo: documento trampa. Un Word "olvidado" con credenciales falsas.
# - Descargarlo dispara una alerta.
# - Al abrirlo, Word carga el membrete desde este servidor y dispara otra
#   (si el atacante habilita la edicion o lo abre fuera de la vista protegida).
# ---------------------------------------------------------------------------
DOC_TRAP_PATH = "/backup/Respaldo_claves_ACH.docx"
DOC_BEACON_PATH = "/media/membrete-coopeve.png"


def _png_banner(w=600, h=90, rgb=(14, 122, 58)):
    import struct
    import zlib
    raw = b"".join(b"\x00" + bytes(rgb) * w for _ in range(h))

    def chunk(t, d):
        c = struct.pack(">I", len(d)) + t + d
        return c + struct.pack(">I", zlib.crc32(t + d) & 0xFFFFFFFF)
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))


_BANNER_PNG = _png_banner()


def _public_base(request: Request) -> str:
    proto = request.headers.get("x-forwarded-proto") or request.url.scheme
    host = request.headers.get("x-forwarded-host") or request.headers.get("host") or request.url.netloc
    return f"{proto}://{host}"


def build_trap_docx(beacon_url: str) -> bytes:
    import io
    import zipfile
    x = lambda t: html.escape(t, quote=True)
    honey = sorted(HONEY_USERS) or ["soporte.ach"]
    api_key = next(iter(HONEY_API_KEYS), "")
    filas = [("Portal ACH interno", "ach-interno.coopeve.local:8443", honey[0], "AchSoporte#2026"),
             ("Banca en Línea (soporte)", "coopeve-web.onrender.com", honey[-1], "Coopeve.Adm!25"),
             ("API ACH v1", "coopeve-honeytoken.onrender.com/api/v1", "X-API-Key", api_key),
             ("VPN corporativa", "vpn.coopeve.local", "soporte.vpn", "Vpn#Coop2026")]

    def p(text, bold=False, size=22, color=None):
        rpr = ("<w:b/>" if bold else "") + f'<w:sz w:val="{size}"/>' + (f'<w:color w:val="{color}"/>' if color else "")
        return f'<w:p><w:r><w:rPr>{rpr}</w:rPr><w:t xml:space="preserve">{x(text)}</w:t></w:r></w:p>'

    def cell(t, bold=False):
        return (f'<w:tc><w:tcPr><w:tcW w:w="2300" w:type="dxa"/></w:tcPr>{p(t, bold, 18)}</w:tc>')
    borders = "".join(f'<w:{b} w:val="single" w:sz="4" w:color="999999"/>' for b in ("top", "left", "bottom", "right", "insideH", "insideV"))
    tabla = (f'<w:tbl><w:tblPr><w:tblW w:w="9200" w:type="dxa"/><w:tblBorders>{borders}</w:tblBorders></w:tblPr>'
             + "<w:tr>" + "".join(cell(h, True) for h in ("Sistema", "Servidor", "Usuario", "Contraseña / clave")) + "</w:tr>"
             + "".join("<w:tr>" + "".join(cell(c) for c in f) + "</w:tr>" for f in filas) + "</w:tbl>")
    imagen = ('<w:p><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0">'
              '<wp:extent cx="5715000" cy="857250"/><wp:docPr id="1" name="Membrete"/>'
              '<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">'
              '<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">'
              '<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">'
              '<pic:nvPicPr><pic:cNvPr id="1" name="membrete.png"/><pic:cNvPicPr/></pic:nvPicPr>'
              '<pic:blipFill><a:blip r:link="rIdMembrete"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>'
              '<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="5715000" cy="857250"/></a:xfrm>'
              '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic>'
              '</wp:inline></w:drawing></w:r></w:p>')
    body = (imagen + p("COOPEVE R.L. — Departamento de Tecnología", True, 20, "0E7A3A")
            + p("RESPALDO DE CREDENCIALES — SISTEMAS ACH", True, 32)
            + p("Clasificación: CONFIDENCIAL — USO INTERNO. No reenviar.", False, 18, "B91C1C")
            + p("Actualizado por soporte TI. Cambiar las claves tras la migración del portal ACH (pendiente).", False, 20)
            + tabla + p("") + p("Ante dudas contactar a la mesa de ayuda de TI, ext. 2210.", False, 18, "64748B"))
    doc = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
           '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" '
           'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" '
           'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">'
           f'<w:body>{body}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/>'
           '<w:pgMar w:top="1200" w:right="1200" w:bottom="1200" w:left="1200"/></w:sectPr></w:body></w:document>')
    rels_doc = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                f'<Relationship Id="rIdMembrete" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" '
                f'Target="{x(beacon_url)}" TargetMode="External"/></Relationships>')
    rels = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" '
            'Target="word/document.xml"/><Relationship Id="rId2" '
            'Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>'
            '</Relationships>')
    core = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" '
            'xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" '
            'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">'
            '<dc:title>Respaldo de credenciales ACH</dc:title><dc:creator>soporte.ti</dc:creator>'
            '<dcterms:created xsi:type="dcterms:W3CDTF">2026-03-02T09:14:00Z</dcterms:created></cp:coreProperties>')
    types = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
             '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
             '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
             '<Default Extension="xml" ContentType="application/xml"/>'
             '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
             '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>'
             '</Types>')
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml", types)
        z.writestr("_rels/.rels", rels)
        z.writestr("docProps/core.xml", core)
        z.writestr("word/document.xml", doc)
        z.writestr("word/_rels/document.xml.rels", rels_doc)
    return buf.getvalue()


@app.get(DOC_TRAP_PATH, include_in_schema=False)
async def doc_trap(request: Request, background_tasks: BackgroundTasks):
    doc_id = secrets.token_hex(4)
    web_alert(request, f"Documento_Trampa:descarga:{doc_id}", background_tasks)
    data = build_trap_docx(f"{_public_base(request)}{DOC_BEACON_PATH}?d={doc_id}")
    from fastapi.responses import Response
    return Response(content=data, media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                    headers={"Content-Disposition": 'attachment; filename="Respaldo_claves_ACH.docx"'})


@app.api_route(DOC_BEACON_PATH, methods=["GET", "HEAD"], include_in_schema=False)
async def doc_beacon(request: Request, background_tasks: BackgroundTasks):
    doc_id = re.sub(r"[^0-9a-f]", "", (request.query_params.get("d") or ""))[:8] or "sin-id"
    web_alert(request, f"Documento_Trampa:abierto:{doc_id}", background_tasks)
    from fastapi.responses import Response
    return Response(content=_BANNER_PNG, media_type="image/png", headers={"Cache-Control": "no-store"})


# ---------------------------------------------------------------------------
# Panel de alertas protegido con usuario y contrasena (variables PANEL_USER y
# PANEL_PASSWORD en Render). Sin PANEL_PASSWORD el panel no existe (404).
# ---------------------------------------------------------------------------


PANEL_MAX_FAILS = 5          # intentos fallidos permitidos...
PANEL_FAIL_WINDOW = 900      # ...en 15 minutos
PANEL_LOCK_SECS = 900        # bloqueo de 15 minutos
_panel_fails = defaultdict(deque)
_panel_locked = {}
_panel_lock = threading.Lock()


# Sesion del panel: cookie de sesion (se borra al cerrar el navegador), vence tras
# PANEL_IDLE segundos sin uso, y la pagina la cierra sola al salir del panel.
# No se usa HTTP Basic porque el navegador recuerda esa clave y vuelve a entrar solo.
PANEL_IDLE = 15 * 60
PANEL_COOKIE = "coopeve_panel"
_panel_sessions = {}         # sha256(token) -> vence (epoch)


def _panel_check_creds(request: Request, user: str, password: str):
    """Valida usuario y clave del panel con bloqueo por fuerza bruta. Lanza HTTPException si falla."""
    if not PANEL_PASSWORD:
        raise HTTPException(status_code=404, detail="Not Found")
    ip = client_ip(request)
    now = time.time()
    with _panel_lock:
        until = _panel_locked.get(ip, 0)
    if until > now:
        mins = int((until - now) // 60) + 1
        raise HTTPException(status_code=429, detail=f"Demasiados intentos fallidos. Intente de nuevo en {mins} min.",
                            headers={"Retry-After": str(int(until - now))})
    ok = secrets.compare_digest((user or "").encode(), PANEL_USER.encode()) \
        and secrets.compare_digest((password or "").encode(), PANEL_PASSWORD.encode())
    if ok:
        with _panel_lock:
            _panel_fails.pop(ip, None)
        return
    with _panel_lock:
        dq = _panel_fails[ip]
        dq.append(now)
        while dq and dq[0] < now - PANEL_FAIL_WINDOW:
            dq.popleft()
        locked = len(dq) >= PANEL_MAX_FAILS
        if locked:
            _panel_locked[ip] = now + PANEL_LOCK_SECS
            dq.clear()
    if locked:
        # Fuerza bruta contra el panel: tambien es un evento de seguridad.
        ua = request.headers.get("user-agent") or "Desconocido"
        data = AlertData(honeytoken_id="Fuerza_Bruta_Panel", device_model="N/D (acceso web)", os_version="N/D",
                         user_agent=ua[:300], channel="panel", alert_email=(user or "")[:120] or None)
        _fire_alert_thread(data, ip, ua, request.headers.get("accept-language"))
        raise HTTPException(status_code=429, detail="Demasiados intentos fallidos. Panel bloqueado 15 min.",
                            headers={"Retry-After": str(PANEL_LOCK_SECS)})
    raise HTTPException(status_code=401, detail="Usuario o contraseña incorrectos.")


def _panel_session_hash(request: Request):
    tok = request.cookies.get(PANEL_COOKIE) or ""
    return hashlib.sha256(tok.encode()).hexdigest() if tok else None


def _panel_auth(request: Request):
    if not PANEL_PASSWORD:
        raise HTTPException(status_code=404, detail="Not Found")
    h = _panel_session_hash(request)
    now = time.time()
    with _panel_lock:
        for k in [k for k, exp in _panel_sessions.items() if exp < now]:
            _panel_sessions.pop(k, None)
        if h and h in _panel_sessions:
            _panel_sessions[h] = now + PANEL_IDLE     # renueva mientras se use
            return
    if request.method == "GET" and "text/html" in (request.headers.get("accept") or ""):
        raise HTTPException(status_code=303, detail="Inicie sesión", headers={"Location": "/panel/login"})
    raise HTTPException(status_code=401, detail="Sesión del panel requerida.")


def _panel_login_page(msg: str = "", status: int = 200):
    aviso = f'<div class="err">{html.escape(msg)}</div>' if msg else ""
    page = f"""<!DOCTYPE html><html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>Acceso al panel - {html.escape(BANK_NAME)}</title><style>
*{{box-sizing:border-box}} body{{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b1220;
font-family:Inter,system-ui,"Segoe UI",Roboto,Arial,sans-serif;color:#0f172a}}
form{{background:#fff;border-radius:16px;padding:30px;width:min(380px,92vw);border-top:4px solid #0e7a3a}}
h1{{font-size:19px;margin:0 0 4px}} p{{color:#64748b;font-size:13px;margin:0 0 18px}}
label{{display:block;font-size:12.5px;color:#475569;font-weight:600;margin:12px 0 6px}}
input{{width:100%;padding:12px;border:1px solid #cbd5e1;border-radius:10px;font-size:16px}}
button{{width:100%;margin-top:20px;padding:13px;border:0;border-radius:10px;background:#0e7a3a;color:#fff;font-weight:700;font-size:15px;cursor:pointer}}
.err{{background:#fee2e2;color:#b91c1c;border-radius:8px;padding:10px 12px;font-size:13px;margin-bottom:6px}}
small{{display:block;color:#94a3b8;font-size:11.5px;margin-top:14px;text-align:center}}
</style></head><body>
<form method="post" action="/panel/login" accept-charset="utf-8" autocomplete="off">
<h1>{html.escape(BANK_NAME)} &middot; Consola de detección</h1><p>Acceso exclusivo del equipo de seguridad.</p>{aviso}
<label for="u">Usuario</label><input id="u" name="user" required autofocus autocapitalize="none">
<label for="c">Contraseña</label><input id="c" name="password" type="password" required>
<button type="submit">Ingresar</button>
<small>La sesión se cierra al salir del panel o tras 15 minutos sin uso.</small></form></body></html>"""
    return HTMLResponse(page, status_code=status, headers={"Cache-Control": "no-store"})


def _form(raw: bytes) -> dict:
    from urllib.parse import parse_qs
    return {k: v[0] for k, v in parse_qs(raw.decode("utf-8", "replace")).items()}


@app.get("/panel/login", include_in_schema=False)
async def panel_login_form():
    if not PANEL_PASSWORD:
        raise HTTPException(status_code=404, detail="Not Found")
    return _panel_login_page()


@app.post("/panel/login", include_in_schema=False)
async def panel_login(request: Request):
    f = _form(await request.body())
    try:
        _panel_check_creds(request, f.get("user", ""), f.get("password", ""))
    except HTTPException as e:
        if e.status_code == 404:
            raise
        return _panel_login_page(str(e.detail), e.status_code)
    tok = secrets.token_urlsafe(32)
    with _panel_lock:
        _panel_sessions[hashlib.sha256(tok.encode()).hexdigest()] = time.time() + PANEL_IDLE
    resp = JSONResponse({"status": "ok"}, status_code=303, headers={"Location": "/panel"})
    resp.set_cookie(PANEL_COOKIE, tok, httponly=True, samesite="strict", path="/panel",
                    secure=request.url.scheme == "https" or request.headers.get("x-forwarded-proto") == "https")
    return resp


@app.post("/panel/logout", include_in_schema=False)
async def panel_logout(request: Request):
    h = _panel_session_hash(request)
    with _panel_lock:
        _panel_sessions.pop(h, None)
    resp = JSONResponse({"status": "ok"}, status_code=303, headers={"Location": "/panel/login"})
    resp.delete_cookie(PANEL_COOKIE, path="/panel")
    return resp


# Script comun de las paginas del panel: cierra la sesion al salir del panel
# (cerrar la pestana, ir a otro sitio o volver atras desde fuera), pero no al
# moverse entre paginas del propio panel.
PANEL_GUARD_JS = """<script>
(function(){
  var K='panelNav';
  function interna(){ try{ sessionStorage.setItem(K, String(Date.now())); }catch(e){} }
  window.panelNav = interna;
  document.addEventListener('click', function(ev){
    var a = ev.target.closest && ev.target.closest('a,button');
    if (a && (!a.href || a.getAttribute('href').charAt(0) === '/' || a.tagName === 'BUTTON')) interna();
  }, true);
  document.addEventListener('submit', interna, true);
  window.addEventListener('pagehide', function(){
    var t = 0; try{ t = +sessionStorage.getItem(K) || 0; sessionStorage.removeItem(K); }catch(e){}
    if (Date.now() - t > 4000) navigator.sendBeacon('/panel/logout');
  });
  window.addEventListener('pageshow', function(ev){ if (ev.persisted) location.reload(); });
})();
</script>"""


def _badge(v):
    if not v:
        return "&mdash;"
    if v.startswith("ok"):
        return '<span class="ok">enviado</span>'
    return f'<span class="bad">{html.escape(v[:160])}</span>'


def config_report():
    """Que esta configurado para notificar (sin mostrar ningun secreto)."""
    brevo_fmt = bool(BREVO_API_KEY) and BREVO_API_KEY.startswith("xkeysib-")
    sender = SMTP_USER or ALERT_EMAIL_TO

    def real(addr):
        # Detecta correos de ejemplo que quedaron sin cambiar.
        return bool(addr) and not any(x in addr.lower() for x in ("correo_de_la_banca", "tucorreo", "ejemplo", "example"))

    def mail_line(nombre, addr):
        if not addr:
            return (False, f"{nombre} FALTA")
        if not real(addr):
            return (False, f"{nombre} = {addr}  <- es un texto de EJEMPLO, pon un correo real")
        return (True, f"{nombre} = {addr}")

    gmail_ok = GMAIL_SCRIPT_URL.startswith("https://script.google.com/") and bool(GMAIL_SCRIPT_SECRET)
    out = [
        (gmail_ok, "Cartero de Gmail (GMAIL_SCRIPT_URL y GMAIL_SCRIPT_SECRET) " + (
            "configurado: las alertas salen desde tu Gmail" if gmail_ok else
            ("incompleto o URL invalida" if GMAIL_SCRIPT_URL or GMAIL_SCRIPT_SECRET else "no configurado (recomendado)"))),
        (bool(TOKEN and CHAT_ID), "Telegram: TELEGRAM_TOKEN y TELEGRAM_CHAT_ID " + ("configurados" if TOKEN and CHAT_ID else "FALTAN")),
        mail_line("Destino de las alertas ALERT_EMAIL_TO", ALERT_EMAIL_TO),
        mail_line("Remitente SMTP_USER", sender),
    ]
    if BREVO_API_KEY:
        out.append((brevo_fmt, "BREVO_API_KEY " + ("con formato correcto (xkeysib-...)" if brevo_fmt else "INVALIDA: debe empezar con xkeysib-")))
    else:
        out.append((False, "BREVO_API_KEY no configurada (en Render el SMTP de Gmail esta bloqueado: hace falta Brevo)"))
    out.append((not DB_NOTE, "Base de datos: " + (DB_NOTE or ("SQLite local" if IS_SQLITE else "PostgreSQL permanente"))))
    out.append((bool(SMTP_USER and SMTP_PASSWORD), "SMTP de respaldo (Gmail) " + ("configurado" if SMTP_USER and SMTP_PASSWORD else "no configurado")))
    return out


@app.get("/panel/prueba-correo", response_class=HTMLResponse, include_in_schema=False)
async def panel_test_email(_: None = Depends(_panel_auth)):
    destino = ALERT_EMAIL_TO
    resultado = _send_email(
        destino,
        f"[{BANK_NAME}] Prueba de correo del panel de seguridad",
        f"<p>Este es un correo de prueba del panel de alertas de {html.escape(BANK_NAME)}. "
        "Si lo recibes, las alertas por correo funcionan.</p>",
    )
    ok = resultado.startswith("ok")
    consejo = "" if ok else (
        "<p>Revisa: que GMAIL_SCRIPT_URL sea la URL /exec del script, que GMAIL_SCRIPT_SECRET sea igual a la "
        "CLAVE del script y que la implementacion tenga acceso <b>Cualquier usuario</b>.</p>")
    return (f"<html><body style='font-family:system-ui;padding:30px'>"
            f"<h2>{'&#9989; Correo enviado' if ok else '&#10060; El correo fallo'}</h2>"
            f"<p>Destino: {html.escape(destino or 'sin destino (falta ALERT_EMAIL_TO)')}</p>"
            f"<p>Resultado: <code>{html.escape(resultado)}</code></p>{consejo}"
            f"<p><a href='/panel'>&larr; Volver al panel</a></p>{PANEL_GUARD_JS}</body></html>")


CSV_COLS = ["id", "fecha_panama", "honeytoken_id", "canal", "ip_address", "geo_city", "geo_region", "geo_country",
            "geo_isp", "device_brand", "device_model", "os_version", "user_agent", "accept_language", "timezone",
            "gps_lat", "gps_long", "cuenta_usada", "telegram_status", "email_status", "server_secs", "total_secs"]


@app.get("/panel/chat", response_class=HTMLResponse, include_in_schema=False)
async def panel_chat(_: None = Depends(_panel_auth)):
    db = SessionLocal()
    try:
        ms = db.query(ChatMessage).order_by(ChatMessage.id.desc()).limit(600).all()
    finally:
        db.close()
    convs = {}
    for m in reversed(ms):
        convs.setdefault(m.conv, []).append(m)
    orden = sorted(convs.items(), key=lambda kv: kv[1][-1].id, reverse=True)
    bloques = []
    for conv, lista in orden:
        nombre = next((m.name for m in lista if m.sender == "cliente"), "Cliente")
        pendiente = lista[-1].sender == "cliente"
        burbujas = "".join(
            f'<div class="msg {m.sender}"><span>{html.escape(m.text)}</span>'
            f'<small>{"Asesor" if m.sender == "asesor" else html.escape(nombre)} &middot; {_chat_json(m)["ts"]}</small></div>'
            for m in lista[-40:])
        bloques.append(
            f'<section class="conv"><div class="ch"><b>{html.escape(nombre)}</b>'
            f'{"<span class=pend>Esperando respuesta</span>" if pendiente else "<span class=okk>Respondido</span>"}'
            f'<span class="id">{html.escape(conv[:8])}…</span></div><div class="msgs">{burbujas}</div>'
            f'<form method="post" accept-charset="utf-8" action="/panel/chat/{html.escape(conv)}"><input name="text" maxlength="500" required '
            f'placeholder="Escriba la respuesta como asesor…" autocomplete="off"><button>Enviar</button></form></section>')
    cuerpo = "".join(bloques) or '<p class="empty">Todavía no hay conversaciones. Cuando un cliente pida un asesor desde la app, aparecerá aquí.</p>'
    return f"""<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Chats de soporte · {html.escape(BANK_NAME)}</title><style>
body{{margin:0;font-family:Inter,Segoe UI,Arial,sans-serif;background:#f4f6f9;color:#0f172a}}
header{{background:#0b1f2a;color:#fff;padding:16px 24px;display:flex;align-items:center;gap:14px}} header h1{{font-size:18px;margin:0;flex:1}}
header a{{color:#fff;background:rgba(255,255,255,.12);padding:8px 14px;border-radius:8px;text-decoration:none;font-size:13px;font-weight:600}}
main{{max-width:900px;margin:0 auto;padding:20px}} .conv{{background:#fff;border:1px solid #e5e9f0;border-radius:14px;margin-bottom:16px;overflow:hidden}}
.ch{{display:flex;gap:10px;align-items:center;padding:12px 16px;border-bottom:1px solid #f1f5f9}} .ch b{{flex:1}}
.id{{font-family:monospace;color:#94a3b8;font-size:12px}} .pend{{background:#fef3c7;color:#a16207;font-size:11px;font-weight:700;padding:3px 9px;border-radius:999px}}
.okk{{background:#dcfce7;color:#15803d;font-size:11px;font-weight:700;padding:3px 9px;border-radius:999px}}
.msgs{{padding:12px 16px;display:flex;flex-direction:column;gap:8px;max-height:360px;overflow:auto}}
.msg{{max-width:75%;display:flex;flex-direction:column}} .msg span{{padding:9px 12px;border-radius:12px;font-size:14px;line-height:1.4}}
.msg small{{font-size:11px;color:#94a3b8;margin-top:3px}} .cliente{{align-self:flex-start}} .cliente span{{background:#f1f5f9}}
.asesor{{align-self:flex-end;text-align:right}} .asesor span{{background:#0e7a3a;color:#fff}}
form{{display:flex;gap:8px;padding:12px 16px;border-top:1px solid #f1f5f9}} input{{flex:1;padding:10px 12px;border:1px solid #e5e9f0;border-radius:10px;font-size:14px}}
button{{background:#0e7a3a;color:#fff;border:0;border-radius:10px;padding:0 18px;font-weight:700;cursor:pointer}} .empty{{color:#64748b;text-align:center;padding:40px}}
</style></head><body><header><h1>Chats de soporte</h1><a href="/panel/chat">Actualizar</a><a href="/panel">Volver a la consola</a></header>
<main>{cuerpo}</main>{PANEL_GUARD_JS}</body></html>"""


@app.post("/panel/chat/{conv}", include_in_schema=False)
async def panel_chat_reply(conv: str, request: Request, _: None = Depends(_panel_auth)):
    from urllib.parse import parse_qs
    if not CONV_RE.fullmatch(conv):
        raise HTTPException(status_code=400, detail="Conversacion invalida.")
    raw = (await request.body()).decode("utf-8", "replace")
    text = (parse_qs(raw).get("text") or [""])[0].strip()[:500]
    if text:
        db = SessionLocal()
        try:
            db.add(ChatMessage(conv=conv, name="Asesor", sender="asesor", text=text))
            db.commit()
        finally:
            db.close()
    from fastapi.responses import RedirectResponse
    return RedirectResponse("/panel/chat", status_code=303)


@app.get("/panel/export.csv", include_in_schema=False)
async def panel_export(_: None = Depends(_panel_auth)):
    """Evidencia forense: todas las alertas en CSV (se abre en Excel)."""
    import csv, io
    from fastapi.responses import Response
    db = SessionLocal()
    try:
        rows = db.query(AlertRecord).order_by(AlertRecord.id.asc()).all()
    finally:
        db.close()
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(CSV_COLS)
    def safe(v):
        # Evita inyeccion de formulas al abrir el CSV en Excel (=, +, -, @).
        v = "" if v is None else str(v)
        return "'" + v if v[:1] in ("=", "+", "-", "@") and not _is_number(v) else v
    for r in rows:
        fecha = (r.timestamp - datetime.timedelta(hours=5)).strftime("%Y-%m-%d %H:%M:%S") if r.timestamp else ""
        w.writerow([safe(x) for x in (
            r.id, fecha, r.honeytoken_id, r.channel, r.ip_address, r.geo_city, r.geo_region, r.geo_country,
            r.geo_isp, r.device_brand, r.device_model, r.os_version, r.user_agent, r.accept_language, r.timezone,
            r.gps_lat, r.gps_long, r.alert_email, r.telegram_status, r.email_status, r.server_secs, r.total_secs)])
    nombre = f"alertas_honeytoken_{datetime.datetime.utcnow():%Y%m%d}.csv"
    # BOM para que Excel lea bien las tildes
    return Response("\ufeff" + buf.getvalue(), media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": f'attachment; filename="{nombre}"'})


def _is_number(v):
    try:
        float(v)
        return True
    except ValueError:
        return False


# Iconos de linea (SVG en linea, sin librerias externas) para la consola.
_ICONS = {
    "shield": '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
    "bell": '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
    "clock": '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    "pin": '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0z"/><circle cx="12" cy="10" r="3"/>',
    "send": '<path d="m22 2-7 20-4-9-9-4z"/><path d="M22 2 11 13"/>',
    "zap": '<path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/>',
    "download": '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
    "refresh": '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
    "mail": '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 5L2 7"/>',
    "key": '<circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6"/><path d="m15.5 7.5 3 3L22 7l-3-3"/>',
    "server": '<rect x="2" y="2" width="20" height="8" rx="2"/><rect x="2" y="14" width="20" height="8" rx="2"/><path d="M6 6h.01M6 18h.01"/>',
    "globe": '<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>',
    "flask": '<path d="M9 3h6M10 3v6L4 20a1 1 0 0 0 .9 1.5h14.2A1 1 0 0 0 20 20l-6-11V3"/>',
    "check": '<circle cx="12" cy="12" r="10"/><path d="m8 12 3 3 5-6"/>',
    "x": '<circle cx="12" cy="12" r="10"/><path d="m15 9-6 6M9 9l6 6"/>',
    "activity": '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
    "chart": '<path d="M3 3v18h18"/><path d="M18 17V9M13 17V5M8 17v-3"/>',
    "file": '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M9 13h6M9 17h4"/>',
    "lock": '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    "map": '<path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3z"/><path d="M9 3v15M15 6v15"/>',
    "code": '<path d="m16 18 6-6-6-6M8 6l-6 6 6 6"/>',
}


def _svg(name, cls=""):
    c = f' class="{cls}"' if cls else ""
    return f'<svg viewBox="0 0 24 24"{c} aria-hidden="true">{_ICONS[name]}</svg>'


def _severity(token):
    """Nivel de severidad del evento segun el tipo de senuelo activado."""
    t = token or ""
    if t.startswith(PRUEBA_PREFIX):
        return "Prueba", "s-test"
    if t.startswith(("Acceso_Servidor_ACH", "Credencial_Trampa", "Recuperacion_Trampa", "API_Key_Trampa", "Documento_Trampa:abierto",
                     "Portal_Colaboradores")):
        return "Crítica", "s-crit"
    if t.startswith(("Ruta_Trampa", "Documento_Trampa", "Fuerza_Bruta_Panel", "Exportacion_Masiva")):
        return "Alta", "s-alta"
    return "Media", "s-media"


def _status(v):
    if not v:
        return '<span class="muted">&mdash;</span>'
    if v.startswith("ok"):
        return f'<span class="st ok" title="{html.escape(v)}">{_svg("check")}Enviado</span>'
    return f'<span class="st bad" title="{html.escape(v[:300])}">{_svg("x")}Falló</span>'


def _huella(r):
    """Celda con la huella del cliente: tipo, idioma, zona horaria, tiempo en la app, pantalla."""
    e = lambda v: html.escape(str(v))
    kind = r.client_kind or classify_client(r.user_agent)
    cls = " class='tool'" if kind.startswith(("Herramienta", "Robot")) else ""
    partes = [f"<b{cls}>{e(kind)}</b>"]
    lang = r.client_lang or (r.accept_language or "").split(",")[0]
    if lang:
        partes.append(f"Idioma: {e(lang)}")
    if r.timezone:
        partes.append(f"Zona: {e(r.timezone)}")
    if r.dwell_secs is not None:
        partes.append(f"En la app: {e(_fmt_dwell(r.dwell_secs))}")
    if r.screen:
        partes.append(f"Pantalla: {e(r.screen)}")
    if r.referrer:
        partes.append(f"Desde: {e(r.referrer[:60])}")
    return "<div class='hu'>" + "<br>".join(partes) + "</div>"


def _decoy_group(token):
    t = token or ""
    if t.startswith(PRUEBA_PREFIX):
        return "Pruebas controladas"
    if t.startswith("Acceso_Servidor_ACH"):
        return "Botón ACH (app)"
    if t.startswith("Portal_Colaboradores"):
        return "Portal de colaboradores (app)"
    if t.startswith("Exportacion_Masiva"):
        return "Exportación masiva (app)"
    if t.startswith(("Credencial_Trampa", "Recuperacion_Trampa")):
        return "Credenciales trampa"
    if t.startswith("Ruta_Trampa_Web"):
        return "Rutas trampa (página)"
    if t.startswith("Ruta_Trampa:"):
        return "Rutas trampa (servidor)"
    if t.startswith("API_Key_Trampa"):
        return "API key trampa"
    if t.startswith("Documento_Trampa"):
        return "Documento trampa"
    if t.startswith("Fuerza_Bruta_Panel"):
        return "Fuerza bruta al panel"
    return "Otros"


def _bars(items, color="#0e7a3a", fmt=str):
    """Grafico de barras horizontal en HTML puro (sin librerias externas)."""
    if not items:
        return '<div class="empty">Sin datos todavía.</div>'
    mx = max(v for _, v in items) or 1
    out = []
    for label, v in items:
        w = round(100 * v / mx) if v else 0
        out.append(f'<div class="bar"><span class="bl">{html.escape(str(label))}</span>'
                   f'<span class="bt"><span class="bf" style="width:{w}%;background:{color}"></span></span>'
                   f'<span class="bv">{html.escape(fmt(v))}</span></div>')
    return "".join(out)


# ---------------------------------------------------------------------------
# Trampas: encenderlas es inmediato; apagarlas exige un codigo enviado al correo
# del equipo de seguridad (ALERT_EMAIL_TO), por si alguien tomo la sesion del panel.
# ---------------------------------------------------------------------------
@app.post("/panel/traps/{key}/on", include_in_schema=False)
async def panel_trap_on(key: str, _: None = Depends(_panel_auth)):
    if key not in TRAP_NAMES:
        raise HTTPException(status_code=404, detail="Trampa desconocida.")
    set_trap(key, True)
    return {"status": "ok", "enabled": True}


@app.post("/panel/traps/{key}/code", include_in_schema=False)
async def panel_trap_code(key: str, request: Request, _: None = Depends(_panel_auth)):
    if key not in TRAP_NAMES:
        raise HTTPException(status_code=404, detail="Trampa desconocida.")
    if not ALERT_EMAIL_TO:
        raise HTTPException(status_code=400, detail="Falta ALERT_EMAIL_TO: no hay correo al cual enviar el código.")
    return _issue_code(ALERT_EMAIL_TO, client_ip(request), "panel")


class TrapOff(BaseModel):
    code: str = Field(max_length=10)


@app.post("/panel/traps/{key}/off", include_in_schema=False)
async def panel_trap_off(key: str, body: TrapOff, _: None = Depends(_panel_auth)):
    if key not in TRAP_NAMES:
        raise HTTPException(status_code=404, detail="Trampa desconocida.")
    res = await otp_verify(OtpVerify(email=ALERT_EMAIL_TO, code=body.code))
    if not res["valid"]:
        msg = {"expired": "El código venció. Solicite otro.",
               "blocked": "Demasiados intentos. Solicite otro código."}.get(res["reason"], "Código incorrecto.")
        raise HTTPException(status_code=400, detail=msg)
    set_trap(key, False)
    print(f"[Trampas] Apagada desde el panel: {key}")
    return {"status": "ok", "enabled": False}


# ---------------------------------------------------------------------------
# Monitor en vivo: la app avisa cada 20 s que sigue abierta (sin datos personales).
# ---------------------------------------------------------------------------
class Presence(BaseModel):
    sid: str = Field(min_length=12, max_length=40, pattern=r"^[A-Za-z0-9_-]+$")
    logged: bool = False
    bye: bool = False
    app: Optional[str] = Field(default=None, max_length=20)   # web | android | ios


ONLINE_SECS = 60      # sin latido en 60 s = desconectado


@app.post("/presence")
async def presence(request: Request):
    # Se lee el cuerpo a mano: al cerrar, la app usa sendBeacon con text/plain
    # (un tipo "simple" que el navegador envia a otro dominio sin preflight).
    try:
        body = Presence(**json.loads((await request.body()) or b"{}"))
    except Exception:
        raise HTTPException(status_code=422, detail="Datos inválidos.")
    now = datetime.datetime.utcnow()
    db = SessionLocal()
    try:
        v = db.get(Visit, body.sid)
        if v is None:
            if body.bye:
                return {"ok": True}
            ua = request.headers.get("user-agent") or ""
            kind = {"android": "App Android", "ios": "App iPhone"}.get(body.app or "", classify_client(ua))
            v = Visit(sid=body.sid, start=now, last=now, logged=0, kind=kind[:60])
            db.add(v)
        # Al cerrar se retrocede el ultimo latido para que salga de "conectados" de inmediato.
        v.last = now - datetime.timedelta(seconds=ONLINE_SECS + 1) if body.bye else now
        if body.logged:
            v.logged = 1
        db.commit()
    finally:
        db.close()
    return {"ok": True}


def _live_stats():
    now = datetime.datetime.utcnow()
    desde = now - datetime.timedelta(minutes=60)
    hoy0 = (now - datetime.timedelta(hours=5)).replace(hour=0, minute=0, second=0, microsecond=0) + datetime.timedelta(hours=5)
    db = SessionLocal()
    try:
        recientes = db.query(Visit).filter(Visit.last >= min(desde, hoy0)).all()
    finally:
        db.close()
    corte = now - datetime.timedelta(seconds=ONLINE_SECS)
    dur = lambda v: max(0.0, ((v.last if v.last < corte else now) - v.start).total_seconds())
    online = [v for v in recientes if v.last >= corte]
    hoy = [v for v in recientes if v.start >= hoy0]
    serie = []
    for i in range(59, -1, -1):
        a = now - datetime.timedelta(minutes=i + 1)
        b = now - datetime.timedelta(minutes=i)
        n = sum(1 for v in recientes if v.start < b and (v.last >= a))
        serie.append({"t": (b - datetime.timedelta(hours=5)).strftime("%H:%M"), "n": n})
    duraciones = [dur(v) for v in hoy]
    return {
        "online": len(online),
        "online_logged": sum(1 for v in online if v.logged),
        "today": len(hoy),
        "avg_secs": round(sum(duraciones) / len(duraciones), 1) if duraciones else 0,
        "max_secs": round(max(duraciones), 1) if duraciones else 0,
        "series": serie,
        "sessions": [{"secs": round(dur(v)), "logged": bool(v.logged), "kind": v.kind or ""}
                     for v in sorted(online, key=lambda v: v.start)][:30],
    }


@app.post("/panel/accounts/{username}/code", include_in_schema=False)
async def panel_account_code(username: str, request: Request, _: None = Depends(_panel_auth)):
    if not is_blocked(username):
        raise HTTPException(status_code=404, detail="Esa cuenta no está suspendida.")
    if not ALERT_EMAIL_TO:
        raise HTTPException(status_code=400, detail="Falta ALERT_EMAIL_TO: no hay correo del administrador al cual enviar el código.")
    return _issue_code(ALERT_EMAIL_TO, client_ip(request), "panel_unlock")


class UnblockBody(BaseModel):
    code: str = Field(max_length=10)


@app.post("/panel/accounts/{username}/unblock", include_in_schema=False)
async def panel_unblock(username: str, body: UnblockBody, _: None = Depends(_panel_auth)):
    if not is_blocked(username):
        raise HTTPException(status_code=404, detail="Esa cuenta no está suspendida.")
    res = await otp_verify(OtpVerify(email=ALERT_EMAIL_TO, code=body.code))
    if not res["valid"]:
        msg = {"expired": "El código venció. Solicite otro.",
               "blocked": "Demasiados intentos. Solicite otro código."}.get(res["reason"], "Código incorrecto.")
        raise HTTPException(status_code=400, detail=msg)
    ok = unblock_account(username)
    if not ok:
        raise HTTPException(status_code=404, detail="Esa cuenta no está suspendida.")
    print(f"[Cuentas] Reactivada desde el panel: {username}")
    return {"status": "ok"}


@app.get("/panel/live.json", include_in_schema=False)
async def panel_live(_: None = Depends(_panel_auth)):
    return JSONResponse(_live_stats(), headers={"Cache-Control": "no-store"})


@app.get("/panel", response_class=HTMLResponse, include_in_schema=False)
async def panel(_: None = Depends(_panel_auth)):
    db = SessionLocal()
    try:
        rows = db.query(AlertRecord).order_by(AlertRecord.id.desc()).limit(200).all()
        total = db.query(AlertRecord).count()
        bloqueadas = db.query(BlockedAccount).order_by(BlockedAccount.at.desc()).all()
        from sqlalchemy import func
        por_token = dict(db.query(AlertRecord.honeytoken_id, func.count(AlertRecord.id)).group_by(AlertRecord.honeytoken_id).all())
        stats = db.query(AlertRecord.timestamp, AlertRecord.honeytoken_id, AlertRecord.total_secs,
                         AlertRecord.server_secs, AlertRecord.telegram_status).order_by(AlertRecord.id.desc()).limit(5000).all()
    finally:
        db.close()
    # --- Graficos y metricas (RF-08 y RNF-01) ---
    hoy_pa = (datetime.datetime.utcnow() - datetime.timedelta(hours=5)).date()
    dias = [hoy_pa - datetime.timedelta(days=i) for i in range(13, -1, -1)]
    por_dia = {d: 0 for d in dias}
    por_grupo = defaultdict(int)
    tiempos = []
    tg_ok = tg_total = 0
    for ts, tok, tsec, ssec, tg in stats:
        if ts:
            d = (ts - datetime.timedelta(hours=5)).date()
            if d in por_dia:
                por_dia[d] += 1
        por_grupo[_decoy_group(tok)] += 1
        t = tsec if tsec is not None else ssec
        if t is not None:
            tiempos.append(t)
        if tg is not None:
            tg_total += 1
            tg_ok += 1 if tg.startswith("ok") else 0
    chart_dias = _bars([(d.strftime("%d/%m"), por_dia[d]) for d in dias])
    chart_grupo = _bars(sorted(por_grupo.items(), key=lambda x: -x[1]), "#0369a1")
    ult = tiempos[:20][::-1]
    chart_tiempo = _bars([(f"Alerta {i + 1}", t) for i, t in enumerate(ult)], "#7c3aed", lambda v: f"{v:.2f} s")
    prom = (sum(tiempos) / len(tiempos)) if tiempos else None
    bajo5 = (100 * sum(1 for t in tiempos if t < 5) / len(tiempos)) if tiempos else None
    efect = (100 * tg_ok / tg_total) if tg_total else None
    pct = lambda v: "&mdash;" if v is None else f"{v:.0f}%"
    e = lambda v: html.escape(str(v)) if v not in (None, "") else "&mdash;"
    hoy = datetime.datetime.utcnow().date()
    hoy_n = sum(1 for r in rows if r.timestamp and r.timestamp.date() == hoy)
    con_gps = sum(1 for r in rows if r.gps_lat is not None)
    trs = []
    ahora_utc = datetime.datetime.utcnow()
    for r in rows:
        tiene_punto = (r.gps_lat is not None and r.gps_long is not None) or (r.geo_lat is not None and r.geo_lon is not None)
        mapa = (f'<button type="button" class="map" onclick="verEnMapa({r.id})">{_svg("pin")}Ver mapa</button>'
                + ('' if r.gps_lat is not None else '<br><span class="muted">aprox. por IP</span>')
                if tiene_punto else '<span class="muted">Sin ubicación</span>')
        lugar = ", ".join(x for x in (r.geo_city, r.geo_country) if x)
        fecha = (r.timestamp - datetime.timedelta(hours=5)).strftime("%d/%m/%Y %H:%M:%S") if r.timestamp else ""
        nuevo = r.timestamp and (ahora_utc - r.timestamp).total_seconds() < 600
        tt = r.total_secs if r.total_secs is not None else r.server_secs
        tiempo = "&mdash;" if tt is None else f'<span class="tag {"ok" if tt < 5 else "bad"}">{tt:.2f} s</span>'
        sev, sev_cls = _severity(r.honeytoken_id)
        trs.append(
            f"<tr><td class='muted'>{r.id}</td><td style='white-space:nowrap'>{e(fecha)}{'<span class=new>NUEVA</span>' if nuevo else ''}</td>"
            f"<td><span class='sev {sev_cls}'>{sev}</span></td>"
            f"<td><b>{e(_decoy_group(r.honeytoken_id))}</b><br><span class='mono muted'>{e(r.honeytoken_id)}</span>"
            f"<br><span class='muted'>cuenta: {e(r.alert_email)}</span></td><td>{e(r.channel)}</td>"
            f"<td class='mono'>{e(r.ip_address)}</td><td>{e(lugar)}<br><span class='muted'>{e(r.geo_isp)}</span></td>"
            f"<td>{_huella(r)}</td>"
            f"<td>{e(r.device_model)}<br><span class='muted'>{e(r.os_version)}</span></td><td>{mapa}</td>"
            f"<td>{_status(r.telegram_status)}</td><td>{_status(r.email_status)}</td><td>{tiempo}</td></tr>"
        )
    body = "".join(trs) or '<tr><td colspan="13" style="text-align:center;padding:36px;color:#94a3b8">Sin alertas todavía. Los señuelos están activos.</td></tr>'
    def cuenta(prefijo):
        return sum(n for t, n in por_token.items() if (t or "").startswith(prefijo))
    decoys = [
        ("Botón ACH (app)", "Más → Servicios empresariales → Acceso a Servidor de Pruebas ACH. Captura IP, GPS y dispositivo.", cuenta("Acceso_Servidor_ACH")),
        ("Portal de colaboradores (app)", "Enlace '¿Eres colaborador? Portal interno' en el login. Cada intento registra el código probado y la clave enmascarada.", cuenta("Portal_Colaboradores")),
        ("Exportación masiva (app)", "Más → Mis datos → Exportar todas mis cuentas. Detecta a quien intenta sacar todo el historial de una cuenta tomada.", cuenta("Exportacion_Masiva")),
        ("Credenciales trampa", "Usuarios " + ", ".join(sorted(HONEY_USERS)) + " (soporte.ach está 'olvidado' en el código de la página).", cuenta("Credencial_Trampa")),
        ("Rutas trampa del servidor", ", ".join(TRAP_PATHS) + " (anunciadas en robots.txt).", cuenta("Ruta_Trampa:")),
        ("Rutas trampa de la página", "/admin, /backup, /ach-interno, /intranet, /wp-admin... en coopeve-web.", cuenta("Ruta_Trampa_Web")),
        ("API key trampa", "Clave de API falsa 'olvidada' en el código de la página y en el documento trampa. Cualquier uso la delata.", cuenta("API_Key_Trampa")),
        ("Documento trampa", f"{DOC_TRAP_PATH}: Word con credenciales falsas. Avisa al descargarlo y al abrirlo.", cuenta("Documento_Trampa")),
        ("Fuerza bruta al panel", f"{PANEL_MAX_FAILS} contraseñas erróneas en 15 min bloquean la IP y disparan una alerta.", cuenta("Fuerza_Bruta_Panel")),
        ("Pruebas controladas", "Pruebas de intrusión lanzadas desde el modo jurado de la app (miden el tiempo de respuesta).", cuenta(PRUEBA_PREFIX)),
    ]
    apagadas = traps_off()
    decoy_html = "".join(
        f"<div class='decoy{' off' if k in apagadas else ''}' id='trap-{k}'><div class='dh'><span class='ico t-{tone}'>{_svg(ic)}</span>"
        + (f"<span class='state off'>Apagada</span>" if k in apagadas else "<span class='live'><i></i>Activa</span>")
        + f"</div><b>{html.escape(n)}</b>"
        f"<div class='d'>{html.escape(d)}</div><div class='n'><span>{c}</span> activaciones"
        f"<button type='button' class='sw{' on' if k not in apagadas else ''}' role='switch' aria-checked='{'false' if k in apagadas else 'true'}'"
        f" aria-label='Encender o apagar {html.escape(n)}' onclick=\"toggleTrap('{k}')\"><i></i></button></div>"
        f"<div class='otp' hidden></div></div>"
        for (k, _tn, _p), (n, d, c), (ic, tone) in zip(TRAPS, decoys, [("server", "red"), ("lock", "red"), ("download", "amber"),
                                                  ("key", "amber"), ("globe", "blue"),
                                                  ("globe", "blue"), ("code", "red"), ("file", "amber"),
                                                  ("lock", "sky"), ("flask", "violet")]))
    diag = "".join(f"<li>{_svg('check' if ok else 'x', 'ok' if ok else 'bad')}<span>{html.escape(txt)}</span></li>"
                   for ok, txt in config_report())
    ahora = (datetime.datetime.utcnow() - datetime.timedelta(hours=5)).strftime("%d/%m/%Y %H:%M")
    puntos = []
    for r in rows:
        lat, lon, fuente = (r.gps_lat, r.gps_long, "GPS") if r.gps_lat is not None else (r.geo_lat, r.geo_lon, "IP")
        if lat is None or lon is None:
            continue
        sev, sev_cls = _severity(r.honeytoken_id)
        puntos.append({"rid": r.id, "lat": lat, "lon": lon, "sev": sev, "cls": sev_cls, "src": fuente,
                       "t": _decoy_group(r.honeytoken_id), "id": r.honeytoken_id or "",
                       "ip": r.ip_address or "", "lugar": ", ".join(x for x in (r.geo_city, r.geo_country) if x),
                       "f": (r.timestamp - datetime.timedelta(hours=5)).strftime("%d/%m %H:%M") if r.timestamp else ""})
    puntos_json = json.dumps(puntos, ensure_ascii=False).replace("<", "\\u003c")
    if bloqueadas:
        filas_bloq = "".join(
            f"<tr><td><b>{html.escape(b.username)}</b></td><td>{html.escape(b.email or '—')}</td>"
            f"<td>{html.escape(b.reason or '—')}<br><span class='mono muted'>{html.escape(b.token or '')}</span></td>"
            f"<td style='white-space:nowrap'>{(b.at - datetime.timedelta(hours=5)).strftime('%d/%m/%Y %H:%M') if b.at else '—'}</td>"
            f"<td><button type='button' class='btn' onclick=\"reactivar('{html.escape(b.username)}')\">{_svg('refresh')}Reactivar</button>"
            f"<div class='otp' id='otp-acc-{html.escape(b.username)}' hidden></div></td></tr>"
            for b in bloqueadas)
        bloq_html = (f"<div class='card tw'><table><tr><th>Usuario</th><th>Correo</th><th>Motivo</th>"
                     f"<th>Suspendida</th><th>Acción</th></tr>{filas_bloq}</table></div>")
    else:
        bloq_html = ("<div class='card' style='padding:20px;color:#64748b'>Ninguna cuenta suspendida. "
                     "Si un cliente activa un señuelo dentro de la app, aparecerá aquí para reactivarla.</div>")
    kpi = lambda ic, tone, label, val, sub="": (
        f"<div class='kpi'><span class='ico t-{tone}'>{_svg(ic)}</span><div><div class='kl'>{label}</div>"
        f"<div class='kv'>{val}</div>{f'<div class=ks>{sub}</div>' if sub else ''}</div></div>")
    kpis = "".join([
        kpi("bell", "red", "Total de alertas", total, f"{hoy_n} hoy"),
        kpi("pin", "blue", "Con ubicación GPS", con_gps, "de las últimas 200"),
        kpi("clock", "violet", "Tiempo promedio", "&mdash;" if prom is None else f"{prom:.2f} s", "detección → aviso"),
        kpi("zap", "green", "Alertas &lt; 5 s", pct(bajo5), "meta RNF-01"),
        kpi("send", "sky", "Entregadas a Telegram", pct(efect), "efectividad del aviso"),
    ])
    pagina = f"""<!DOCTYPE html><html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" crossorigin="">
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js" crossorigin=""></script>
<title>Consola de detección - {html.escape(BANK_NAME)}</title>
<style>
*{{box-sizing:border-box}}
body{{font-family:Inter,system-ui,"Segoe UI",Roboto,Arial,sans-serif;margin:0;background:#f4f6fa;color:#0f172a;font-size:14px}}
svg[aria-hidden]{{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;flex-shrink:0}}
.top{{background:#0b1220;color:#e2e8f0;padding:14px 28px;display:flex;align-items:center;gap:16px;flex-wrap:wrap;border-bottom:3px solid #0e7a3a}}
.brand{{display:flex;align-items:center;gap:12px}} .logo{{width:38px;height:38px;border-radius:10px;background:#0e7a3a;display:grid;place-items:center;color:#fff}}
.logo svg{{width:22px;height:22px}} .brand h1{{margin:0;font-size:17px;color:#fff;letter-spacing:.2px}} .brand small{{color:#94a3b8;font-size:12px}}
.sp{{flex:1}} .live{{display:inline-flex;align-items:center;gap:7px;font-size:12px;font-weight:600;color:#16a34a}}
.top .live{{background:rgba(22,163,74,.12);color:#4ade80;padding:6px 12px;border-radius:999px;border:1px solid rgba(74,222,128,.25)}}
.live i{{width:8px;height:8px;border-radius:50%;background:currentColor;box-shadow:0 0 0 0 currentColor;animation:p 1.8s infinite}}
@keyframes p{{0%{{box-shadow:0 0 0 0 rgba(74,222,128,.6)}}70%{{box-shadow:0 0 0 8px rgba(74,222,128,0)}}100%{{box-shadow:0 0 0 0 rgba(74,222,128,0)}}}}
.upd{{color:#94a3b8;font-size:12px}}
.btn{{display:inline-flex;align-items:center;gap:7px;background:#0e7a3a;color:#fff;text-decoration:none;padding:8px 14px;border-radius:8px;font-weight:600;font-size:13px}}
.btn.ghost{{background:transparent;border:1px solid #334155;color:#e2e8f0}} .btn svg{{width:16px;height:16px}}
main{{padding:22px 28px 36px;max-width:1500px;margin:0 auto}}
h2{{font-size:13px;text-transform:uppercase;letter-spacing:.8px;color:#64748b;margin:26px 0 12px;display:flex;align-items:center;gap:8px}}
h2 svg[aria-hidden]{{width:16px;height:16px}}
.card{{background:#fff;border:1px solid #e5e9f0;border-radius:12px}}
.kpis{{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:14px}}
.kpi{{background:#fff;border:1px solid #e5e9f0;border-radius:12px;padding:16px;display:flex;gap:14px;align-items:center}}
.ico{{width:42px;height:42px;border-radius:10px;display:grid;place-items:center}} .ico svg{{width:21px;height:21px}}
.t-red{{background:#fee2e2;color:#b91c1c}} .t-blue{{background:#dbeafe;color:#1d4ed8}} .t-violet{{background:#ede9fe;color:#6d28d9}}
.t-green{{background:#dcfce7;color:#15803d}} .t-sky{{background:#e0f2fe;color:#0369a1}} .t-amber{{background:#fef3c7;color:#b45309}}
.kl{{font-size:12px;color:#64748b;font-weight:600}} .kv{{font-size:24px;font-weight:800;margin-top:2px}} .ks{{font-size:11.5px;color:#94a3b8;margin-top:1px}}
.charts{{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:14px}}
.chart{{padding:16px 18px}} .chart h3{{margin:0 0 12px;font-size:13.5px}} .empty{{color:#94a3b8;font-size:13px}}
.bar{{display:flex;align-items:center;gap:10px;font-size:12px;margin:5px 0}} .bl{{width:118px;color:#475569;flex-shrink:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}}
.bt{{flex:1;background:#f1f5f9;border-radius:4px;height:10px;overflow:hidden}} .bf{{display:block;height:100%;border-radius:4px}}
.bv{{width:56px;text-align:right;font-weight:700;font-variant-numeric:tabular-nums}}
.decoys{{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:14px}}
.decoy{{background:#fff;border:1px solid #e5e9f0;border-radius:12px;padding:16px}}
.dh{{display:flex;justify-content:space-between;align-items:center;margin-bottom:10px}}
.decoy b{{display:block}} .decoy .d{{font-size:12px;color:#64748b;margin-top:5px;line-height:1.45}}
.decoy .n{{font-size:12px;color:#64748b;margin-top:10px;padding-top:10px;border-top:1px solid #f1f5f9}} .decoy .n span{{font-size:18px;font-weight:800;color:#0f172a}}
.diag{{padding:16px 18px;display:flex;gap:20px;flex-wrap:wrap;align-items:flex-start}}
.diag ul{{margin:0;padding:0;list-style:none;flex:1;min-width:280px}} .diag li{{display:flex;gap:8px;align-items:flex-start;margin:6px 0;font-size:13px}}
.ok{{color:#15803d}} .bad{{color:#b91c1c}}
.tw{{overflow-x:auto}}
table{{width:100%;border-collapse:collapse;font-size:13px}}
th{{background:#f8fafc;text-align:left;padding:11px 12px;font-size:11.5px;text-transform:uppercase;letter-spacing:.5px;color:#64748b;border-bottom:1px solid #e5e9f0;white-space:nowrap}}
td{{padding:11px 12px;border-bottom:1px solid #f1f5f9;vertical-align:top}} tr:hover td{{background:#fafbfd}}
.mono{{font-family:ui-monospace,Consolas,monospace;font-size:12.5px}} .muted{{color:#64748b;font-size:12px}}
.sev{{display:inline-block;padding:3px 9px;border-radius:999px;font-size:11px;font-weight:700;white-space:nowrap}}
.s-crit{{background:#fee2e2;color:#b91c1c}} .s-alta{{background:#ffedd5;color:#c2410c}} .s-media{{background:#fef3c7;color:#a16207}} .s-test{{background:#ede9fe;color:#6d28d9}}
.new{{background:#0e7a3a;color:#fff;font-size:10px;font-weight:700;padding:2px 6px;border-radius:4px;margin-left:6px;vertical-align:middle}}
.st{{display:inline-flex;align-items:center;gap:5px;font-size:12px}} .st svg{{width:16px;height:16px}}
a{{color:#0e7a3a;font-weight:600}} a.map{{display:inline-flex;align-items:center;gap:4px;text-decoration:none}} a.map svg{{width:14px;height:14px}}
.tag{{font-size:12px;font-weight:700}} .tag.ok{{color:#15803d}} .tag.bad{{color:#b91c1c}}
footer{{text-align:center;color:#94a3b8;font-size:12px;padding:10px 0 30px}}
#mapa{{height:380px;border-radius:12px}} .maphead{{display:flex;justify-content:space-between;align-items:center;padding:12px 16px;border-bottom:1px solid #f1f5f9;font-size:12.5px;color:#64748b;flex-wrap:wrap;gap:8px}}
.lg{{display:inline-flex;align-items:center;gap:5px;margin-right:12px}} .lg i{{width:10px;height:10px;border-radius:50%;display:inline-block}}
button.map{{display:inline-flex;align-items:center;gap:4px;background:none;border:0;padding:0;color:#0e7a3a;font-weight:600;font:inherit;cursor:pointer}} button.map svg{{width:14px;height:14px}}
.decoy.off{{background:#f8fafc}} .decoy.off b,.decoy.off .d{{color:#94a3b8}} .state.off{{font-size:12px;font-weight:600;color:#94a3b8}}
.decoy .n{{display:flex;align-items:center;gap:6px}} .decoy .n button{{margin-left:auto}}
.sw{{width:44px;height:24px;border-radius:999px;border:0;background:#cbd5e1;position:relative;cursor:pointer;flex-shrink:0}}
.sw i{{position:absolute;top:3px;left:3px;width:18px;height:18px;border-radius:50%;background:#fff;transition:left .15s}}
.sw.on{{background:#16a34a}} .sw.on i{{left:23px}}
.otp{{margin-top:10px;font-size:12px;color:#475569}} .otp input{{width:100%;padding:9px;border:1px solid #cbd5e1;border-radius:8px;font-size:16px;letter-spacing:4px;text-align:center;margin:6px 0}}
.otp .row{{display:flex;gap:6px}} .otp button{{flex:1;padding:8px;border-radius:8px;border:0;background:#b91c1c;color:#fff;font-weight:700;cursor:pointer}} .otp button.g{{background:#e2e8f0;color:#0f172a}}
.otp .msg{{color:#b91c1c;margin-top:4px}}
.livebox{{padding:16px 18px}} .lk{{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:14px;margin-bottom:14px}}
.lvgrid{{display:grid;grid-template-columns:2fr 1fr;gap:18px}} @media(max-width:800px){{.lvgrid{{grid-template-columns:1fr}}}}
#lvChart{{width:100%;height:170px;background:#f8fafc;border-radius:8px}} .lvlist{{max-height:170px;overflow:auto;font-size:12.5px}}
.lvlist div.r{{display:flex;justify-content:space-between;gap:8px;padding:6px 0;border-bottom:1px solid #f1f5f9}}
.pill{{font-size:11px;font-weight:700;border-radius:999px;padding:1px 7px}} .pill.in{{background:#dcfce7;color:#15803d}} .pill.out{{background:#f1f5f9;color:#64748b}}
.hu{{font-size:12px;line-height:1.55}} .hu b{{font-weight:700}} .tool{{color:#b91c1c;font-weight:700}}
</style></head><body>
<div class="top"><div class="brand"><span class="logo">{_svg('shield')}</span><div><h1>{html.escape(BANK_NAME)} &middot; Consola de detección</h1>
<small>Honeytokens y alertas de intrusión</small></div></div><span class="sp"></span>
<span class="live"><i></i>Monitoreo activo</span><span class="upd">Actualizado {ahora} (Panamá)</span>
<a class="btn ghost" href="/panel">{_svg('refresh')}Actualizar</a><a class="btn ghost" href="/panel/chat">{_svg('mail')}Chats de soporte</a><a class="btn" href="/panel/export.csv">{_svg('download')}Exportar evidencia (CSV)</a>
<form method="post" action="/panel/logout" style="margin:0"><button class="btn ghost" type="submit">{_svg('lock')}Cerrar sesión</button></form></div>
<main>
<div class="kpis">{kpis}</div>
<h2>{_svg('activity')}Usuarios conectados en vivo</h2>
<div class="card livebox"><div class="lk">
<div><div class="kl">Conectados ahora</div><div class="kv" id="lvOn">&mdash;</div><div class="ks" id="lvOnL"></div></div>
<div><div class="kl">Visitas hoy</div><div class="kv" id="lvToday">&mdash;</div><div class="ks">desde las 00:00 (Panamá)</div></div>
<div><div class="kl">Tiempo promedio conectado</div><div class="kv" id="lvAvg">&mdash;</div><div class="ks">visitas de hoy</div></div>
<div><div class="kl">Visita más larga hoy</div><div class="kv" id="lvMax">&mdash;</div><div class="ks"><span class="live"><i></i>se actualiza cada 10 s</span></div></div>
</div>
<div class="lvgrid"><div><div class="kl" style="margin-bottom:6px">Personas conectadas por minuto (última hora)</div><svg id="lvChart" viewBox="0 0 600 170" preserveAspectRatio="none" role="img" aria-label="Conectados por minuto"></svg></div>
<div><div class="kl" style="margin-bottom:6px">Conectados en este momento</div><div id="lvList" class="lvlist"><div class="empty">Cargando…</div></div></div></div></div>
<h2>{_svg('map')}Mapa de ataques</h2>
<div class="card"><div class="maphead"><span>{len(puntos)} eventos ubicados (GPS del equipo o, si no hay, ubicación aproximada por IP)</span>
<span><span class="lg"><i style="background:#dc2626"></i>Crítica</span><span class="lg"><i style="background:#ea580c"></i>Alta</span>
<span class="lg"><i style="background:#ca8a04"></i>Media</span><span class="lg"><i style="background:#7c3aed"></i>Prueba</span></span></div>
<div id="mapa"></div></div>
<h2>{_svg('chart')}Gráficos</h2><div class="charts">
<div class="card chart"><h3>Activaciones por día (últimos 14 días)</h3>{chart_dias}</div>
<div class="card chart"><h3>Activaciones por tipo de señuelo</h3>{chart_grupo}</div>
<div class="card chart"><h3>Tiempo de respuesta (últimas 20 alertas, meta &lt; 5 s)</h3>{chart_tiempo}</div></div>
<h2>{_svg('shield')}Señuelos desplegados</h2><div class="decoys">{decoy_html}</div>
<h2>{_svg('lock')}Cuentas suspendidas por seguridad</h2>{bloq_html}
<h2>{_svg('activity')}Registro de eventos</h2>
<div class="card tw"><table><tr><th>#</th><th>Fecha</th><th>Severidad</th><th>Señuelo</th><th>Canal</th><th>IP de origen</th><th>Ubicación</th>
<th>Huella del cliente</th><th>Dispositivo</th><th>GPS</th><th>Telegram</th><th>Correo</th><th>Tiempo</th></tr>{body}</table></div>
<h2>{_svg('mail')}Canales de notificación</h2>
<div class="card diag"><ul>{diag}</ul><a class="btn" href="/panel/prueba-correo">{_svg('send')}Enviar correo de prueba</a></div>
</main>
<script>
(function(){{
  var pts = {puntos_json};
  if (typeof L === 'undefined') {{ document.getElementById('mapa').innerHTML = '<div class="empty" style="padding:20px">No se pudo cargar el mapa (sin conexión a internet).</div>'; return; }}
  var map = L.map('mapa', {{scrollWheelZoom: false}}).setView([8.6, -80.1], 7);
  L.tileLayer('https://tile.openstreetmap.org/{{z}}/{{x}}/{{y}}.png', {{
    maxZoom: 18, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}}).addTo(map);
  var col = {{'s-crit':'#dc2626','s-alta':'#ea580c','s-media':'#ca8a04','s-test':'#7c3aed'}};
  var esc = function(t){{ var d=document.createElement('div'); d.textContent=t; return d.innerHTML; }};
  var b = [], marcas = {{}};
  window.verEnMapa = function(id){{
    var m = marcas[id]; if (!m) return;
    document.getElementById('mapa').scrollIntoView({{behavior:'smooth', block:'center'}});
    map.flyTo(m.getLatLng(), 13, {{duration: 0.8}});
    setTimeout(function(){{ m.openPopup(); }}, 850);
  }};
  pts.forEach(function(p){{
    var m = L.circleMarker([p.lat, p.lon], {{radius: 8, color: '#fff', weight: 2, fillColor: col[p.cls] || '#64748b', fillOpacity: .9}}).addTo(map);
    m.bindPopup('<b>' + esc(p.t) + '</b> <span style="color:' + (col[p.cls]||'#64748b') + ';font-weight:700">' + esc(p.sev) + '</span><br>'
      + '<span style="font-family:monospace;font-size:11px">' + esc(p.id) + '</span><br>'
      + esc(p.f) + ' &middot; IP ' + esc(p.ip) + '<br>' + esc(p.lugar || '') + ' <i>(' + esc(p.src) + ')</i>');
    b.push([p.lat, p.lon]);
    marcas[p.rid] = m;
  }});
  if (b.length > 1) map.fitBounds(b, {{padding: [40, 40], maxZoom: 12}});
  else if (b.length === 1) map.setView(b[0], 11);
}})();
</script>
<script>
(function(){{
  // ---- Monitor en vivo ----
  var fmt = function(s){{ s = Math.round(s); if (s < 60) return s + ' s'; var m = Math.floor(s/60);
    if (m < 60) return m + ' min ' + (s%60) + ' s'; return Math.floor(m/60) + ' h ' + (m%60) + ' min'; }};
  var esc = function(t){{ var d=document.createElement('div'); d.textContent=t; return d.innerHTML; }};
  function chart(serie){{
    var svg = document.getElementById('lvChart'), W = 600, H = 170, P = 22;
    var mx = Math.max(1, Math.max.apply(null, serie.map(function(p){{ return p.n; }})));
    var x = function(i){{ return P + i * (W - 2*P) / (serie.length - 1); }};
    var y = function(n){{ return H - P - n * (H - 2*P) / mx; }};
    var line = serie.map(function(p, i){{ return (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(p.n).toFixed(1); }}).join(' ');
    var g = '';
    for (var k = 0; k <= mx; k += Math.max(1, Math.ceil(mx/4))) g += '<line x1="'+P+'" x2="'+(W-P)+'" y1="'+y(k)+'" y2="'+y(k)+'" stroke="#e2e8f0"/><text x="4" y="'+(y(k)+4)+'" font-size="10" fill="#94a3b8">'+k+'</text>';
    [0, 15, 30, 45, 59].forEach(function(i){{ g += '<text x="'+x(i)+'" y="'+(H-5)+'" font-size="10" fill="#94a3b8" text-anchor="middle">'+serie[i].t+'</text>'; }});
    svg.innerHTML = g + '<path d="' + line + ' L' + x(serie.length-1) + ' ' + (H-P) + ' L' + x(0) + ' ' + (H-P) + ' Z" fill="rgba(14,122,58,.15)"/>'
      + '<path d="' + line + '" fill="none" stroke="#0e7a3a" stroke-width="2"/>'
      + '<circle cx="' + x(serie.length-1) + '" cy="' + y(serie[serie.length-1].n) + '" r="4" fill="#0e7a3a"/>';
  }}
  function live(){{
    fetch('/panel/live.json', {{credentials: 'same-origin', cache: 'no-store'}}).then(function(r){{
      if (r.status === 401) {{ window.panelNav && panelNav(); location.href = '/panel/login'; throw 0; }}
      return r.json();
    }}).then(function(d){{
      document.getElementById('lvOn').textContent = d.online;
      document.getElementById('lvOnL').textContent = d.online_logged + ' con sesión iniciada';
      document.getElementById('lvToday').textContent = d.today;
      document.getElementById('lvAvg').textContent = fmt(d.avg_secs);
      document.getElementById('lvMax').textContent = fmt(d.max_secs);
      chart(d.series);
      document.getElementById('lvList').innerHTML = d.sessions.length ? d.sessions.map(function(s){{
        return '<div class="r"><span>' + esc(s.kind || 'Visitante') + ' <span class="pill ' + (s.logged ? 'in">dentro de la app' : 'out">en el login') + '</span></span><b>' + fmt(s.secs) + '</b></div>';
      }}).join('') : '<div class="empty">Nadie conectado en este momento.</div>';
    }}).catch(function(){{}});
  }}
  live(); setInterval(live, 10000);

  // ---- Encender / apagar trampas (apagar pide código al correo) ----
  function post(url, body){{
    return fetch(url, {{method: 'POST', credentials: 'same-origin', headers: {{'content-type': 'application/json'}}, body: JSON.stringify(body || {{}})}})
      .then(function(r){{ return r.json().then(function(j){{ if (!r.ok) throw new Error(j.detail || ('Error ' + r.status)); return j; }}); }});
  }}
  window.reactivar = function(u){{
    var box = document.getElementById('otp-acc-' + u);
    if (!box) return;
    box.hidden = false; box.innerHTML = 'Enviando código al correo del administrador…';
    post('/panel/accounts/' + encodeURIComponent(u) + '/code').then(function(r){{
      box.innerHTML = (r.sent ? 'Escriba el código enviado a <b>' + esc(r.masked) + '</b> para reactivar la cuenta.'
          : 'No se pudo enviar el correo. Código de demostración: <b>' + esc(r.demo_code || '') + '</b>')
        + '<input inputmode="numeric" maxlength="6" placeholder="••••••" aria-label="Código de 6 dígitos">'
        + '<div class="row"><button type="button" class="g">Cancelar</button><button type="button">Reactivar</button></div><div class="msg"></div>';
      var inp = box.querySelector('input'), bts = box.querySelectorAll('button'), msg = box.querySelector('.msg');
      inp.focus();
      bts[0].onclick = function(){{ box.hidden = true; box.innerHTML = ''; }};
      bts[1].onclick = function(){{
        post('/panel/accounts/' + encodeURIComponent(u) + '/unblock', {{code: inp.value.trim()}})
          .then(function(){{ panelNav(); location.reload(); }})
          .catch(function(e){{ msg.textContent = e.message; }});
      }};
    }}).catch(function(e){{ box.innerHTML = '<div class="msg">' + esc(e.message) + '</div>'; }});
  }};
  window.toggleTrap = function(k){{
    var card = document.getElementById('trap-' + k), sw = card.querySelector('.sw'), box = card.querySelector('.otp');
    if (!sw.classList.contains('on')) {{
      post('/panel/traps/' + k + '/on').then(function(){{ panelNav(); location.reload(); }}).catch(function(e){{ alert(e.message); }});
      return;
    }}
    box.hidden = false; box.innerHTML = 'Enviando código al correo del equipo de seguridad…';
    post('/panel/traps/' + k + '/code').then(function(r){{
      box.innerHTML = (r.sent ? 'Escriba el código enviado a <b>' + esc(r.masked) + '</b> para apagar esta trampa.'
          : 'No se pudo enviar el correo. Código de demostración: <b>' + esc(r.demo_code || '') + '</b>')
        + '<input inputmode="numeric" maxlength="6" placeholder="••••••" aria-label="Código de 6 dígitos">'
        + '<div class="row"><button type="button" class="g">Cancelar</button><button type="button">Apagar</button></div><div class="msg"></div>';
      var inp = box.querySelector('input'), bts = box.querySelectorAll('button'), msg = box.querySelector('.msg');
      inp.focus();
      bts[0].onclick = function(){{ box.hidden = true; box.innerHTML = ''; }};
      bts[1].onclick = function(){{
        post('/panel/traps/' + k + '/off', {{code: inp.value.trim()}}).then(function(){{ panelNav(); location.reload(); }})
          .catch(function(e){{ msg.textContent = e.message; }});
      }};
    }}).catch(function(e){{ box.innerHTML = '<div class="msg">' + esc(e.message) + '</div>'; }});
  }};

  // Recarga completa cada 60 s (sin cerrar la sesión), salvo si se está escribiendo un código.
  setInterval(function(){{ if (!document.querySelector('.otp:not([hidden])')) {{ panelNav(); location.reload(); }} }}, 60000);
}})();
</script>
{PANEL_GUARD_JS}
<footer>Uso exclusivo del equipo de seguridad. La sesión se cierra al salir del panel o tras 15 minutos sin uso.</footer></body></html>"""
    return HTMLResponse(pagina, headers={"Cache-Control": "no-store"})


if __name__ == "__main__":
    import uvicorn
    port = int(os.getenv("PORT", "8000"))
    uvicorn.run(app, host="0.0.0.0", port=port)
