from fastapi import FastAPI, Request, BackgroundTasks, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from dotenv import load_dotenv
import os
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

# Correo (Gmail SMTP por defecto)
SMTP_HOST = os.getenv("SMTP_HOST", "smtp.gmail.com")
SMTP_PORT = int(os.getenv("SMTP_PORT", "587"))
SMTP_USER = os.getenv("SMTP_USER")            # correo que envia (remitente)
SMTP_PASSWORD = os.getenv("SMTP_PASSWORD")    # App Password de 16 caracteres
ALERT_EMAIL_TO = os.getenv("ALERT_EMAIL_TO")  # a donde llega la alerta (correo de la banca)
BANK_NAME = os.getenv("BANK_NAME", "Coopeve")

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
    os_version = Column(String)
    gps_lat = Column(Float)
    gps_long = Column(Float)
    timestamp = Column(DateTime, default=datetime.datetime.utcnow)
    status = Column(String, default="Pendiente")


Base.metadata.create_all(bind=engine)

# ---------------------------------------------------------------------------
# App
# ---------------------------------------------------------------------------
app = FastAPI(title="HoneyToken Coopeve Server")

# Permitir que la app (Expo Go / web) consuma el API desde cualquier origen
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ---------------------------------------------------------------------------
# "Base de datos" de usuarios y perfil bancario (demo / senuelo)
# Cualquiera de estas credenciales permite entrar a la banca falsa.
# ---------------------------------------------------------------------------
DEMO_PROFILE = {
    "fullName": "Juan Carlos Vargas",
    "firstName": "Juan Carlos",
    "accounts": [
        {
            "id": "acc_ahorro",
            "type": "Cuenta de Ahorros",
            "number": "CR05 0152 **** **** 4821",
            "currency": "CRC",
            "balance": 1250000.00,
        },
        {
            "id": "acc_corriente",
            "type": "Cuenta Corriente",
            "number": "CR05 0152 **** **** 9033",
            "currency": "CRC",
            "balance": 385400.50,
        },
        {
            "id": "acc_dolares",
            "type": "Cuenta en Dolares",
            "number": "CR05 0152 **** **** 1174",
            "currency": "USD",
            "balance": 2430.75,
        },
    ],
    "cards": [
        {
            "id": "card_1",
            "brand": "VISA",
            "name": "Coopeve Clasica",
            "number": "4521 **** **** 7788",
            "expiry": "08/28",
            "type": "Debito",
        },
        {
            "id": "card_2",
            "brand": "Mastercard",
            "name": "Coopeve Oro",
            "number": "5312 **** **** 2043",
            "expiry": "11/27",
            "type": "Credito",
        },
    ],
    "movements": [
        {"id": 1, "desc": "Supermercado Automercado", "date": "2026-10-21", "amount": -45800.00, "currency": "CRC", "category": "Compras"},
        {"id": 2, "desc": "Pago salario Coopeve S.A.", "date": "2026-10-20", "amount": 785000.00, "currency": "CRC", "category": "Ingreso"},
        {"id": 3, "desc": "Netflix", "date": "2026-10-19", "amount": -7990.00, "currency": "CRC", "category": "Suscripciones"},
        {"id": 4, "desc": "Transferencia SINPE Movil", "date": "2026-10-18", "amount": -25000.00, "currency": "CRC", "category": "Transferencia"},
        {"id": 5, "desc": "Gasolinera Delta", "date": "2026-10-17", "amount": -30000.00, "currency": "CRC", "category": "Combustible"},
        {"id": 6, "desc": "Deposito en efectivo", "date": "2026-10-15", "amount": 100000.00, "currency": "CRC", "category": "Ingreso"},
        {"id": 7, "desc": "Farmacia Fischel", "date": "2026-10-14", "amount": -18650.00, "currency": "CRC", "category": "Salud"},
    ],
}

# Credenciales validas del senuelo (usuario: contrasena)
VALID_USERS = {
    "jcarlos": "Coopeve2026",
    "juan.vargas": "Coopeve2026",
}


# ---------------------------------------------------------------------------
# Modelos de entrada
# ---------------------------------------------------------------------------
class LoginData(BaseModel):
    username: str
    password: str


class AlertData(BaseModel):
    honeytoken_id: str
    device_model: str
    os_version: str
    gps_lat: float = None
    gps_long: float = None
    user_agent: str = None


# ---------------------------------------------------------------------------
# Envio de alertas (Telegram + Correo + DB)
# ---------------------------------------------------------------------------
def _send_telegram(message_html: str):
    if not TOKEN or not CHAT_ID:
        print("[Telegram] No configurado (falta TELEGRAM_TOKEN/CHAT_ID); se omite.")
        return
    url = f"https://api.telegram.org/bot{TOKEN}/sendMessage"
    payload = {"chat_id": CHAT_ID, "text": message_html, "parse_mode": "HTML"}
    try:
        resp = requests.post(url, json=payload, timeout=10)
        if not resp.ok:
            print(f"[Telegram] Rechazo el mensaje ({resp.status_code}): {resp.text}")
        else:
            print("[Telegram] Alerta enviada.")
    except Exception as e:
        print(f"[Telegram] Error enviando: {e}")


def _send_email(subject: str, body_html: str):
    if not (SMTP_USER and SMTP_PASSWORD and ALERT_EMAIL_TO):
        print("[Email] No configurado (falta SMTP_USER/SMTP_PASSWORD/ALERT_EMAIL_TO); se omite.")
        return
    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = f"{BANK_NAME} Seguridad <{SMTP_USER}>"
    msg["To"] = ALERT_EMAIL_TO
    msg.set_content("Active la vista HTML para ver esta alerta de seguridad.")
    msg.add_alternative(body_html, subtype="html")
    try:
        context = ssl.create_default_context()
        with smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=15) as server:
            server.starttls(context=context)
            server.login(SMTP_USER, SMTP_PASSWORD)
            server.send_message(msg)
        print(f"[Email] Alerta enviada a {ALERT_EMAIL_TO}.")
    except Exception as e:
        print(f"[Email] Error enviando: {e}")


def send_alert(data: AlertData, public_ip: str):
    """Guarda en DB y notifica por Telegram y Correo."""
    # 1. Guardar en Base de Datos
    db = SessionLocal()
    try:
        new_alert = AlertRecord(
            honeytoken_id=data.honeytoken_id,
            ip_address=public_ip,
            device_model=data.device_model,
            os_version=data.os_version,
            gps_lat=data.gps_lat,
            gps_long=data.gps_long,
        )
        db.add(new_alert)
        db.commit()
    finally:
        db.close()

    # 2. Construir mensaje
    fecha = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    maps_link = f"https://www.google.com/maps?q={data.gps_lat},{data.gps_long}"

    telegram_html = (
        f"\U0001F6A8 <b>ALERTA DE SEGURIDAD: HONEYTOKEN ACTIVADO</b> \U0001F6A8\n\n"
        f"\U0001F539 <b>Token:</b> {data.honeytoken_id}\n"
        f"\U0001F310 <b>IP Publica:</b> {public_ip}\n"
        f"\U0001F4F1 <b>Dispositivo:</b> {data.device_model} ({data.os_version})\n"
        f"\U0001F4CD <b>GPS:</b> {data.gps_lat}, {data.gps_long}\n"
        f"\U0001F5FA️ <b>Mapa:</b> {maps_link}\n"
        f"⏰ <b>Fecha:</b> {fecha}\n\n"
        f"⚠️ <b>Accion:</b> Alerta guardada en DB y notificada al equipo."
    )

    email_html = f"""
    <div style="font-family:Arial,Helvetica,sans-serif;max-width:600px;margin:auto;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden">
      <div style="background:#b91c1c;color:#fff;padding:20px 24px">
        <h2 style="margin:0;font-size:18px">&#128680; ALERTA DE SEGURIDAD &mdash; {BANK_NAME}</h2>
        <p style="margin:6px 0 0;font-size:13px;opacity:.9">HoneyToken activado: alguien accedio al senuelo</p>
      </div>
      <div style="padding:24px;color:#1e293b">
        <table style="width:100%;border-collapse:collapse;font-size:14px">
          <tr><td style="padding:8px 0;color:#64748b;width:140px">Token</td><td style="padding:8px 0"><b>{data.honeytoken_id}</b></td></tr>
          <tr><td style="padding:8px 0;color:#64748b">IP publica</td><td style="padding:8px 0">{public_ip}</td></tr>
          <tr><td style="padding:8px 0;color:#64748b">Dispositivo</td><td style="padding:8px 0">{data.device_model} ({data.os_version})</td></tr>
          <tr><td style="padding:8px 0;color:#64748b">GPS</td><td style="padding:8px 0">{data.gps_lat}, {data.gps_long}</td></tr>
          <tr><td style="padding:8px 0;color:#64748b">Fecha</td><td style="padding:8px 0">{fecha}</td></tr>
        </table>
        <a href="{maps_link}" style="display:inline-block;margin-top:16px;background:#2563eb;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;font-size:14px">&#128506;&#65039; Ver ubicacion en Google Maps</a>
        <p style="margin-top:20px;font-size:12px;color:#94a3b8">Este es un sistema de seguridad defensiva. La alerta quedo registrada en la base de datos.</p>
      </div>
    </div>
    """

    # 3. Enviar
    _send_telegram(telegram_html)
    _send_email(f"[{BANK_NAME}] Alerta de seguridad: HoneyToken activado", email_html)


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------
@app.get("/")
async def root():
    return {"status": "online", "message": f"Servidor de HoneyToken {BANK_NAME} activo"}


@app.post("/login")
async def login(creds: LoginData):
    user = creds.username.strip().lower()
    expected = VALID_USERS.get(user)
    if expected is None or expected != creds.password:
        raise HTTPException(status_code=401, detail="Usuario o contrasena incorrectos")
    return {"status": "success", "profile": DEMO_PROFILE}


@app.post("/alert")
async def trigger_alert(alert: AlertData, request: Request, background_tasks: BackgroundTasks):
    public_ip = request.headers.get("x-forwarded-for", request.client.host)
    if public_ip and "," in public_ip:
        public_ip = public_ip.split(",")[0].strip()
    background_tasks.add_task(send_alert, alert, public_ip)
    return {"status": "success", "message": "Senuelo activado", "redirect": "senuelo_exito"}


if __name__ == "__main__":
    import uvicorn
    # En hosting (Render/Railway) el puerto llega por la variable PORT.
    port = int(os.getenv("PORT", "8000"))
    uvicorn.run(app, host="0.0.0.0", port=port)
