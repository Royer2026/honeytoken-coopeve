from fastapi import FastAPI, Request, BackgroundTasks, HTTPException, Depends
from fastapi.responses import HTMLResponse, PlainTextResponse, JSONResponse
from fastapi.security import HTTPBasic, HTTPBasicCredentials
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
from sqlalchemy import create_engine, Column, Integer, String, Float, DateTime, Text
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
    return profile


# ---------------------------------------------------------------------------
# Modelos de entrada
# ---------------------------------------------------------------------------
class RegisterData(BaseModel):
    full_name: str
    email: str
    username: str
    password: str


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


def send_alert(data: AlertData, public_ip: str, user_agent: str = None, accept_language: str = None,
               received_at: float = None, ref: str = None):
    """Guarda en DB y notifica por Telegram y Correo (al correo del usuario)."""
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
        perfil = generate_profile()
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


def apply_tx(data: dict, tx: TxData) -> dict:
    """Aplica un pago al perfil (dict). Lanza HTTPException si no se puede."""
    amount = round(tx.amount, 2)
    accounts = data.get("accounts", [])
    acc = next((a for a in accounts if a["id"] == (tx.account or "acc_ahorro")), None) or (accounts[0] if accounts else None)
    if not acc or acc.get("currency", "PAB") != "PAB":
        raise HTTPException(status_code=400, detail="Cuenta de origen invalida.")
    if amount > round(acc["balance"], 2):
        raise HTTPException(status_code=400, detail="Fondos insuficientes.")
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
    hoy = (datetime.datetime.utcnow() - datetime.timedelta(hours=5)).date().isoformat()
    movs = data.setdefault("movements", [])
    movs.append({"id": max([m.get("id", 0) for m in movs] + [0]) + 1, "desc": tx.desc.strip()[:120] or "Pago",
                 "date": hoy, "amount": -amount, "currency": "PAB", "category": tx.category.strip()[:40],
                 "account": acc["id"]})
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
        user.profile_json = json.dumps(data, ensure_ascii=False)
        db.commit()
        profile = build_profile(user.full_name, user.email, data)
    finally:
        db.close()
    profile["session"] = token
    return {"status": "success", "profile": profile}


PRUEBA_PREFIX = "Prueba_Controlada"


@app.post("/alert")
async def trigger_alert(alert: AlertData, request: Request, background_tasks: BackgroundTasks):
    received_at = time.time()
    public_ip = client_ip(request)
    ref = secrets.token_hex(8)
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
    email = (body.email or "").strip()
    key = _otp_key(email)
    if not _otp_allowed({"e:" + key: 5, "ip:" + client_ip(request): 20}):
        raise HTTPException(status_code=429, detail="Demasiadas solicitudes de código. Espere unos minutos.")
    code = f"{secrets.randbelow(1_000_000):06d}"
    with _otp_lock:
        _otp_codes[key] = {"code": code, "exp": time.time() + OTP_TTL, "tries": 0}

    sent = False
    if "@" in email:
        html_body = f"""
        <div style="font-family:Arial,Helvetica,sans-serif;max-width:480px;margin:auto;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden">
          <div style="background:#0e7a3a;color:#fff;padding:18px 22px"><b style="font-size:18px">{html.escape(BANK_NAME)}</b> &middot; Banca en L&iacute;nea</div>
          <div style="padding:22px;color:#0f172a">
            <p>Su c&oacute;digo de seguridad para autorizar la transferencia es:</p>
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
_basic = HTTPBasic(auto_error=False)


PANEL_MAX_FAILS = 5          # intentos fallidos permitidos...
PANEL_FAIL_WINDOW = 900      # ...en 15 minutos
PANEL_LOCK_SECS = 900        # bloqueo de 15 minutos
_panel_fails = defaultdict(deque)
_panel_locked = {}
_panel_lock = threading.Lock()


def _panel_auth(request: Request, creds: HTTPBasicCredentials = Depends(_basic)):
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
    ok = creds is not None and secrets.compare_digest(creds.username.encode(), PANEL_USER.encode()) \
        and secrets.compare_digest(creds.password.encode(), PANEL_PASSWORD.encode())
    if ok:
        with _panel_lock:
            _panel_fails.pop(ip, None)
        return
    if creds is not None:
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
                             user_agent=ua[:300], channel="panel", alert_email=(creds.username or "")[:120] or None)
            _fire_alert_thread(data, ip, ua, request.headers.get("accept-language"))
            raise HTTPException(status_code=429, detail="Demasiados intentos fallidos. Panel bloqueado 15 min.",
                                headers={"Retry-After": str(PANEL_LOCK_SECS)})
    raise HTTPException(status_code=401, detail="No autorizado", headers={"WWW-Authenticate": "Basic"})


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
            f"<p><a href='/panel'>&larr; Volver al panel</a></p></body></html>")


CSV_COLS = ["id", "fecha_panama", "honeytoken_id", "canal", "ip_address", "geo_city", "geo_region", "geo_country",
            "geo_isp", "device_brand", "device_model", "os_version", "user_agent", "accept_language", "timezone",
            "gps_lat", "gps_long", "cuenta_usada", "telegram_status", "email_status", "server_secs", "total_secs"]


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
    if t.startswith(("Acceso_Servidor_ACH", "Credencial_Trampa", "API_Key_Trampa", "Documento_Trampa:abierto",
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
    if t.startswith("Credencial_Trampa"):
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


@app.get("/panel", response_class=HTMLResponse, include_in_schema=False)
async def panel(_: None = Depends(_panel_auth)):
    db = SessionLocal()
    try:
        rows = db.query(AlertRecord).order_by(AlertRecord.id.desc()).limit(200).all()
        total = db.query(AlertRecord).count()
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
        mapa = (f'<a class="map" href="https://www.google.com/maps?q={r.gps_lat},{r.gps_long}" target="_blank" rel="noopener">{_svg("pin")}Ver mapa</a>'
                if r.gps_lat is not None and r.gps_long is not None else '<span class="muted">Sin GPS</span>')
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
    decoy_html = "".join(
        f"<div class='decoy'><div class='dh'><span class='ico t-{tone}'>{_svg(ic)}</span>"
        f"<span class='live'><i></i>Activo</span></div><b>{html.escape(n)}</b>"
        f"<div class='d'>{html.escape(d)}</div><div class='n'><span>{c}</span> activaciones</div></div>"
        for (n, d, c), (ic, tone) in zip(decoys, [("server", "red"), ("lock", "red"), ("download", "amber"),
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
        puntos.append({"lat": lat, "lon": lon, "sev": sev, "cls": sev_cls, "src": fuente,
                       "t": _decoy_group(r.honeytoken_id), "id": r.honeytoken_id or "",
                       "ip": r.ip_address or "", "lugar": ", ".join(x for x in (r.geo_city, r.geo_country) if x),
                       "f": (r.timestamp - datetime.timedelta(hours=5)).strftime("%d/%m %H:%M") if r.timestamp else ""})
    puntos_json = json.dumps(puntos, ensure_ascii=False).replace("<", "\\u003c")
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
    return f"""<!DOCTYPE html><html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<meta http-equiv="refresh" content="60">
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
.hu{{font-size:12px;line-height:1.55}} .hu b{{font-weight:700}} .tool{{color:#b91c1c;font-weight:700}}
</style></head><body>
<div class="top"><div class="brand"><span class="logo">{_svg('shield')}</span><div><h1>{html.escape(BANK_NAME)} &middot; Consola de detección</h1>
<small>Honeytokens y alertas de intrusión</small></div></div><span class="sp"></span>
<span class="live"><i></i>Monitoreo activo</span><span class="upd">Actualizado {ahora} (Panamá)</span>
<a class="btn ghost" href="/panel">{_svg('refresh')}Actualizar</a><a class="btn" href="/panel/export.csv">{_svg('download')}Exportar evidencia (CSV)</a></div>
<main>
<div class="kpis">{kpis}</div>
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
  var b = [];
  pts.forEach(function(p){{
    var m = L.circleMarker([p.lat, p.lon], {{radius: 8, color: '#fff', weight: 2, fillColor: col[p.cls] || '#64748b', fillOpacity: .9}}).addTo(map);
    m.bindPopup('<b>' + esc(p.t) + '</b> <span style="color:' + (col[p.cls]||'#64748b') + ';font-weight:700">' + esc(p.sev) + '</span><br>'
      + '<span style="font-family:monospace;font-size:11px">' + esc(p.id) + '</span><br>'
      + esc(p.f) + ' &middot; IP ' + esc(p.ip) + '<br>' + esc(p.lugar || '') + ' <i>(' + esc(p.src) + ')</i>');
    b.push([p.lat, p.lon]);
  }});
  if (b.length > 1) map.fitBounds(b, {{padding: [40, 40], maxZoom: 12}});
  else if (b.length === 1) map.setView(b[0], 11);
}})();
</script>
<footer>Uso exclusivo del equipo de seguridad. Esta página se actualiza sola cada 60 segundos.</footer></body></html>"""


if __name__ == "__main__":
    import uvicorn
    port = int(os.getenv("PORT", "8000"))
    uvicorn.run(app, host="0.0.0.0", port=port)
