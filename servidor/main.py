from fastapi import FastAPI, Request, BackgroundTasks, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import Optional
from dotenv import load_dotenv
import sys
import os
import copy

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
from sqlalchemy import create_engine, Column, Integer, String, Float, DateTime
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker

# ---------------------------------------------------------------------------
# Configuracion / variables de entorno
# ---------------------------------------------------------------------------
load_dotenv()
TOKEN = os.getenv("TELEGRAM_TOKEN")
CHAT_ID = os.getenv("TELEGRAM_CHAT_ID")
DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./alerts.db")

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

# ---------------------------------------------------------------------------
# Base de datos SQLite
# ---------------------------------------------------------------------------
engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False})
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
    alert_email = Column(String)
    timestamp = Column(DateTime, default=datetime.datetime.utcnow)
    status = Column(String, default="Pendiente")


class User(Base):
    __tablename__ = "users"
    id = Column(Integer, primary_key=True, index=True)
    username = Column(String, unique=True, index=True)
    email = Column(String)
    password = Column(String)
    full_name = Column(String)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)


Base.metadata.create_all(bind=engine)


def _migrate_alert_columns():
    """Agrega columnas nuevas a tablas 'alerts' ya existentes (SQLite).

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


def geo_lookup(ip: str) -> dict:
    """Geolocalizacion aproximada por IP (ciudad, pais, ISP) con ip-api.com.

    Servicio gratuito sin API key. Si falla o la IP es privada, devuelve vacio.
    """
    vacio = {"city": None, "region": None, "country": None, "isp": None}
    if not ip or ip in ("127.0.0.1", "::1", "testclient") or ip.startswith(("10.", "192.168.", "172.")):
        return vacio
    try:
        resp = requests.get(
            f"http://ip-api.com/json/{ip}",
            params={"fields": "status,city,regionName,country,isp"},
            timeout=8,
        )
        data = resp.json()
        if data.get("status") == "success":
            return {
                "city": data.get("city"),
                "region": data.get("regionName"),
                "country": data.get("country"),
                "isp": data.get("isp"),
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
        {"id": "acc_dolares", "type": "Cuenta en Dolares", "number": "04-02 **** **** 1174", "currency": "USD", "balance": 2430.75},
    ],
    "cards": [
        {"id": "card_1", "brand": "VISA", "name": "Coopeve Clasica", "number": "4521 **** **** 7788", "expiry": "08/28", "type": "Debito"},
        {"id": "card_2", "brand": "Mastercard", "name": "Coopeve Oro", "number": "5312 **** **** 2043", "expiry": "11/27", "type": "Credito"},
    ],
    "movements": [
        {"id": 1, "desc": "Supermercado Super 99", "date": "2026-10-21", "amount": -84.60, "currency": "PAB", "category": "Compras"},
        {"id": 2, "desc": "Pago salario Coopeve S.A.", "date": "2026-10-20", "amount": 1850.00, "currency": "PAB", "category": "Ingreso"},
        {"id": 3, "desc": "Netflix", "date": "2026-10-19", "amount": -12.99, "currency": "USD", "category": "Suscripciones"},
        {"id": 4, "desc": "Transferencia Yappy", "date": "2026-10-18", "amount": -45.00, "currency": "PAB", "category": "Transferencia"},
        {"id": 5, "desc": "Gasolinera Terpel", "date": "2026-10-17", "amount": -30.00, "currency": "PAB", "category": "Combustible"},
        {"id": 6, "desc": "Deposito en efectivo", "date": "2026-10-15", "amount": 500.00, "currency": "PAB", "category": "Ingreso"},
        {"id": 7, "desc": "Farmacia Arrocha", "date": "2026-10-14", "amount": -27.35, "currency": "PAB", "category": "Salud"},
    ],
}

# Usuario demo que siempre existe (sin correo propio -> usa el de respaldo)
DEMO_USERS = {
    "jcarlos": {"password": "Coopeve2026", "email": ALERT_EMAIL_TO or "", "full_name": "Juan Carlos Vargas"},
}


def build_profile(full_name: str, email: str) -> dict:
    full_name = (full_name or "Cliente Coopeve").strip()
    parts = full_name.split()
    first_name = " ".join(parts[:2]) if parts else full_name
    profile = copy.deepcopy(BASE_PROFILE)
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
    honeytoken_id: str
    device_model: str
    device_brand: Optional[str] = None  # marca/fabricante (Samsung, Apple, etc.)
    os_version: str
    timezone: Optional[str] = None      # zona horaria del dispositivo
    gps_lat: Optional[float] = None
    gps_long: Optional[float] = None
    user_agent: Optional[str] = None
    alert_email: Optional[str] = None   # correo del usuario logueado (destino)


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


def _send_email(to_email: str, subject: str, body_html: str) -> str:
    if not to_email:
        print("[Email] Sin destinatario; se omite.")
        return "sin destinatario"

    sender = SMTP_USER or ALERT_EMAIL_TO

    # --- Opcion preferida: Brevo (API HTTP, funciona en Render) ---
    if BREVO_API_KEY:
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
                return "ok"
            msg = f"brevo {resp.status_code}: {resp.text[:300]}"
            print(f"[Email/Brevo] {msg}")
            return msg
        except Exception as e:
            msg = f"brevo error: {e}"
            print(f"[Email/Brevo] {msg}")
            return msg

    # --- Respaldo: SMTP (solo en hosts que permitan el puerto SMTP) ---
    if not (SMTP_USER and SMTP_PASSWORD):
        print("[Email] No configurado (falta BREVO_API_KEY o SMTP_USER/SMTP_PASSWORD); se omite.")
        return "no configurado (falta BREVO_API_KEY o SMTP_USER/SMTP_PASSWORD)"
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
        return "ok"
    except Exception as e:
        msg = f"error: {e}"
        print(f"[Email] {msg}")
        return msg


def send_alert(data: AlertData, public_ip: str, user_agent: str = None, accept_language: str = None):
    """Guarda en DB y notifica por Telegram y Correo (al correo del usuario)."""
    recipient = data.alert_email or ALERT_EMAIL_TO
    ua = user_agent or data.user_agent or "Desconocido"

    # Geolocalizacion aproximada por IP (ciudad/pais/ISP del atacante)
    geo = geo_lookup(public_ip)
    geo_line = ", ".join([x for x in (geo["city"], geo["region"], geo["country"]) if x]) or "No disponible"

    # Guardar en DB (si falla, NO debe impedir las notificaciones)
    try:
        db = SessionLocal()
        try:
            db.add(AlertRecord(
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
                alert_email=recipient,
            ))
            db.commit()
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

    device_txt = data.device_model + (f" / {data.device_brand}" if data.device_brand else "")
    tz_txt = f" | TZ: {data.timezone}" if data.timezone else ""

    telegram_html = (
        f"\U0001F6A8 <b>ALERTA DE SEGURIDAD: HONEYTOKEN ACTIVADO</b> \U0001F6A8\n\n"
        f"\U0001F539 <b>Token:</b> {data.honeytoken_id}\n"
        f"\U0001F464 <b>Cuenta:</b> {recipient or 'N/D'}\n"
        f"\U0001F310 <b>IP Publica:</b> {public_ip}\n"
        f"\U0001F3E2 <b>Ubicacion por IP:</b> {geo_line}\n"
        f"\U0001F4E1 <b>Proveedor (ISP):</b> {geo['isp'] or 'N/D'}\n"
        f"\U0001F4F1 <b>Dispositivo:</b> {device_txt} ({data.os_version}){tz_txt}\n"
        f"\U0001F9ED <b>GPS:</b> {gps_text}\n"
        f"{mapa_tg}"
        f"\U0001F310 <b>Navegador:</b> {ua[:200]}\n"
        f"\U0001F5E3️ <b>Idioma:</b> {accept_language or 'N/D'}\n"
        f"⏰ <b>Fecha:</b> {fecha}\n\n"
        f"⚠️ Alerta guardada en DB y notificada."
    )

    email_html = f"""
    <div style="font-family:Arial,Helvetica,sans-serif;max-width:600px;margin:auto;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden">
      <div style="background:#b91c1c;color:#fff;padding:20px 24px">
        <h2 style="margin:0;font-size:18px">&#128680; ALERTA DE SEGURIDAD &mdash; {BANK_NAME}</h2>
        <p style="margin:6px 0 0;font-size:13px;opacity:.9">Se detecto acceso al servidor interno (HoneyToken) desde tu cuenta</p>
      </div>
      <div style="padding:24px;color:#1e293b">
        <table style="width:100%;border-collapse:collapse;font-size:14px">
          <tr><td style="padding:8px 0;color:#64748b;width:150px">Token</td><td style="padding:8px 0"><b>{data.honeytoken_id}</b></td></tr>
          <tr><td style="padding:8px 0;color:#64748b">Cuenta</td><td style="padding:8px 0">{recipient or 'N/D'}</td></tr>
          <tr><td style="padding:8px 0;color:#64748b">IP publica</td><td style="padding:8px 0">{public_ip}</td></tr>
          <tr><td style="padding:8px 0;color:#64748b">Ubicacion por IP</td><td style="padding:8px 0">{geo_line}</td></tr>
          <tr><td style="padding:8px 0;color:#64748b">Proveedor (ISP)</td><td style="padding:8px 0">{geo['isp'] or 'N/D'}</td></tr>
          <tr><td style="padding:8px 0;color:#64748b">Dispositivo</td><td style="padding:8px 0">{device_txt} ({data.os_version})</td></tr>
          <tr><td style="padding:8px 0;color:#64748b">Zona horaria</td><td style="padding:8px 0">{data.timezone or 'N/D'}</td></tr>
          <tr><td style="padding:8px 0;color:#64748b">GPS</td><td style="padding:8px 0">{gps_text}</td></tr>
          <tr><td style="padding:8px 0;color:#64748b">Navegador</td><td style="padding:8px 0;word-break:break-all">{ua[:300]}</td></tr>
          <tr><td style="padding:8px 0;color:#64748b">Idioma</td><td style="padding:8px 0">{accept_language or 'N/D'}</td></tr>
          <tr><td style="padding:8px 0;color:#64748b">Fecha</td><td style="padding:8px 0">{fecha}</td></tr>
        </table>
        {mapa_btn}
        <p style="margin-top:20px;font-size:12px;color:#94a3b8">Sistema de seguridad defensiva de {BANK_NAME}. Alerta registrada en la base de datos.</p>
      </div>
    </div>
    """

    _send_telegram(telegram_html)
    _send_email(recipient, f"[{BANK_NAME}] Alerta de seguridad: HoneyToken activado", email_html)


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------
@app.get("/")
async def root():
    return {"status": "online", "message": f"Servidor de HoneyToken {BANK_NAME} activo"}


@app.post("/register")
async def register(data: RegisterData):
    username = data.username.strip().lower()
    if not username or not data.password or not data.email:
        raise HTTPException(status_code=400, detail="Faltan datos obligatorios.")
    if username in DEMO_USERS:
        raise HTTPException(status_code=409, detail="Ese usuario ya existe.")
    db = SessionLocal()
    try:
        existing = db.query(User).filter(User.username == username).first()
        if existing:
            raise HTTPException(status_code=409, detail="Ese usuario ya existe.")
        db.add(User(
            username=username,
            email=data.email.strip(),
            password=data.password,
            full_name=data.full_name.strip(),
        ))
        db.commit()
    finally:
        db.close()
    # Auto-login: devolvemos el perfil ya listo
    return {"status": "success", "profile": build_profile(data.full_name, data.email)}


@app.post("/login")
async def login(creds: LoginData):
    username = creds.username.strip().lower()

    # 1) Usuario demo
    demo = DEMO_USERS.get(username)
    if demo and demo["password"] == creds.password:
        return {"status": "success", "profile": build_profile(demo["full_name"], demo["email"])}

    # 2) Usuario registrado en la DB
    db = SessionLocal()
    try:
        user = db.query(User).filter(User.username == username).first()
    finally:
        db.close()
    if user and user.password == creds.password:
        return {"status": "success", "profile": build_profile(user.full_name, user.email)}

    raise HTTPException(status_code=401, detail="Usuario o contrasena incorrectos")


@app.post("/alert")
async def trigger_alert(alert: AlertData, request: Request, background_tasks: BackgroundTasks):
    public_ip = request.headers.get("x-forwarded-for", request.client.host)
    if public_ip and "," in public_ip:
        public_ip = public_ip.split(",")[0].strip()
    user_agent = request.headers.get("user-agent")
    accept_language = request.headers.get("accept-language")
    background_tasks.add_task(send_alert, alert, public_ip, user_agent, accept_language)
    return {"status": "success", "message": "Senuelo activado", "redirect": "senuelo_exito"}


if __name__ == "__main__":
    import uvicorn
    port = int(os.getenv("PORT", "8000"))
    uvicorn.run(app, host="0.0.0.0", port=port)
