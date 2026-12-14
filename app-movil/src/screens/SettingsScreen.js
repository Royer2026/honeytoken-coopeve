import React, { useState } from 'react';
import { StyleSheet, Text, View, ScrollView, Switch } from 'react-native';
import { colors, shadowSoft, touchMin } from '../theme';
import Touch from '../components/Touch';
import Icon from '../components/Icon';
import SecretTap from '../components/SecretTap';
import { Blobs } from '../components/Decor';
import { notify } from '../notify';

// Configuracion de la Banca en Linea. Cada opcion explica para que sirve,
// asi quien la vea entiende que haria aunque la demo no la guarde.
function mask(email) {
  if (!email || !email.includes('@')) return 'sin correo registrado';
  const [u, d] = email.split('@');
  return `${u.slice(0, 1)}***${u.length > 2 ? u.slice(-1) : ''}@${d}`;
}

function Row({ icon, title, desc, right, last }) {
  return (
    <View style={[styles.row, !last && styles.divider]}>
      <View style={styles.iconBox}><Icon name={icon} size={18} color={colors.primary} /></View>
      <View style={{ flex: 1, paddingRight: 10 }}>
        <Text style={styles.rowTitle}>{title}</Text>
        <Text style={styles.rowDesc}>{desc}</Text>
      </View>
      {right}
    </View>
  );
}

export default function SettingsScreen({ profile, goBack, navigate }) {
  const [movAlerts, setMovAlerts] = useState(true);
  const [promos, setPromos] = useState(false);
  const [biometric, setBiometric] = useState(false);

  const sw = (value, setter, label) => (
    <Switch
      value={value}
      onValueChange={setter}
      trackColor={{ false: '#cbd5e1', true: '#86efac' }}
      thumbColor={value ? colors.primary : '#f8fafc'}
      accessibilityLabel={label}
    />
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={styles.header}>
        <Blobs variant="header" />
        <Touch onPress={goBack} style={styles.back} accessibilityLabel="Volver">
          <Icon name="chevronLeft" size={22} color={colors.onPrimarySoft} style={{ marginRight: 4 }} />
          <Text style={styles.backTxt}>Volver</Text>
        </Touch>
        <Text style={styles.title}>Configuración</Text>
        <Text style={styles.sub}>Personaliza tu Banca en Línea</Text>
      </View>

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <Text style={styles.section}>Notificaciones</Text>
        <View style={[styles.box, shadowSoft]}>
          <Row
            icon="bell"
            title="Avisos de movimientos"
            desc="Te enviamos un correo cada vez que hay una compra, depósito o transferencia en tus cuentas."
            right={sw(movAlerts, setMovAlerts, 'Avisos de movimientos')}
          />
          <Row
            icon="receipt"
            title="Promociones y beneficios"
            desc="Ofertas de tarjetas, préstamos y descuentos con comercios afiliados."
            right={sw(promos, setPromos, 'Promociones y beneficios')}
            last
          />
        </View>

        <Text style={styles.section}>Seguridad de acceso</Text>
        <View style={[styles.box, shadowSoft]}>
          <Row
            icon="fingerprint"
            title="Ingreso con huella"
            desc="Entra sin escribir la contraseña usando el lector de huella de tu teléfono."
            right={sw(biometric, (v) => {
              setBiometric(v);
              if (v) notify('Ingreso con huella', 'Se activará la próxima vez que inicies sesión en un dispositivo compatible.');
            }, 'Ingreso con huella')}
          />
          <Row
            icon="lock"
            title="Código de seguridad"
            desc={`Para autorizar transferencias te enviamos un código de 6 dígitos a ${mask(profile.email)}. Vence en 5 minutos.`}
          />
          <Row
            icon="shield"
            title="Cierre automático de sesión"
            desc="Si no usas la app durante 5 minutos, cerramos tu sesión para proteger tu dinero."
            right={<Text style={styles.value}>5 min</Text>}
          />
          <Row
            icon="phone"
            title="Dispositivos de confianza"
            desc="Este dispositivo está autorizado. Si pierdes tu teléfono, llama a la sucursal para bloquearlo."
            right={<Text style={styles.value}>1</Text>}
            last
          />
        </View>

        <Text style={styles.section}>Cómo protegemos tu cuenta</Text>
        <View style={[styles.box, shadowSoft, { paddingVertical: 14 }]}>
          <Text style={styles.para}>
            • <Text style={styles.bold}>Conexión cifrada:</Text> todo lo que envías viaja protegido (HTTPS).{'\n'}
            • <Text style={styles.bold}>Doble verificación:</Text> las transferencias requieren un código enviado a tu correo.{'\n'}
            • <Text style={styles.bold}>Monitoreo 24/7:</Text> un sistema de detección de intrusos vigila accesos sospechosos y alerta al equipo de seguridad.{'\n'}
            • <Text style={styles.bold}>Trampas HoneyToken:</Text> dentro de nuestros sistemas hay datos señuelo (claves, accesos y archivos falsos) que ningún cliente usa. Si alguien los toca, sabemos al instante que es un intruso: registramos su IP, ubicación y dispositivo y avisamos al equipo de seguridad por Telegram y correo, antes de que llegue a tu dinero.{'\n'}
            • <Text style={styles.bold}>Nunca te pediremos</Text> tu contraseña ni tu código por teléfono o mensaje.
          </Text>
        </View>

        <SecretTap style={styles.version} onUnlock={() => navigate('honeydemo')}>
          Coopeve R.L.  ·  Versión 2.0
        </SecretTap>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    backgroundColor: colors.primary, paddingTop: 54, paddingHorizontal: 20, paddingBottom: 20,
    overflow: 'hidden', borderBottomLeftRadius: 24, borderBottomRightRadius: 24,
  },
  back: { marginBottom: 6, marginLeft: -4, flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', minHeight: touchMin },
  backTxt: { color: colors.onPrimarySoft, fontSize: 15 },
  title: { color: '#fff', fontSize: 26, fontWeight: '800' },
  sub: { color: colors.onPrimarySoft, fontSize: 13, marginTop: 2 },
  section: { fontSize: 14, fontWeight: '800', color: colors.muted, marginLeft: 6, marginTop: 18, marginBottom: 8 },
  box: { backgroundColor: '#fff', borderRadius: 16, paddingHorizontal: 16 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, minHeight: touchMin + 8 },
  divider: { borderBottomWidth: 1, borderBottomColor: colors.border },
  iconBox: {
    width: 36, height: 36, borderRadius: 10, backgroundColor: colors.softTint,
    alignItems: 'center', justifyContent: 'center', marginRight: 12,
  },
  rowTitle: { fontSize: 15, fontWeight: '600', color: colors.text },
  rowDesc: { fontSize: 12, color: colors.muted, marginTop: 3, lineHeight: 17 },
  value: { fontSize: 14, fontWeight: '700', color: colors.primary },
  para: { fontSize: 13, color: colors.text, lineHeight: 21 },
  bold: { fontWeight: '700' },
  version: { textAlign: 'center', color: colors.muted, fontSize: 12, marginTop: 24, paddingVertical: 10 },
});
