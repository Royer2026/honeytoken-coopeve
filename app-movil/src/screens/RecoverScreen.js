import React, { useState } from 'react';
import {
  StyleSheet, Text, View, TextInput,
  ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView,
} from 'react-native';
import { colors, shadow, touchMin } from '../theme';
import Touch from '../components/Touch';
import Icon from '../components/Icon';
import Logo from '../components/Logo';
import { recoverReset, recoverStart, recoverVerify } from '../api';
import { notify } from '../notify';

// Mismas reglas de contraseña que el registro y el servidor.
const RULES = [
  { id: 'len', label: 'Mínimo 8 caracteres', test: (p) => p.length >= 8 },
  { id: 'upper', label: 'Una letra mayúscula', test: (p) => /[A-Z]/.test(p) },
  { id: 'special', label: 'Un carácter especial (!@#$%&*)', test: (p) => /[^A-Za-z0-9]/.test(p) },
];

const STEPS = ['Usuario', 'Preguntas', 'Código'];

// Recuperar contraseña sin ir a la sucursal:
// 1) usuario, 2) preguntas de seguridad del registro, 3) código al correo + clave nueva.
export default function RecoverScreen({ onGoLogin }) {
  const [step, setStep] = useState(0); // 0 usuario | 1 preguntas | 2 código | 3 listo
  const [username, setUsername] = useState('');
  const [questions, setQuestions] = useState([]);
  const [answers, setAnswers] = useState([]);
  const [sentTo, setSentTo] = useState(null); // { masked, demo_code }
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);

  const passed = RULES.map((r) => r.test(password));
  const user = username.trim().toLowerCase();

  const run = async (fn) => {
    setLoading(true);
    try { await fn(); } catch (e) { notify('Recuperar contraseña', e.message); } finally { setLoading(false); }
  };

  const start = () => {
    if (!user) { notify('Usuario requerido', 'Escriba el usuario con el que inicia sesión.'); return; }
    run(async () => {
      const r = await recoverStart(user);
      setQuestions(r.questions);
      setAnswers(r.questions.map(() => ''));
      setStep(1);
    });
  };

  const verify = () => {
    if (answers.some((a) => a.trim().length < 2)) { notify('Respuestas incompletas', 'Responda todas las preguntas.'); return; }
    run(async () => {
      const r = await recoverVerify(user, answers.map((a) => a.trim()));
      setSentTo(r);
      setStep(2);
    });
  };

  const resend = () => run(async () => {
    const r = await recoverVerify(user, answers.map((a) => a.trim()));
    setSentTo(r);
    setCode('');
    notify('Código reenviado', r.sent ? `Enviamos un código nuevo a ${r.masked}.` : 'Se generó un código nuevo.');
  });

  const reset = () => {
    if (!/^\d{6}$/.test(code)) { notify('Código incompleto', 'Escriba el código de 6 dígitos.'); return; }
    if (!passed.every(Boolean)) {
      notify('Contraseña insegura', 'Su contraseña debe tener:\n' + RULES.filter((r, i) => !passed[i]).map((r) => '• ' + r.label).join('\n'));
      return;
    }
    if (password !== confirm) { notify('Las contraseñas no coinciden', 'Escriba la misma contraseña en ambos campos.'); return; }
    run(async () => {
      await recoverReset(user, code, password);
      setStep(3);
    });
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.primary }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.brandBox}><Logo size={60} subtitle="Recuperar contraseña" /></View>

        <View style={[styles.card, shadow]}>
          {step < 3 && (
            <View style={styles.steps} accessibilityLabel={`Paso ${step + 1} de 3: ${STEPS[step]}`}>
              {STEPS.map((s, i) => (
                <View key={s} style={styles.stepItem}>
                  <View style={[styles.stepDot, i <= step && styles.stepDotOn]}>
                    {i < step ? <Icon name="check" size={11} color="#fff" /> : <Text style={[styles.stepNum, i <= step && { color: '#fff' }]}>{i + 1}</Text>}
                  </View>
                  <Text style={[styles.stepTxt, i === step && styles.stepTxtOn]}>{s}</Text>
                </View>
              ))}
            </View>
          )}

          {step === 0 && (
            <>
              <Text style={styles.cardTitle} accessibilityRole="header">¿Olvidó su contraseña?</Text>
              <Text style={styles.hint}>Confirmaremos su identidad con las preguntas de seguridad que eligió al registrarse y le enviaremos un código a su correo.</Text>
              <Text style={styles.label}>Usuario</Text>
              <TextInput style={styles.input} placeholder="Ej: maria.r" value={username} onChangeText={setUsername}
                autoCapitalize="none" autoCorrect={false} placeholderTextColor={colors.placeholder}
                accessibilityLabel="Usuario" onSubmitEditing={start} returnKeyType="next" />
            </>
          )}

          {step === 1 && (
            <>
              <Text style={styles.cardTitle} accessibilityRole="header">Preguntas de seguridad</Text>
              <Text style={styles.hint}>Escriba las respuestas tal como las registró. No importan mayúsculas ni tildes.</Text>
              {questions.map((q, i) => (
                <View key={q}>
                  <Text style={styles.label}>{q}</Text>
                  <TextInput style={styles.input} value={answers[i]} placeholder="Su respuesta" placeholderTextColor={colors.placeholder}
                    onChangeText={(t) => setAnswers((a) => a.map((x, j) => (j === i ? t : x)))}
                    autoCorrect={false} accessibilityLabel={q} />
                </View>
              ))}
            </>
          )}

          {step === 2 && (
            <>
              <Text style={styles.cardTitle} accessibilityRole="header">Código y nueva contraseña</Text>
              <Text style={styles.hint}>
                {sentTo && sentTo.sent
                  ? `Enviamos un código de 6 dígitos a ${sentTo.masked}. Vence en 5 minutos.`
                  : `No pudimos enviar el correo. Código de demostración: ${sentTo ? sentTo.demo_code : ''}`}
              </Text>
              <Text style={styles.label}>Código</Text>
              <TextInput style={[styles.input, styles.code]} value={code} placeholder="••••••" placeholderTextColor={colors.placeholder}
                onChangeText={(t) => setCode(t.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" inputMode="numeric"
                autoComplete="one-time-code" textContentType="oneTimeCode" accessibilityLabel="Código de 6 dígitos" />
              <Touch onPress={resend} style={styles.linkBtn} accessibilityRole="button" disabled={loading}>
                <Text style={styles.link}>Reenviar código</Text>
              </Touch>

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
            </>
          )}

          {step === 3 ? (
            <View style={{ alignItems: 'center' }}>
              <View style={styles.okCircle}><Icon name="check" size={34} color="#fff" /></View>
              <Text style={styles.cardTitle} accessibilityRole="header">Contraseña actualizada</Text>
              <Text style={[styles.hint, { textAlign: 'center' }]}>Por seguridad cerramos las sesiones abiertas. Inicie sesión con su nueva contraseña.</Text>
              <Touch style={[styles.button, { alignSelf: 'stretch' }]} onPress={onGoLogin} hitSlop={0}>
                <Text style={styles.buttonText}>Iniciar sesión</Text>
              </Touch>
            </View>
          ) : (
            <>
              <Touch style={[styles.button, loading && { opacity: 0.7 }]} pressedStyle={{ backgroundColor: colors.primaryDark }}
                onPress={[start, verify, reset][step]} disabled={loading} hitSlop={0}>
                {loading ? <ActivityIndicator color="#fff" />
                  : <Text style={styles.buttonText}>{['Continuar', 'Verificar respuestas', 'Cambiar contraseña'][step]}</Text>}
              </Touch>
              <Touch onPress={onGoLogin} accessibilityRole="link" style={styles.linkBtn}>
                <Text style={styles.link}>Volver a iniciar sesión</Text>
              </Touch>
              <Text style={styles.foot}>¿No recuerda sus respuestas? Acérquese a cualquier sucursal con su cédula.</Text>
            </>
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1, justifyContent: 'center', padding: 24, paddingTop: 50, paddingBottom: 40 },
  brandBox: { alignItems: 'center', marginBottom: 20 },
  card: { backgroundColor: colors.card, borderRadius: 20, padding: 22 },
  steps: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 18 },
  stepItem: { alignItems: 'center', flex: 1 },
  stepDot: { width: 26, height: 26, borderRadius: 13, borderWidth: 1.5, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  stepDotOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  stepNum: { fontSize: 12, fontWeight: '700', color: colors.muted },
  stepTxt: { fontSize: 11, color: colors.muted, marginTop: 4 },
  stepTxtOn: { color: colors.primary, fontWeight: '700' },
  cardTitle: { fontSize: 18, fontWeight: 'bold', color: colors.text, marginBottom: 6 },
  label: { fontSize: 13, color: colors.muted, marginBottom: 6, marginTop: 14 },
  input: { backgroundColor: '#f8fafc', borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 14, fontSize: 16, color: colors.text },
  code: { fontSize: 22, letterSpacing: 8, textAlign: 'center', fontWeight: '700' },
  passRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#f8fafc', borderWidth: 1, borderColor: colors.border, borderRadius: 12 },
  passInput: { flex: 1, padding: 14, fontSize: 16, color: colors.text },
  eyeBtn: { width: touchMin + 4, height: touchMin + 4, alignItems: 'center', justifyContent: 'center' },
  rules: { marginTop: 10, gap: 6 },
  ruleRow: { flexDirection: 'row', alignItems: 'center' },
  ruleDot: { width: 16, height: 16, borderRadius: 8, borderWidth: 1.5, borderColor: colors.muted, alignItems: 'center', justifyContent: 'center', marginRight: 8 },
  ruleDotOk: { backgroundColor: colors.green, borderColor: colors.green },
  ruleTxt: { fontSize: 12, color: colors.muted },
  ruleTxtOk: { color: colors.green, fontWeight: '600' },
  hint: { fontSize: 13, color: colors.muted, lineHeight: 19 },
  okCircle: { width: 64, height: 64, borderRadius: 32, backgroundColor: colors.green, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  button: { backgroundColor: colors.primary, padding: 16, borderRadius: 12, alignItems: 'center', marginTop: 22 },
  buttonText: { color: '#fff', fontWeight: 'bold', fontSize: 16 },
  linkBtn: { marginTop: 8, minHeight: touchMin, justifyContent: 'center' },
  link: { color: colors.primary, textAlign: 'center', fontSize: 14, fontWeight: '600' },
  foot: { fontSize: 12, color: colors.muted, textAlign: 'center', marginTop: 6 },
});
