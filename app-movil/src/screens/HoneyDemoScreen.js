import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors, touchMin } from '../theme';
import Touch from '../components/Touch';
import Icon from '../components/Icon';
import { Blobs } from '../components/Decor';
import { useReducedMotion } from '../components/Motion';
import { SERVER_URL, HONEYTOKEN_ID, ACH_PORTAL } from '../config';
import { CHANNEL } from '../channel';
import { triggerHoneyToken, getTestResult } from '../api';

// ============================================================
// MODO JURADO: explica y muestra que el honeytoken esta activo.
// Se abre tocando 5 veces "Versión 2.0" (en Más o en Configuración).
// Un atacante normal no lo ve: si lo viera, sabria que es una trampa.
// ============================================================
const DECOYS = [
  {
    name: 'Botón "Acceso a Servidor de Pruebas ACH"',
    where: 'Más → Servicios empresariales',
    what: 'Parece un acceso interno. Al tocarlo pide el GPS, finge conectarse y captura IP, ubicación y dispositivo.',
  },
  {
    name: 'Portal de colaboradores',
    where: 'Login → "¿Eres colaborador? Portal interno" (antes de iniciar sesión)',
    what: 'Una "intranet" creíble. Cada intento de ingreso alerta con el código probado y la clave enmascarada, y responde "solo desde la VPN corporativa".',
  },
  {
    name: 'Exportación masiva de datos',
    where: 'Más → Mis datos → Exportar todas mis cuentas y movimientos',
    what: 'Detecta a quien intenta sacar todo el historial de una cuenta tomada. Responde "se enviará a su correo en 24 horas".',
  },
  {
    name: 'Credenciales trampa',
    where: `Usuario "${ACH_PORTAL.user}" escondido en el código de la página`,
    what: 'Nadie legítimo lo conoce. Si alguien lo prueba en el login, el servidor alerta y responde "contraseña incorrecta".',
  },
  {
    name: 'Rutas trampa de la página',
    where: '/admin, /backup, /ach-interno, /intranet, /wp-admin…',
    what: 'Quien las visita ve "Acceso restringido (403)" mientras se envía la alerta. Están anunciadas en robots.txt.',
  },
  {
    name: 'Rutas trampa del servidor',
    where: '/admin, /backup, /ach-interno, /api/v1/ach/export',
    what: 'Atrapan a escáneres automáticos y curiosos que exploran el servidor directamente.',
  },
  {
    name: 'API key falsa',
    where: 'Comentario "olvidado" en el código de la página y en el documento trampa',
    what: 'Una clave con formato real. Cualquier petición que la use recibe "clave revocada" y dispara la alerta.',
  },
  {
    name: 'Documento trampa (Word)',
    where: '/backup/Respaldo_claves_ACH.docx',
    what: 'Un "respaldo de claves" con credenciales falsas. Avisa al descargarlo y otra vez al abrirlo (carga el membrete desde el servidor).',
  },
  {
    name: 'Protección del panel',
    where: 'Panel de seguridad /panel',
    what: '5 contraseñas erróneas en 15 minutos bloquean esa IP y disparan una alerta de fuerza bruta.',
  },
];

// Objetivos del proyecto (Taller 4) y dónde se cumple cada uno en el prototipo.
const OBJETIVOS = [
  { t: 'Analizar requerimientos y amenazas', c: 'Requisitos RF-01…RF-08 y RNF-01…RNF-07; matriz de riesgos de la app.' },
  { t: 'Diseñar la arquitectura y ubicar los honeytokens', c: 'App → servidor FastAPI → base de datos → Telegram y correo; 9 señuelos en app, página, servidor y documentos.' },
  { t: 'Implementar app, telemetría y bot de Telegram', c: 'React Native + Expo, captura de IP/GPS/dispositivo y alerta automática.' },
  { t: 'Validar con pruebas de intrusión controladas', c: 'Botón de prueba abajo: mide el tiempo real y lo guarda en el panel.' },
];

const REQS = [
  ['RF-01', 'Inicio de sesión con usuarios de prueba', 'Login, registro y cuenta demo'],
  ['RF-02', 'Saldos y movimientos simulados', 'Inicio, Cuentas y Movimientos'],
  ['RF-03', 'Transferencias simuladas', 'Transferir y Pago Móvil, con código por correo'],
  ['RF-04', 'Honeytoken oculto', '9 señuelos: botón ACH, portal de colaboradores, exportación, credenciales, rutas, API key, Word y panel'],
  ['RF-05', 'Captura de IP, fecha, modelo, SO y GPS', 'Además ciudad, ISP, idioma, zona horaria, pantalla, tipo de cliente y tiempo en la app'],
  ['RF-06', 'Alerta a Telegram', 'Mensaje con mapa al grupo de seguridad (y correo)'],
  ['RF-07', 'Guardar cada alerta en base de datos', 'PostgreSQL en la nube (SQLite en local)'],
  ['RF-08', 'Tabla y gráficos en el panel', 'Panel /panel con mapa de ataques, gráficos y exportación CSV'],
  ['RNF-01', 'Alerta en menos de 5 s', 'Medido en cada alerta; pruébelo abajo'],
  ['RNF-02', 'Telemetría solo al activar la trampa', 'GPS solo con permiso del sistema (Ley 81 de 2019)'],
  ['RNF-03', 'Servidor disponible (HTTP 200)', 'Estado "Servidor de alertas" arriba'],
  ['RNF-04', 'Uso sin instalación compleja', 'Abre por enlace o QR en el navegador'],
  ['RNF-07', 'Herramientas de código abierto', 'React Native, Expo, Python, FastAPI'],
];

const CAPTURED = [
  'IP pública', 'Ciudad, país y proveedor de internet (por IP)', 'GPS exacto (si acepta el permiso)',
  'Modelo de dispositivo y sistema', 'Navegador e idioma', 'Zona horaria', 'Canal de origen (?c=qr, ?c=whatsapp)',
  'Cuenta usada (correo registrado)', 'Fecha y hora',
];

function PulseDot() {
  const reduced = useReducedMotion();
  const v = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (reduced) return undefined;
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(v, { toValue: 0.3, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: Platform.OS !== 'web' }),
      Animated.timing(v, { toValue: 1, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: Platform.OS !== 'web' }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [reduced]);
  return <Animated.View style={[styles.dot, { opacity: v }]} />;
}

function fmtSecs(v) {
  return v == null ? '—' : `${v.toFixed(2)} s`;
}

// Prueba de intrusión controlada: activa un señuelo de prueba y mide cuánto tarda la alerta.
function IntrusionTest() {
  const [state, setState] = useState('idle'); // idle | running | done | error
  const [res, setRes] = useState(null);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);

  const run = async () => {
    setState('running');
    setRes(null);
    try {
      const r = await triggerHoneyToken(null, { id: 'Prueba_Controlada_ACH' });
      if (!r.ok || !r.ref) throw new Error('sin respuesta');
      const start = Date.now();
      while (alive.current && Date.now() - start < 25000) {
        await new Promise((ok) => setTimeout(ok, 700));
        const out = await getTestResult(r.ref);
        if (out.ready) {
          if (alive.current) { setRes(out); setState('done'); }
          return;
        }
      }
      if (alive.current) setState('error');
    } catch (e) {
      if (alive.current) setState('error');
    }
  };

  const secs = res ? (res.total_secs ?? res.server_secs) : null;
  const tgOk = !!res && res.telegram === 'ok';
  const pass = tgOk && secs != null && secs < 5;
  return (
    <View style={styles.test}>
      <Text style={styles.p}>
        Simula a un intruso tocando el señuelo: se envía una alerta real (marcada como
        <Text style={styles.b}> prueba</Text>) y se mide el tiempo hasta que Telegram la confirma.
      </Text>
      <Touch onPress={run} disabled={state === 'running'} style={[styles.testBtn, state === 'running' && { opacity: 0.6 }]}
        accessibilityLabel="Ejecutar prueba de intrusión controlada">
        {state === 'running'
          ? <ActivityIndicator color="#052e16" />
          : <Text style={styles.testBtnTxt}>{state === 'idle' ? 'Ejecutar prueba de intrusión' : 'Repetir prueba'}</Text>}
      </Touch>
      {state === 'error' && (
        <Text style={[styles.p, { color: '#fca5a5', marginTop: 10 }]}>
          No se obtuvo resultado. Revise la conexión o que el servidor esté en línea e intente de nuevo.
        </Text>
      )}
      {state === 'done' && res && (
        <View style={{ marginTop: 12 }}>
          <View style={[styles.verdict, { borderColor: pass ? '#22c55e' : '#f59e0b' }]}>
            <Text style={[styles.verdictBig, { color: pass ? '#4ade80' : '#fbbf24' }]}>{fmtSecs(secs)}</Text>
            <Text style={styles.verdictTxt}>
              {pass ? '✓ Cumple RNF-01 (menos de 5 segundos)'
                : !tgOk ? 'Telegram no confirmó la entrega: revise el estado en el panel'
                  : 'Supera la meta de 5 s (servidor recién despertado o red lenta): repita la prueba'}
            </Text>
          </View>
          <Text style={styles.row}>Telegram: <Text style={styles.b}>{tgOk ? 'entregada ✓' : (res.telegram || '—')}</Text></Text>
          <Text style={styles.row}>Correo: <Text style={styles.b}>{res.email === 'ok' ? 'entregado ✓' : (res.email || '—')}</Text></Text>
          <Text style={styles.row}>Solo en el servidor: <Text style={styles.b}>{fmtSecs(res.server_secs)}</Text></Text>
          <Text style={styles.row}>IP detectada: <Text style={styles.b}>{res.ip || '—'}</Text>
            {res.city ? ` (${[res.city, res.country].filter(Boolean).join(', ')})` : ''}</Text>
          <Text style={styles.row}>GPS: <Text style={styles.b}>{res.gps ? 'capturado ✓' : 'no permitido'}</Text></Text>
        </View>
      )}
    </View>
  );
}

export default function HoneyDemoScreen({ goBack }) {
  const [server, setServer] = useState('checking'); // checking | online | offline

  useEffect(() => {
    fetch(`${SERVER_URL}/`)
      .then((r) => setServer(r.ok ? 'online' : 'offline'))
      .catch(() => setServer('offline'));
  }, []);

  const serverTxt = { checking: 'Comprobando…', online: 'En línea', offline: 'Sin conexión' }[server];

  return (
    <View style={{ flex: 1, backgroundColor: '#0b1220' }}>
      <View style={styles.header}>
        <Blobs variant="header" />
        <Touch onPress={goBack} style={styles.back} accessibilityLabel="Volver">
          <Icon name="chevronLeft" size={22} color="#cbd5e1" style={{ marginRight: 4 }} />
          <Text style={styles.backTxt}>Volver</Text>
        </Touch>
        <Text style={styles.kicker}>MODO JURADO · CENTRO DE SEGURIDAD</Text>
        <Text style={styles.title}>HoneyToken Coopeve</Text>
        <View style={styles.status}>
          <PulseDot />
          <Text style={styles.statusTxt}>Tu token está ACTIVO</Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 48 }}>
        {/* Estado en vivo */}
        <View style={styles.grid}>
          <View style={styles.kpi}>
            <Text style={styles.kpiLabel}>Servidor de alertas</Text>
            <Text style={[styles.kpiValue, { color: server === 'online' ? '#4ade80' : server === 'offline' ? '#f87171' : '#cbd5e1' }]}>
              {serverTxt}
            </Text>
          </View>
          <View style={styles.kpi}>
            <Text style={styles.kpiLabel}>Señuelos activos</Text>
            <Text style={[styles.kpiValue, { color: '#4ade80' }]}>{DECOYS.length}</Text>
          </View>
          <View style={styles.kpi}>
            <Text style={styles.kpiLabel}>Token principal</Text>
            <Text style={styles.kpiSmall}>{HONEYTOKEN_ID}</Text>
          </View>
          <View style={styles.kpi}>
            <Text style={styles.kpiLabel}>Canal de esta visita</Text>
            <Text style={styles.kpiSmall}>{CHANNEL}</Text>
          </View>
        </View>

        <Text style={styles.h2}>Objetivos del proyecto</Text>
        <Text style={styles.p}>
          <Text style={styles.b}>General: </Text>prototipo funcional de banca móvil para Coopeve con honeytokens que
          detectan y notifican en tiempo real accesos no autorizados.
        </Text>
        {OBJETIVOS.map((o) => (
          <View key={o.t} style={styles.obj}>
            <Text style={styles.objCheck}>✓</Text>
            <View style={{ flex: 1 }}>
              <Text style={styles.objT}>{o.t}</Text>
              <Text style={styles.objC}>{o.c}</Text>
            </View>
          </View>
        ))}

        <Text style={styles.h2}>Prueba de intrusión controlada</Text>
        <IntrusionTest />

        <Text style={styles.h2}>Requisitos cumplidos</Text>
        {REQS.map(([code, req, how]) => (
          <View key={code} style={styles.req}>
            <Text style={styles.reqCode}>{code}</Text>
            <View style={{ flex: 1 }}>
              <Text style={styles.reqT}>{req}</Text>
              <Text style={styles.reqH}>{how}</Text>
            </View>
            <Text style={styles.objCheck}>✓</Text>
          </View>
        ))}

        <Text style={styles.h2}>¿Qué es un honeytoken?</Text>
        <Text style={styles.p}>
          Es una trampa digital. Esta app parece una banca en línea real, pero es un señuelo: ningún cliente
          legítimo tiene motivos para tocar los elementos "internos". Si alguien lo hace, casi seguro es un
          intruso, y el sistema lo registra y avisa al instante al equipo de seguridad, sin que el atacante lo note.
        </Text>

        <Text style={styles.h2}>Señuelos instalados</Text>
        {DECOYS.map((d) => (
          <View key={d.name} style={styles.decoy}>
            <View style={styles.decoyTop}>
              <Text style={styles.decoyName}>{d.name}</Text>
              <Text style={styles.badge}>ACTIVO</Text>
            </View>
            <Text style={styles.decoyWhere}>{d.where}</Text>
            <Text style={styles.decoyWhat}>{d.what}</Text>
          </View>
        ))}

        <Text style={styles.h2}>¿Qué se captura del intruso?</Text>
        <View style={styles.chips}>
          {CAPTURED.map((c) => <Text key={c} style={styles.chip}>{c}</Text>)}
        </View>

        <Text style={styles.h2}>¿A dónde llega la alerta?</Text>
        <Text style={styles.p}>
          1. <Text style={styles.b}>Telegram</Text> del equipo de seguridad, en 1–2 segundos.{'\n'}
          2. <Text style={styles.b}>Correo</Text> de seguridad (nunca al atacante, para no delatar la trampa).{'\n'}
          3. <Text style={styles.b}>Base de datos</Text> y <Text style={styles.b}>panel web protegido</Text> (/panel del servidor),
          con mapa, ubicación y estado de cada aviso.
        </Text>

        <Text style={styles.h2}>Cómo probarlo frente al jurado</Text>
        <Text style={styles.p}>
          1. Inicie sesión (o cree una cuenta) y vaya a <Text style={styles.b}>Más → Servicios empresariales</Text>.{'\n'}
          2. Toque <Text style={styles.b}>Acceso a Servidor de Pruebas ACH</Text> y acepte la ubicación.{'\n'}
          3. La app muestra un "acceso concedido" falso… y la alerta ya llegó a Telegram y al correo.{'\n'}
          4. También puede abrir la página con <Text style={styles.b}>/admin</Text> al final de la dirección.
        </Text>

        <Text style={styles.note}>
          Proyecto académico de seguridad defensiva. Coopeve es una entidad ficticia; no se usan datos reales de clientes.
        </Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    backgroundColor: '#0f3d24', paddingTop: 54, paddingHorizontal: 20, paddingBottom: 22,
    overflow: 'hidden', borderBottomLeftRadius: 24, borderBottomRightRadius: 24,
  },
  back: { marginBottom: 6, marginLeft: -4, flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', minHeight: touchMin },
  backTxt: { color: '#cbd5e1', fontSize: 15 },
  kicker: { color: '#86efac', fontSize: 11, fontWeight: '800', letterSpacing: 1.5 },
  title: { color: '#fff', fontSize: 26, fontWeight: '800', marginTop: 4 },
  status: {
    flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', marginTop: 12,
    backgroundColor: 'rgba(34,197,94,0.18)', borderRadius: 20, paddingHorizontal: 14, paddingVertical: 7,
  },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#22c55e', marginRight: 8 },
  statusTxt: { color: '#dcfce7', fontWeight: '800', fontSize: 14 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  kpi: { flexBasis: '47%', flexGrow: 1, backgroundColor: '#111c2e', borderRadius: 14, padding: 14 },
  kpiLabel: { color: '#94a3b8', fontSize: 12 },
  kpiValue: { fontSize: 20, fontWeight: '800', marginTop: 4 },
  kpiSmall: { color: '#e2e8f0', fontSize: 13, fontWeight: '700', marginTop: 6 },
  h2: { color: '#fff', fontSize: 17, fontWeight: '800', marginTop: 22, marginBottom: 8 },
  p: { color: '#cbd5e1', fontSize: 14, lineHeight: 22 },
  b: { color: '#fff', fontWeight: '700' },
  decoy: { backgroundColor: '#111c2e', borderRadius: 14, padding: 14, marginBottom: 10, borderLeftWidth: 4, borderLeftColor: '#22c55e' },
  decoyTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  decoyName: { color: '#fff', fontSize: 14, fontWeight: '700', flex: 1, paddingRight: 8 },
  badge: {
    color: '#052e16', backgroundColor: '#4ade80', fontSize: 10, fontWeight: '900',
    paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, overflow: 'hidden',
  },
  decoyWhere: { color: '#86efac', fontSize: 12, marginTop: 4 },
  decoyWhat: { color: '#cbd5e1', fontSize: 13, marginTop: 6, lineHeight: 19 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    color: '#e2e8f0', backgroundColor: '#1e293b', fontSize: 12, paddingHorizontal: 10, paddingVertical: 6,
    borderRadius: 14, overflow: 'hidden',
  },
  obj: { flexDirection: 'row', backgroundColor: '#111c2e', borderRadius: 12, padding: 12, marginTop: 8, alignItems: 'flex-start' },
  objCheck: { color: '#4ade80', fontSize: 18, fontWeight: '900', marginRight: 10 },
  objT: { color: '#fff', fontSize: 14, fontWeight: '700' },
  objC: { color: '#94a3b8', fontSize: 12, marginTop: 3, lineHeight: 17 },
  test: { backgroundColor: '#111c2e', borderRadius: 14, padding: 14 },
  testBtn: {
    backgroundColor: '#4ade80', borderRadius: 12, minHeight: touchMin, alignItems: 'center', justifyContent: 'center',
    marginTop: 12, paddingHorizontal: 16,
  },
  testBtnTxt: { color: '#052e16', fontWeight: '900', fontSize: 15 },
  verdict: { borderWidth: 2, borderRadius: 12, padding: 12, alignItems: 'center', marginBottom: 8 },
  verdictBig: { fontSize: 30, fontWeight: '900' },
  verdictTxt: { color: '#e2e8f0', fontSize: 13, marginTop: 2, textAlign: 'center' },
  row: { color: '#cbd5e1', fontSize: 13, marginTop: 4 },
  req: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: '#1e293b', paddingVertical: 9 },
  reqCode: { color: '#86efac', fontSize: 11, fontWeight: '900', width: 54 },
  reqT: { color: '#fff', fontSize: 13, fontWeight: '700' },
  reqH: { color: '#94a3b8', fontSize: 12, marginTop: 2 },
  note: { color: '#64748b', fontSize: 12, marginTop: 26, textAlign: 'center', lineHeight: 18 },
});
