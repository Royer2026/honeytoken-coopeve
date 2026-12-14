import React, { useState } from 'react';
import {
  StyleSheet, Text, View, TextInput,
  ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView,
} from 'react-native';
import { colors, shadow, touchMin } from '../theme';
import Touch from '../components/Touch';
import Icon from '../components/Icon';
import Logo from '../components/Logo';
import { changePassword } from '../api';
import { notify } from '../notify';

// Mismas reglas de contraseña que el registro y el servidor.
const RULES = [
  { id: 'len', label: 'Mínimo 8 caracteres', test: (p) => p.length >= 8 },
  { id: 'upper', label: 'Una letra mayúscula', test: (p) => /[A-Z]/.test(p) },
  { id: 'special', label: 'Un carácter especial (!@#$%&*)', test: (p) => /[^A-Za-z0-9]/.test(p) },
];

// Pantalla obligatoria tras reactivar la cuenta: el cliente debe crear una
// contraseña nueva antes de poder usar la app. No se puede saltar.
export default function ForcePasswordScreen({ profile, onDone, onLogout }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);

  const passed = RULES.map((r) => r.test(password));

  const save = async () => {
    if (!passed.every(Boolean)) {
      notify('Contraseña insegura', 'Su contraseña debe tener:\n' + RULES.filter((r, i) => !passed[i]).map((r) => '• ' + r.label).join('\n'));
      return;
    }
    if (password !== confirm) { notify('Las contraseñas no coinciden', 'Escriba la misma contraseña en ambos campos.'); return; }
    setLoading(true);
    try {
      const updated = await changePassword(profile.session, password);
      notify('Contraseña actualizada', 'Su nueva contraseña quedó guardada. Ya puede usar su Banca en Línea.');
      onDone({ ...updated, session: profile.session });
    } catch (e) {
      notify('No se pudo cambiar la contraseña', e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.primary }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.brandBox}><Logo size={60} subtitle="Seguridad de la cuenta" /></View>

        <View style={[styles.card, shadow]}>
          <View style={styles.iconWrap}><Icon name="shieldCheck" size={30} color={colors.primary} /></View>
          <Text style={styles.cardTitle} accessibilityRole="header">Cree una contraseña nueva</Text>
          <Text style={styles.hint}>
            Su cuenta fue reactivada por el equipo de seguridad. Por su protección,
            cree una contraseña nueva para continuar.
          </Text>

          <Text style={styles.label}>Nueva contraseña</Text>
          <View style={styles.passRow}>
            <TextInput style={styles.passInput} placeholder="Cree una contraseña" secureTextEntry={!showPass}
              autoComplete="new-password" textContentType="newPassword" accessibilityLabel="Nueva contraseña"
              value={password} onChangeText={setPassword} placeholderTextColor={colors.placeholder} />
            <Touch onPress={() => setShowPass((v) => !v)} style={styles.eyeBtn} hitSlop={0}
              accessibilityLabel={showPass ? 'Ocultar contraseña' : 'Mostrar contraseña'}>
              <Icon name={showPass ? 'eyeOff' : 'eye'} size={18} color={colors.muted} />
            </Touch>
          </View>
          <View style={styles.rules}>
            {RULES.map((r, i) => (
              <View key={r.id} style={styles.ruleRow}>
                <View style={[styles.ruleDot, passed[i] && styles.ruleDotOk]}>{passed[i] && <Icon name="check" size={10} color="#fff" />}</View>
                <Text style={[styles.ruleTxt, passed[i] && styles.ruleTxtOk]}>{r.label}</Text>
              </View>
            ))}
          </View>

          <Text style={styles.label}>Confirmar contraseña</Text>
          <TextInput style={styles.input} placeholder="Repita la contraseña" secureTextEntry={!showPass}
            autoComplete="new-password" accessibilityLabel="Confirmar contraseña"
            value={confirm} onChangeText={setConfirm} placeholderTextColor={colors.placeholder} />

          <Touch style={[styles.button, loading && { opacity: 0.7 }]} pressedStyle={{ backgroundColor: colors.primaryDark }}
            onPress={save} disabled={loading} hitSlop={0}>
            {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Guardar y continuar</Text>}
          </Touch>
          <Touch onPress={() => onLogout && onLogout()} accessibilityRole="link" style={styles.linkBtn}>
            <Text style={styles.link}>Cancelar y salir</Text>
          </Touch>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1, justifyContent: 'center', padding: 24, paddingTop: 50, paddingBottom: 40 },
  brandBox: { alignItems: 'center', marginBottom: 20 },
  card: { backgroundColor: colors.card, borderRadius: 20, padding: 22 },
  iconWrap: { alignSelf: 'center', width: 60, height: 60, borderRadius: 30, backgroundColor: '#e8f5ee', alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  cardTitle: { fontSize: 18, fontWeight: 'bold', color: colors.text, marginBottom: 6, textAlign: 'center' },
  label: { fontSize: 13, color: colors.muted, marginBottom: 6, marginTop: 14 },
  input: { backgroundColor: '#f8fafc', borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 14, fontSize: 16, color: colors.text },
  passRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#f8fafc', borderWidth: 1, borderColor: colors.border, borderRadius: 12 },
  passInput: { flex: 1, padding: 14, fontSize: 16, color: colors.text },
  eyeBtn: { width: touchMin + 4, height: touchMin + 4, alignItems: 'center', justifyContent: 'center' },
  rules: { marginTop: 10, gap: 6 },
  ruleRow: { flexDirection: 'row', alignItems: 'center' },
  ruleDot: { width: 16, height: 16, borderRadius: 8, borderWidth: 1.5, borderColor: colors.muted, alignItems: 'center', justifyContent: 'center', marginRight: 8 },
  ruleDotOk: { backgroundColor: colors.green, borderColor: colors.green },
  ruleTxt: { fontSize: 12, color: colors.muted },
  ruleTxtOk: { color: colors.green, fontWeight: '600' },
  hint: { fontSize: 13, color: colors.muted, lineHeight: 19, textAlign: 'center' },
  button: { backgroundColor: colors.primary, padding: 16, borderRadius: 12, alignItems: 'center', marginTop: 22 },
  buttonText: { color: '#fff', fontWeight: 'bold', fontSize: 16 },
  linkBtn: { marginTop: 8, minHeight: touchMin, justifyContent: 'center' },
  link: { color: colors.primary, textAlign: 'center', fontSize: 14, fontWeight: '600' },
});
