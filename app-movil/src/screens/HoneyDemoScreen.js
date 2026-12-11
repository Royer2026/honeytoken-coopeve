import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors, touchMin } from '../theme';
import Touch from '../components/Touch';
import Icon from '../components/Icon';
import { Blobs } from '../components/Decor';
import { useReducedMotion } from '../components/Motion';
import { SERVER_URL, HONEYTOKEN_ID, ACH_PORTAL } from '../config';
import { CHANNEL } from '../channel';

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
  note: { color: '#64748b', fontSize: 12, marginTop: 26, textAlign: 'center', lineHeight: 18 },
});
