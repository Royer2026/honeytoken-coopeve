import React, { useState } from 'react';
import { StyleSheet, Text, View, TouchableOpacity, ScrollView, Alert, ActivityIndicator } from 'react-native';
import { colors, shadow } from '../theme';
import { triggerHoneyToken } from '../api';
import { notify } from '../notify';

const MENU = [
  { icon: '👤', label: 'Mi perfil' },
  { icon: '⚙️', label: 'Configuracion' },
  { icon: '🔒', label: 'Seguridad' },
  { icon: '💳', label: 'Limites y tarjetas' },
  { icon: '❓', label: 'Ayuda y soporte' },
];

export default function MoreScreen({ profile, onLogout }) {
  const [sending, setSending] = useState(false);

  // --- HONEYTOKEN: el senuelo. Para el atacante parece un acceso interno real. ---
  const onHoneyToken = async () => {
    setSending(true);
    // La alerta (IP, GPS, dispositivo) se dispara de inmediato en segundo plano.
    triggerHoneyToken(profile.email).catch(() => {});
    // Secuencia falsa estilo terminal: el atacante cree que "entro"; ya lo capturamos.
    notify(
      'Portal ACH - Coopeve',
      'Estableciendo tunel seguro con ach-interno.coopeve.local:8443...\n' +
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
        <View style={styles.avatar}><Text style={styles.avatarTxt}>{profile.firstName.charAt(0)}</Text></View>
        <View>
          <Text style={styles.name}>{profile.fullName}</Text>
          <Text style={styles.sub}>Cliente Coopeve</Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <View style={[styles.box, shadow]}>
          {MENU.map((m, i) => (
            <TouchableOpacity
              key={m.label}
              style={[styles.row, i < MENU.length - 1 && styles.divider]}
              onPress={() => notify('Coopeve', `${m.label}: funcion no disponible en esta version.`)}
            >
              <Text style={styles.rowIcon}>{m.icon}</Text>
              <Text style={styles.rowLabel}>{m.label}</Text>
              <Text style={styles.chevron}>{'›'}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Seccion empresarial (aqui vive el honeytoken) */}
        <Text style={styles.sectionTitle}>Servicios empresariales</Text>
        <View style={[styles.box, shadow]}>
          <TouchableOpacity style={styles.row} onPress={onHoneyToken} disabled={sending}>
            <Text style={styles.rowIcon}>{'⚙️'}</Text>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowLabel}>Acceso a Servidor de Pruebas ACH</Text>
              <Text style={styles.rowHint}>Entorno interno - solo personal autorizado</Text>
            </View>
            {sending ? <ActivityIndicator color={colors.primary} /> : <Text style={styles.chevron}>{'›'}</Text>}
          </TouchableOpacity>
        </View>

        <TouchableOpacity style={styles.logout} onPress={onLogout}>
          <Text style={styles.logoutTxt}>Cerrar sesion</Text>
        </TouchableOpacity>

        <Text style={styles.version}>Coopeve R.L.  -  Version 2.0</Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    backgroundColor: colors.primary, paddingTop: 54, paddingHorizontal: 20, paddingBottom: 24,
    flexDirection: 'row', alignItems: 'center',
  },
  avatar: {
    width: 52, height: 52, borderRadius: 26, backgroundColor: '#fff',
    alignItems: 'center', justifyContent: 'center', marginRight: 14,
  },
  avatarTxt: { color: colors.primary, fontSize: 22, fontWeight: 'bold' },
  name: { color: '#fff', fontSize: 18, fontWeight: 'bold' },
  sub: { color: colors.onPrimarySoft, fontSize: 13, marginTop: 2 },
  box: { backgroundColor: '#fff', borderRadius: 14, paddingHorizontal: 16 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 16 },
  divider: { borderBottomWidth: 1, borderBottomColor: colors.border },
  rowIcon: { fontSize: 18, marginRight: 14 },
  rowLabel: { fontSize: 15, color: colors.text, flex: 1 },
  rowHint: { fontSize: 11, color: colors.muted, marginTop: 2 },
  chevron: { fontSize: 22, color: colors.muted },
  sectionTitle: { fontSize: 14, fontWeight: 'bold', color: colors.muted, marginLeft: 6, marginTop: 24, marginBottom: 10 },
  logout: {
    marginTop: 26, borderWidth: 1, borderColor: colors.red, borderRadius: 12,
    padding: 15, alignItems: 'center',
  },
  logoutTxt: { color: colors.red, fontWeight: '600', fontSize: 15 },
  version: { textAlign: 'center', color: colors.muted, fontSize: 11, marginTop: 20 },
});
