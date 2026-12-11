import React, { useEffect, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme';
import Touch from '../components/Touch';
import Icon from '../components/Icon';
import { Blobs } from '../components/Decor';
import { FadeIn } from '../components/Motion';
import { triggerWebTrap } from '../api';

// Pantalla que ve quien entra a una ruta trampa de la pagina (ej. /admin).
// Parece un bloqueo normal de "solo red interna"; por detras ya se envio la alerta.
const REF = 'SEC-' + Math.random().toString(36).slice(2, 8).toUpperCase();

export default function RestrictedScreen({ path }) {
  const sent = useRef(false);

  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    triggerWebTrap(path);
  }, [path]);

  const goHome = () => {
    if (typeof window !== 'undefined') window.location.href = '/';
  };

  return (
    <View style={styles.root}>
      <Blobs variant="login" />
      <FadeIn style={styles.card}>
        <View style={styles.lockCircle}>
          <Icon name="lock" size={30} color="#fff" />
        </View>
        <Text style={styles.code}>Error 403</Text>
        <Text style={styles.title} accessibilityRole="header">Acceso restringido</Text>
        <Text style={styles.text}>
          Esta sección es de uso interno de Coopeve y solo está disponible desde la VPN corporativa.
        </Text>
        <View style={styles.refBox}>
          <Text style={styles.refLabel}>Referencia de la solicitud</Text>
          <Text style={styles.refValue}>{REF}</Text>
        </View>
        <Touch style={styles.button} pressedStyle={{ backgroundColor: colors.primaryDark }} onPress={goHome} hitSlop={0}>
          <Text style={styles.buttonText}>Ir a Banca en Línea</Text>
        </Touch>
      </FadeIn>
      <Text style={styles.footer}>Coopeve R.L.  ·  Seguridad de la información</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1, backgroundColor: '#0f172a', alignItems: 'center', justifyContent: 'center', padding: 24,
    overflow: 'hidden',
  },
  card: {
    backgroundColor: '#fff', borderRadius: 24, padding: 28, width: '100%', maxWidth: 420, alignItems: 'center',
  },
  lockCircle: {
    width: 68, height: 68, borderRadius: 34, backgroundColor: '#b91c1c',
    alignItems: 'center', justifyContent: 'center', marginBottom: 14,
  },
  code: { fontSize: 13, fontWeight: '700', color: '#b91c1c', letterSpacing: 1 },
  title: { fontSize: 24, fontWeight: '800', color: colors.text, marginTop: 4 },
  text: { fontSize: 14, color: colors.muted, textAlign: 'center', marginTop: 10, lineHeight: 20 },
  refBox: {
    backgroundColor: '#f1f5f9', borderRadius: 12, paddingVertical: 10, paddingHorizontal: 16,
    marginTop: 18, alignItems: 'center', alignSelf: 'stretch',
  },
  refLabel: { fontSize: 12, color: colors.muted },
  refValue: { fontSize: 16, fontWeight: '800', color: colors.text, letterSpacing: 2, marginTop: 2 },
  button: {
    backgroundColor: colors.primary, paddingVertical: 15, borderRadius: 12, alignItems: 'center',
    marginTop: 22, alignSelf: 'stretch',
  },
  buttonText: { color: '#fff', fontWeight: 'bold', fontSize: 15 },
  footer: { color: '#94a3b8', fontSize: 12, marginTop: 20 },
});
