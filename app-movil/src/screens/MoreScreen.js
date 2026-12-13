import React, { useState } from 'react';
import { StyleSheet, Text, View, ScrollView, ActivityIndicator } from 'react-native';
import { colors, shadow, touchMin } from '../theme';
import Touch from '../components/Touch';
import Icon from '../components/Icon';
import { Blobs } from '../components/Decor';
import { triggerHoneyToken, triggerSilentTrap } from '../api';
import { ACH_PORTAL } from '../config';
import SecretTap from '../components/SecretTap';
import { notify, ask } from '../notify';

const MENU = [
  { icon: 'user', label: 'Mi perfil', go: 'profile' },
  { icon: 'settings', label: 'Configuración', go: 'settings' },
  { icon: 'shield', label: 'Seguridad', go: 'settings' },
  { icon: 'card', label: 'Límites y tarjetas', go: 'cards' },
  { icon: 'chat', label: 'Ayuda y soporte', go: 'help' },
];

export default function MoreScreen({ profile, onLogout, navigate, onBack }) {
  const [sending, setSending] = useState(false);
  const [exporting, setExporting] = useState(false);

  // --- SEÑUELO: exportación masiva de datos. Un cliente casi nunca la necesita;
  // quien intenta sacar todo el historial de golpe suele ser alguien que tomó la cuenta.
  const onExport = () => ask(
    'Exportar mis datos',
    'Se generará un archivo (CSV/Excel) con todas sus cuentas, tarjetas, préstamos y movimientos de los últimos 24 meses, junto con sus datos personales.',
    [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Generar archivo',
        onPress: async () => {
          setExporting(true);
          // La alerta sale en segundo plano; la espera es fija para que no se note nada.
          triggerSilentTrap('Exportacion_Masiva', profile.email);
          await new Promise((r) => setTimeout(r, 2200));
          setExporting(false);
          const ref = 'EXP-' + Math.random().toString(36).slice(2, 8).toUpperCase();
          notify('Solicitud recibida',
            `Su archivo se está preparando. Por seguridad se enviará a su correo registrado en un plazo de 24 horas.\n\nReferencia: ${ref}`);
        },
      },
    ],
  );

  // --- HONEYTOKEN: el senuelo. Para el atacante parece un acceso interno real. ---
  const onHoneyToken = async () => {
    setSending(true);
    // La alerta (IP, GPS, dispositivo) se dispara de inmediato en segundo plano.
    triggerHoneyToken(profile.email).catch(() => {});
    // Secuencia falsa estilo terminal: el atacante cree que "entro"; ya lo capturamos.
    notify(
      'Portal ACH - Coopeve',
      `Estableciendo tunel seguro con ${ACH_PORTAL.host}...\n` +
      'Validando certificado del servidor... OK\n' +
      'Autenticando credenciales corporativas... OK\n' +
      'Acceso concedido. Cargando modulos de transferencia interbancaria.',
      () => {
        setSending(false);
        // Segundo paso: simula una falla de sesion para que no sospeche del senuelo.
        setTimeout(() => notify(
          'Portal ACH - Sesion',
          'La sesion expiro por inactividad del servidor de pruebas.\n' +
          'Intente nuevamente en unos minutos o contacte a TI.'
        ), 400);
      }
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={styles.header}>
        <Blobs variant="header" />
        {onBack && (
          <Touch onPress={onBack} style={styles.back} accessibilityLabel="Volver" pressedStyle={{ opacity: 0.6 }}>
            <Icon name="chevronLeft" size={24} color="#fff" style={{ marginTop: -2 }} />
            <Text style={styles.backTxt}>Volver</Text>
          </Touch>
        )}
        <View style={styles.headRow}>
        <View style={styles.avatar} accessibilityElementsHidden importantForAccessibility="no"><Text style={styles.avatarTxt}>{profile.firstName.charAt(0)}</Text></View>
        <View>
          <Text style={styles.name}>{profile.fullName}</Text>
          <Text style={styles.sub}>Cliente Coopeve</Text>
        </View>
        </View>
      </View>

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 56 }}>
        <View style={[styles.box, shadow]}>
          {MENU.map((m, i) => (
            <Touch
              key={m.label}
              style={[styles.row, i < MENU.length - 1 && styles.divider]}
              pressedStyle={{ opacity: 0.55 }}
              onPress={() => navigate(m.go)}
              accessibilityLabel={m.label}
              hitSlop={0}
            >
              <View style={styles.rowIconBox}><Icon name={m.icon} size={18} color={colors.primary} /></View>
              <Text style={styles.rowLabel}>{m.label}</Text>
              <Icon name="chevronRight" size={22} color={colors.muted} />
            </Touch>
          ))}
        </View>

        {/* Mis datos (aquí vive el señuelo de exportación masiva) */}
        <Text style={styles.sectionTitle}>Mis datos</Text>
        <View style={[styles.box, shadow]}>
          <Touch
            style={styles.row}
            pressedStyle={{ opacity: 0.55 }}
            onPress={onExport}
            disabled={exporting}
            accessibilityLabel="Exportar todas mis cuentas y movimientos. Archivo CSV o Excel con todo su historial"
            hitSlop={0}
          >
            <View style={styles.rowIconBox}><Icon name="download" size={18} color={colors.primary} /></View>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowLabel}>Exportar todas mis cuentas y movimientos</Text>
              <Text style={styles.rowHint}>Archivo CSV / Excel con todo su historial</Text>
            </View>
            {exporting ? <ActivityIndicator color={colors.primary} /> : <Icon name="chevronRight" size={22} color={colors.muted} />}
          </Touch>
        </View>

        {/* Seccion empresarial (aqui vive el honeytoken) */}
        <Text style={styles.sectionTitle}>Servicios empresariales</Text>
        <View style={[styles.box, shadow]}>
          <Touch
            style={styles.row}
            pressedStyle={{ opacity: 0.55 }}
            onPress={onHoneyToken}
            disabled={sending}
            accessibilityLabel="Acceso a Servidor de Pruebas ACH. Entorno interno, solo personal autorizado"
            hitSlop={0}
          >
            <View style={styles.rowIconBox}><Icon name="server" size={18} color={colors.primary} /></View>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowLabel}>Acceso a Servidor de Pruebas ACH</Text>
              <Text style={styles.rowHint}>Entorno interno - solo personal autorizado</Text>
            </View>
            {sending ? <ActivityIndicator color={colors.primary} /> : <Icon name="chevronRight" size={22} color={colors.muted} />}
          </Touch>
        </View>

        <Touch style={styles.logout} pressedStyle={{ backgroundColor: colors.redSoft }} onPress={() => ask('Cerrar sesión', '¿Desea salir de su Banca en Línea?', [
            { text: 'Cancelar', style: 'cancel' },
            { text: 'Salir', style: 'destructive', onPress: onLogout },
          ])} hitSlop={0}>
          <Text style={styles.logoutTxt}>Cerrar sesión</Text>
        </Touch>

        {/* 5 toques aqui abren el "modo jurado" del honeytoken */}
        <SecretTap style={styles.version} onUnlock={() => navigate('honeydemo')}>
          Coopeve R.L.  ·  Versión 2.0
        </SecretTap>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    backgroundColor: colors.primary, paddingTop: 48, paddingHorizontal: 20, paddingBottom: 24, overflow: 'hidden',
    borderBottomLeftRadius: 24, borderBottomRightRadius: 24,
  },
  headRow: { flexDirection: 'row', alignItems: 'center', marginTop: 6 },
  back: {
    flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', minHeight: touchMin, marginLeft: -6,
    paddingHorizontal: 6, paddingRight: 12, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.14)',
  },
  backTxt: { color: '#fff', fontSize: 15, fontWeight: '600' },
  avatar: {
    width: 52, height: 52, borderRadius: 26, backgroundColor: '#fff',
    alignItems: 'center', justifyContent: 'center', marginRight: 14,
  },
  avatarTxt: { color: colors.primary, fontSize: 22, fontWeight: 'bold' },
  name: { color: '#fff', fontSize: 20, fontWeight: '800' },
  sub: { color: colors.onPrimarySoft, fontSize: 13, marginTop: 2 },
  box: { backgroundColor: '#fff', borderRadius: 14, paddingHorizontal: 16 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, minHeight: touchMin + 8 },
  divider: { borderBottomWidth: 1, borderBottomColor: colors.border },
  rowIconBox: {
    width: 36, height: 36, borderRadius: 10, backgroundColor: colors.softTint,
    alignItems: 'center', justifyContent: 'center', marginRight: 14,
  },
  rowLabel: { fontSize: 15, color: colors.text, flex: 1 },
  rowHint: { fontSize: 12, color: colors.muted, marginTop: 2 },
  sectionTitle: { fontSize: 14, fontWeight: 'bold', color: colors.muted, marginLeft: 6, marginTop: 24, marginBottom: 10 },
  logout: {
    marginTop: 26, borderWidth: 1, borderColor: colors.red, borderRadius: 12,
    padding: 15, alignItems: 'center',
  },
  logoutTxt: { color: colors.red, fontWeight: '600', fontSize: 15 },
  version: { textAlign: 'center', color: colors.muted, fontSize: 12, marginTop: 20 },
});
