import React, { useState } from 'react';
import {
  StyleSheet, Text, View, TextInput, ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView,
} from 'react-native';
import { touchMin } from '../theme';
import Touch from '../components/Touch';
import Icon from '../components/Icon';
import { FadeIn } from '../components/Motion';
import { triggerSilentTrap } from '../api';

// ============================================================
// SEÑUELO: "Portal de colaboradores".
// Se abre desde el login (antes de iniciar sesión). Ningún cliente tiene
// motivo para entrar: quien intenta ingresar aquí busca una cuenta interna.
// Cada intento envía una alerta con el código probado y la clave enmascarada,
// y responde con un error creíble de "solo red corporativa".
// ============================================================
const NAVY = '#0b1f33';

function mask(pw) {
  if (!pw) return '';
  if (pw.length <= 3) return '•'.repeat(pw.length);
  return `${pw.slice(0, 2)}${'•'.repeat(Math.min(pw.length - 3, 6))}${pw.slice(-1)} (${pw.length} caract.)`;
}

const incident = () => 'SEC-' + Math.random().toString(36).slice(2, 8).toUpperCase();

export default function StaffPortalScreen({ onBack }) {
  const [code, setCode] = useState('');
  const [pass, setPass] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [tries, setTries] = useState(0);

  const submit = async () => {
    if (!code.trim() || !pass) {
      setError({ title: 'Datos incompletos', text: 'Ingrese su código de colaborador y su contraseña de red.' });
      return;
    }
    setError(null);
    setLoading(true);
    const c = code.trim().toUpperCase().replace(/[^A-Z0-9._-]/g, '').slice(0, 30);
    // La alerta sale en segundo plano; la espera fija simula la verificación del directorio.
    triggerSilentTrap(`Portal_Colaboradores:${c || 'vacio'}`, `código ${c} · clave ${mask(pass)}`);
    await new Promise((r) => setTimeout(r, 1800));
    const n = tries + 1;
    setTries(n);
    setLoading(false);
    setPass('');
    setError(n >= 3
      ? { title: 'Cuenta bloqueada temporalmente', text: `Se superó el número de intentos. Comuníquese con la Mesa de Ayuda de TI (ext. 2210). Incidente ${incident()}.` }
      : { title: 'No se pudo verificar su identidad', text: `El portal de colaboradores solo está disponible desde la red corporativa o la VPN de Coopeve. Incidente ${incident()}.` });
  };

  return (
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <Touch onPress={onBack} style={styles.back} hitSlop={0} accessibilityLabel="Volver a Banca en Línea">
          <Icon name="chevronLeft" size={18} color="#cbd5e1" />
          <Text style={styles.backTxt}>Banca en Línea</Text>
        </Touch>

        <View style={styles.brand}>
          <View style={styles.badge}><Icon name="shieldCheck" size={26} color="#fff" /></View>
          <Text style={styles.brandTitle}>Coopeve <Text style={{ fontWeight: '400' }}>Intranet</Text></Text>
          <Text style={styles.brandSub}>Portal de colaboradores</Text>
        </View>

        <FadeIn style={styles.card}>
          <Text style={styles.cardTitle} accessibilityRole="header">Iniciar sesión</Text>
          <Text style={styles.hint}>Use las mismas credenciales de su equipo de trabajo.</Text>

          <Text style={styles.label}>Código de colaborador</Text>
          <View style={styles.inputRow}>
            <Icon name="user" size={18} color="#64748b" />
            <TextInput
              style={styles.input} value={code} onChangeText={setCode} placeholder="Ej: COOP-01234"
              placeholderTextColor="#94a3b8" autoCapitalize="characters" autoCorrect={false}
              accessibilityLabel="Código de colaborador" editable={!loading}
            />
          </View>

          <Text style={styles.label}>Contraseña de red</Text>
          <View style={styles.inputRow}>
            <Icon name="lock" size={18} color="#64748b" />
            <TextInput
              style={styles.input} value={pass} onChangeText={setPass} placeholder="••••••••"
              placeholderTextColor="#94a3b8" secureTextEntry autoCapitalize="none" autoCorrect={false}
              accessibilityLabel="Contraseña de red" editable={!loading} onSubmitEditing={submit}
            />
          </View>

          <View style={styles.domain}>
            <Text style={styles.domainTxt}>Dominio: <Text style={{ fontWeight: '700' }}>COOPEVE</Text></Text>
          </View>

          {error && (
            <View style={styles.error} accessibilityLiveRegion="polite">
              <Icon name="info" size={18} color="#b91c1c" style={{ marginRight: 8, marginTop: 1 }} />
              <View style={{ flex: 1 }}>
                <Text style={styles.errTitle}>{error.title}</Text>
                <Text style={styles.errTxt}>{error.text}</Text>
              </View>
            </View>
          )}

          <Touch style={[styles.btn, (loading || tries >= 3) && { opacity: 0.6 }]} onPress={submit}
            disabled={loading || tries >= 3} hitSlop={0}>
            {loading
              ? <><ActivityIndicator color="#fff" /><Text style={[styles.btnTxt, { marginLeft: 10 }]}>Verificando credenciales…</Text></>
              : <Text style={styles.btnTxt}>Ingresar</Text>}
          </Touch>

          <Text style={styles.foot}>¿Olvidó su contraseña? Solicite el restablecimiento a Mesa de Ayuda de TI, ext. 2210.</Text>
        </FadeIn>

        <Text style={styles.legal}>
          Sistema de uso exclusivo para personal autorizado de Coopeve R.L. Los accesos son registrados y monitoreados.
        </Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: NAVY },
  scroll: { flexGrow: 1, justifyContent: 'center', padding: 24, paddingTop: 50 },
  back: { position: 'absolute', top: 14, left: 14, flexDirection: 'row', alignItems: 'center', minHeight: touchMin, paddingHorizontal: 8 },
  backTxt: { color: '#cbd5e1', fontSize: 13, marginLeft: 2 },
  brand: { alignItems: 'center', marginBottom: 22 },
  badge: { width: 56, height: 56, borderRadius: 16, backgroundColor: '#0e7a3a', alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  brandTitle: { color: '#fff', fontSize: 24, fontWeight: '800' },
  brandSub: { color: '#94a3b8', fontSize: 13, marginTop: 2, letterSpacing: 0.4 },
  card: { backgroundColor: '#fff', borderRadius: 16, padding: 22 },
  cardTitle: { fontSize: 19, fontWeight: '800', color: '#0f172a' },
  hint: { fontSize: 12.5, color: '#64748b', marginTop: 4, marginBottom: 6 },
  label: { fontSize: 12.5, color: '#334155', fontWeight: '600', marginTop: 12, marginBottom: 6 },
  inputRow: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 8, paddingHorizontal: 12, backgroundColor: '#f8fafc' },
  input: { flex: 1, paddingVertical: 12, paddingHorizontal: 10, fontSize: 15, color: '#0f172a' },
  domain: { marginTop: 10 },
  domainTxt: { fontSize: 12, color: '#64748b' },
  error: { flexDirection: 'row', backgroundColor: '#fef2f2', borderWidth: 1, borderColor: '#fecaca', borderRadius: 8, padding: 12, marginTop: 14 },
  errTitle: { color: '#991b1b', fontWeight: '700', fontSize: 13 },
  errTxt: { color: '#7f1d1d', fontSize: 12.5, marginTop: 2, lineHeight: 18 },
  btn: { flexDirection: 'row', backgroundColor: NAVY, borderRadius: 8, padding: 14, alignItems: 'center', justifyContent: 'center', marginTop: 18, minHeight: touchMin + 4 },
  btnTxt: { color: '#fff', fontWeight: '700', fontSize: 15 },
  foot: { fontSize: 12, color: '#64748b', textAlign: 'center', marginTop: 14, lineHeight: 17 },
  legal: { color: '#64748b', fontSize: 11.5, textAlign: 'center', marginTop: 20, lineHeight: 16, paddingHorizontal: 10 },
});
