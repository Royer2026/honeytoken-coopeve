import React, { useState } from 'react';
import {
  StyleSheet, Text, View, TextInput,
  ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView,
} from 'react-native';
import { colors, shadow, touchMin } from '../theme';
import Touch from '../components/Touch';
import Icon from '../components/Icon';
import Logo from '../components/Logo';
import { register } from '../api';
import { notify } from '../notify';
import { QuestionEditor, emptyQA, qaProblem } from '../components/SecurityQuestions';

// Reglas de contrasena (las mismas valida el servidor).
const RULES = [
  { id: 'len', label: 'Mínimo 8 caracteres', test: (p) => p.length >= 8 },
  { id: 'upper', label: 'Una letra mayúscula', test: (p) => /[A-Z]/.test(p) },
  { id: 'special', label: 'Un carácter especial (!@#$%&*)', test: (p) => /[^A-Za-z0-9]/.test(p) },
];

export default function RegisterScreen({ onRegistered, onGoLogin }) {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [qa, setQa] = useState(emptyQA());
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);

  const passed = RULES.map((r) => r.test(password));
  const strong = passed.every(Boolean);
  const matches = confirm.length > 0 && confirm === password;

  const handleRegister = async () => {
    if (!fullName || !email || !username || !password) {
      notify('Datos incompletos', 'Completa todos los campos.');
      return;
    }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) {
      notify('Correo inválido', 'Escribe un correo válido, por ejemplo nombre@gmail.com.');
      return;
    }
    const cleanPhone = phone.replace(/\D/g, '');
    if (!/^6\d{7}$/.test(cleanPhone)) {
      notify('Celular inválido', 'Escribe tu celular de 8 dígitos que empiece con 6, por ejemplo 6234-5678.');
      return;
    }
    const qaErr = qaProblem(qa);
    if (qaErr) {
      notify('Preguntas de seguridad', qaErr);
      return;
    }
    if (!strong) {
      const faltan = RULES.filter((r, i) => !passed[i]).map((r) => '• ' + r.label).join('\n');
      notify('Contraseña insegura', `Tu contraseña debe tener:\n${faltan}`);
      return;
    }
    if (!matches) {
      notify('Las contraseñas no coinciden', 'Escribe la misma contraseña en ambos campos.');
      return;
    }
    setLoading(true);
    try {
      const profile = await register(fullName, email, username, password, cleanPhone, qa);
      onRegistered(profile);
    } catch (e) {
      notify('No se pudo registrar', e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.primary }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.brandBox}>
          <Logo size={60} subtitle="Crear cuenta" />
        </View>

        <View style={[styles.card, shadow]}>
          <Text style={styles.cardTitle} accessibilityRole="header">Registro de cliente</Text>

          <Text style={styles.label}>Nombre completo</Text>
          <TextInput style={styles.input} placeholder="Ej: Maria Rodriguez" value={fullName}
            onChangeText={setFullName} placeholderTextColor={colors.placeholder} />

          <Text style={styles.label}>Correo electrónico</Text>
          <TextInput style={styles.input} placeholder="tucorreo@gmail.com" value={email}
            onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address"
            placeholderTextColor={colors.placeholder} />
          <Text style={styles.hint}>Aquí recibirás tus códigos de seguridad para autorizar transferencias.</Text>

          <Text style={styles.label}>Celular</Text>
          <TextInput style={styles.input} placeholder="6234-5678" value={phone}
            onChangeText={(t) => {
              const d = t.replace(/\D/g, '').slice(0, 8);
              setPhone(d.length > 4 ? `${d.slice(0, 4)}-${d.slice(4)}` : d);
            }}
            keyboardType="phone-pad" inputMode="tel" placeholderTextColor={colors.placeholder}
            accessibilityLabel="Celular" />
          <Text style={styles.hint}>Con este número te pueden enviar dinero por Pago Móvil.</Text>

          <Text style={styles.label}>Usuario</Text>
          <TextInput style={styles.input} placeholder="Ej: maria.r" value={username}
            onChangeText={setUsername} autoCapitalize="none" autoCorrect={false}
            placeholderTextColor={colors.placeholder} />

          <Text style={styles.label}>Contraseña</Text>
          <View style={styles.passRow}>
            <TextInput style={styles.passInput} placeholder="Crea una contraseña" secureTextEntry={!showPass}
              autoComplete="new-password" textContentType="newPassword" accessibilityLabel="Contraseña"
              value={password} onChangeText={setPassword} placeholderTextColor={colors.placeholder} />
            <Touch onPress={() => setShowPass((v) => !v)} style={styles.eyeBtn} hitSlop={0}
              accessibilityLabel={showPass ? 'Ocultar contraseña' : 'Mostrar contraseña'}>
              <Icon name={showPass ? 'eyeOff' : 'eye'} size={18} color={colors.muted} />
            </Touch>
          </View>

          {/* Requisitos en vivo, como en la banca en linea real */}
          <View style={styles.rules} accessibilityLiveRegion="polite">
            {RULES.map((r, i) => (
              <View key={r.id} style={styles.ruleRow}>
                <View style={[styles.ruleDot, passed[i] && styles.ruleDotOk]}>
                  {passed[i] && <Icon name="check" size={10} color="#fff" />}
                </View>
                <Text style={[styles.ruleTxt, passed[i] && styles.ruleTxtOk]}>{r.label}</Text>
              </View>
            ))}
          </View>

          <Text style={styles.label}>Confirmar contraseña</Text>
          <TextInput style={[styles.input, confirm.length > 0 && !matches && styles.inputError]}
            placeholder="Repite la contraseña" secureTextEntry={!showPass}
            autoComplete="new-password" accessibilityLabel="Confirmar contraseña"
            value={confirm} onChangeText={setConfirm} placeholderTextColor={colors.placeholder} />
          {confirm.length > 0 && !matches && (
            <Text style={styles.errorTxt}>Las contraseñas no coinciden.</Text>
          )}

          <Text style={[styles.label, { marginTop: 20, fontWeight: '700', color: colors.text }]}>Preguntas de seguridad</Text>
          <QuestionEditor value={qa} onChange={setQa} />

          <Touch style={[styles.button, loading && { opacity: 0.7 }]}
            pressedStyle={{ backgroundColor: colors.primaryDark }}
            onPress={handleRegister} disabled={loading} hitSlop={0}>
            {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Crear cuenta</Text>}
          </Touch>

          <Touch onPress={onGoLogin} accessibilityRole="link" style={styles.linkBtn}>
            <Text style={styles.link}>Ya tengo cuenta, iniciar sesión</Text>
          </Touch>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1, justifyContent: 'center', padding: 24, paddingTop: 50, paddingBottom: 40 },
  brandBox: { alignItems: 'center', marginBottom: 20 },
  logoCircle: { width: 64, height: 64, borderRadius: 18, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  logoIcon: { fontSize: 34, fontWeight: 'bold', color: colors.primary },
  brand: { fontSize: 26, fontWeight: 'bold', color: '#fff' },
  brandSub: { fontSize: 14, color: colors.onPrimarySoft, marginTop: 2 },
  card: { backgroundColor: colors.card, borderRadius: 20, padding: 22 },
  cardTitle: { fontSize: 18, fontWeight: 'bold', color: colors.text, marginBottom: 8 },
  label: { fontSize: 13, color: colors.muted, marginBottom: 6, marginTop: 12 },
  input: { backgroundColor: '#f8fafc', borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 14, fontSize: 15, color: colors.text },
  passRow: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: '#f8fafc',
    borderWidth: 1, borderColor: colors.border, borderRadius: 12,
  },
  passInput: { flex: 1, padding: 14, fontSize: 15, color: colors.text },
  eyeBtn: { width: touchMin + 4, height: touchMin + 4, alignItems: 'center', justifyContent: 'center' },
  rules: { marginTop: 10, gap: 6 },
  ruleRow: { flexDirection: 'row', alignItems: 'center' },
  ruleDot: {
    width: 16, height: 16, borderRadius: 8, borderWidth: 1.5, borderColor: colors.muted,
    alignItems: 'center', justifyContent: 'center', marginRight: 8,
  },
  ruleDotOk: { backgroundColor: colors.green, borderColor: colors.green },
  ruleTxt: { fontSize: 12, color: colors.muted },
  ruleTxtOk: { color: colors.green, fontWeight: '600' },
  inputError: { borderColor: colors.red },
  errorTxt: { fontSize: 12, color: colors.red, marginTop: 5 },
  hint: { fontSize: 12, color: colors.muted, marginTop: 5 },
  button: { backgroundColor: colors.primary, padding: 16, borderRadius: 12, alignItems: 'center', marginTop: 22 },
  buttonText: { color: '#fff', fontWeight: 'bold', fontSize: 16 },
  linkBtn: { marginTop: 8, minHeight: touchMin, justifyContent: 'center' },
  link: { color: colors.primary, textAlign: 'center', fontSize: 14, fontWeight: '600' },
});
