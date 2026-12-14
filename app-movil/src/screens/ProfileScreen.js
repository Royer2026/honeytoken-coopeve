import React, { useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors, shadow, touchMin } from '../theme';
import Icon from '../components/Icon';
import Touch from '../components/Touch';
import ScreenHeader from '../components/ScreenHeader';
import { FadeIn, PopIn } from '../components/Motion';
import { QuestionEditor, emptyQA, qaProblem } from '../components/SecurityQuestions';
import { clientPhone, maskPhone, prettyPhone } from '../cobro';
import { updateProfile } from '../api';
import { notify, toast } from '../notify';

const DEFAULT_ADDRESS = 'Ciudad de Panamá, Panamá';

function mask(email) {
  if (!email || !email.includes('@')) return 'Sin correo registrado';
  const [u, d] = email.split('@');
  return `${u.slice(0, 1)}***${u.length > 2 ? u.slice(-1) : ''}@${d}`;
}

// Mi perfil: datos del cliente (los sensibles, ocultos). Para modificarlos se
// confirma la identidad con la contraseña o con las preguntas de seguridad.
export default function ProfileScreen({ profile, goBack, navigate, onProfile }) {
  const [mode, setMode] = useState('view'); // view | edit | questions | verify
  const [form, setForm] = useState(null);
  const [qa, setQa] = useState(emptyQA());
  const [pending, setPending] = useState(null); // { body, passwordOnly, back }
  const [method, setMethod] = useState('password');
  const [password, setPassword] = useState('');
  const [answers, setAnswers] = useState([]);
  const [busy, setBusy] = useState(false);

  const questions = profile.securityQuestions || [];
  const phone = clientPhone(profile);

  const needsAccount = () => {
    if (profile.session) return false;
    notify('Cuenta de demostración', 'Esta cuenta es de demostración y sus datos no se pueden modificar. Cree su propia cuenta para probarlo.');
    return true;
  };

  const startEdit = () => {
    if (needsAccount()) return;
    setForm({ full_name: profile.fullName, email: profile.email || '', phone: prettyPhone(phone), address: profile.address || '' });
    setMode('edit');
  };

  const startQuestions = () => {
    if (needsAccount()) return;
    setQa(emptyQA());
    setMode('questions');
  };

  const askVerify = (body, passwordOnly) => {
    setPending({ body, passwordOnly, back: mode });
    setMethod(passwordOnly || !questions.length ? 'password' : 'questions');
    setPassword('');
    setAnswers(questions.map(() => ''));
    setMode('verify');
  };

  const saveEdit = () => {
    const body = {};
    if (form.full_name.trim() !== profile.fullName) body.full_name = form.full_name.trim();
    if (form.email.trim() !== (profile.email || '')) body.email = form.email.trim();
    const p = form.phone.replace(/\D/g, '');
    if (p !== phone) body.phone = p;
    if (form.address.trim() !== (profile.address || '')) body.address = form.address.trim();
    if (!Object.keys(body).length) { notify('Sin cambios', 'No modificó ningún dato.'); return; }
    if (body.full_name !== undefined && body.full_name.length < 3) { notify('Nombre', 'Escriba su nombre completo.'); return; }
    if (body.email !== undefined && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(body.email)) { notify('Correo inválido', 'Escriba un correo válido.'); return; }
    if (body.phone !== undefined && !/^6\d{7}$/.test(body.phone)) { notify('Celular inválido', 'Escriba 8 dígitos que empiecen con 6.'); return; }
    askVerify(body, false);
  };

  const saveQuestions = () => {
    const err = qaProblem(qa);
    if (err) { notify('Preguntas de seguridad', err); return; }
    askVerify({ security: qa }, true);
  };

  const confirm = async () => {
    if (method === 'password' && !password) { notify('Contraseña', 'Escriba su contraseña.'); return; }
    if (method === 'questions' && answers.some((a) => !a.trim())) { notify('Preguntas de seguridad', 'Responda todas las preguntas.'); return; }
    const proof = method === 'password' ? { password } : { answers };
    setBusy(true);
    try {
      const saved = await updateProfile(profile.session, { ...pending.body, ...proof });
      if (saved && onProfile) onProfile(saved);
      toast(pending.body.security ? 'Preguntas de seguridad guardadas.' : 'Sus datos fueron actualizados.');
      setMode('view');
      setPending(null);
    } catch (e) {
      notify('No se pudo guardar', e.message);
    } finally {
      setBusy(false);
      setPassword('');
    }
  };

  const header = (title, onBack) => <ScreenHeader title={title} onBack={onBack} onHome={() => navigate('home')} />;

  // ---------- Verificación de identidad ----------
  if (mode === 'verify' && pending) {
    const canQuestions = !pending.passwordOnly && questions.length > 0;
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        {header('Confirme que es usted', () => setMode(pending.back))}
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
          <FadeIn style={[styles.box, shadow, { padding: 18 }]}>
            <View style={styles.lockBadge}><Icon name="shieldCheck" size={26} color={colors.primary} /></View>
            <Text style={styles.vTitle}>Verificación de seguridad</Text>
            <Text style={styles.vSub}>Para proteger su cuenta, confirme su identidad antes de guardar los cambios.</Text>
            {canQuestions && (
              <View style={styles.segment}>
                {[['questions', 'Preguntas de seguridad'], ['password', 'Contraseña']].map(([id, label]) => (
                  <Touch key={id} onPress={() => setMethod(id)} hitSlop={0}
                    style={[styles.segBtn, method === id && styles.segOn]} accessibilityState={{ selected: method === id }}>
                    <Text style={[styles.segTxt, method === id && styles.segTxtOn]}>{label}</Text>
                  </Touch>
                ))}
              </View>
            )}
            {method === 'password' ? (
              <>
                <Text style={styles.label}>Contraseña de su cuenta</Text>
                <TextInput style={styles.input} value={password} onChangeText={setPassword} secureTextEntry
                  autoComplete="current-password" placeholder="Su contraseña" placeholderTextColor={colors.placeholder}
                  accessibilityLabel="Contraseña de su cuenta" onSubmitEditing={confirm} />
              </>
            ) : (
              questions.map((q, i) => (
                <View key={q}>
                  <Text style={styles.label}>{q}</Text>
                  <TextInput style={styles.input} value={answers[i] || ''} placeholder="Su respuesta"
                    placeholderTextColor={colors.placeholder} autoCapitalize="words" accessibilityLabel={q}
                    onChangeText={(t) => setAnswers((a) => a.map((x, j) => (j === i ? t : x)))} />
                </View>
              ))
            )}
            {pending.passwordOnly && <Text style={styles.vNote}>Para cambiar las preguntas de seguridad se pide la contraseña.</Text>}
          </FadeIn>
          <Touch style={styles.btn} onPress={confirm} disabled={busy} hitSlop={0}>
            {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnTxt}>Confirmar y guardar</Text>}
          </Touch>
          <Text style={styles.note}>Tras 5 intentos fallidos la verificación se bloquea por 15 minutos.</Text>
        </ScrollView>
      </View>
    );
  }

  // ---------- Modificar datos ----------
  if (mode === 'edit' && form) {
    const field = (key, label, props = {}) => (
      <View key={key}>
        <Text style={styles.label}>{label}</Text>
        <TextInput style={styles.input} value={form[key]} placeholderTextColor={colors.placeholder}
          onChangeText={(t) => setForm((f) => ({ ...f, [key]: t }))} accessibilityLabel={label} {...props} />
      </View>
    );
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        {header('Modificar datos', () => setMode('view'))}
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
          <FadeIn style={[styles.box, shadow, { padding: 18, paddingTop: 6 }]}>
            {field('full_name', 'Nombre completo', { maxLength: 80, autoCapitalize: 'words' })}
            {field('email', 'Correo electrónico', { autoCapitalize: 'none', keyboardType: 'email-address', maxLength: 120 })}
            {field('phone', 'Celular', {
              keyboardType: 'phone-pad', inputMode: 'tel', placeholder: '6234-5678',
              onChangeText: (t) => {
                const d = t.replace(/\D/g, '').slice(0, 8);
                setForm((f) => ({ ...f, phone: d.length > 4 ? `${d.slice(0, 4)}-${d.slice(4)}` : d }));
              },
            })}
            {field('address', 'Dirección', { placeholder: DEFAULT_ADDRESS, maxLength: 120 })}
          </FadeIn>
          <Text style={styles.note}>Al cambiar el correo, los códigos de seguridad de transferencias llegarán a la nueva dirección.</Text>
          <Touch style={styles.btn} onPress={saveEdit} hitSlop={0}><Text style={styles.btnTxt}>Guardar cambios</Text></Touch>
        </ScrollView>
      </View>
    );
  }

  // ---------- Preguntas de seguridad ----------
  if (mode === 'questions') {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        {header('Preguntas de seguridad', () => setMode('view'))}
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
          <FadeIn style={[styles.box, shadow, { padding: 18 }]}>
            <Text style={styles.vSub}>Elija dos preguntas cuya respuesta solo usted conozca.</Text>
            <QuestionEditor value={qa} onChange={setQa} />
          </FadeIn>
          <Touch style={styles.btn} onPress={saveQuestions} hitSlop={0}><Text style={styles.btnTxt}>Guardar preguntas</Text></Touch>
        </ScrollView>
      </View>
    );
  }

  // ---------- Vista ----------
  const rows = [
    ['user', 'Nombre completo', profile.fullName],
    ['chat', 'Correo electrónico', mask(profile.email)],
    ['mobile', 'Celular', `+507 ${maskPhone(phone)}`],
    ['location', 'Dirección', profile.address || DEFAULT_ADDRESS],
    ['calendar', 'Cliente desde', 'Marzo 2021'],
    ['bank', 'Sucursal', 'Coopeve Casa Matriz'],
  ];
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScreenHeader title="Mi perfil" onBack={goBack} onHome={() => navigate('home')}>
        <PopIn style={styles.center}>
          <View style={styles.avatar}><Text style={styles.avatarTxt}>{profile.firstName.charAt(0)}</Text></View>
          <Text style={styles.name}>{profile.fullName}</Text>
          <View style={styles.badge}><Text style={styles.badgeTxt}>Socio verificado</Text></View>
        </PopIn>
      </ScreenHeader>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <FadeIn style={[styles.box, shadow]}>
          {rows.map(([icon, k, v], i) => (
            <View key={k} style={[styles.row, i < rows.length - 1 && styles.divider]}>
              <View style={styles.icon}><Icon name={icon} size={18} color={colors.primary} /></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.k}>{k}</Text>
                <Text style={styles.v}>{v}</Text>
              </View>
            </View>
          ))}
        </FadeIn>

        <Touch style={styles.btn} onPress={startEdit} hitSlop={0}>
          <Icon name="user" size={18} color="#fff" style={{ marginRight: 8 }} />
          <Text style={styles.btnTxt}>Modificar datos</Text>
        </Touch>

        <FadeIn delay={80} style={[styles.box, shadow, { marginTop: 14 }]}>
          <Touch style={styles.row} onPress={startQuestions} hitSlop={0} accessibilityLabel="Preguntas de seguridad">
            <View style={styles.icon}><Icon name="shieldCheck" size={18} color={colors.primary} /></View>
            <View style={{ flex: 1 }}>
              <Text style={styles.k}>Preguntas de seguridad</Text>
              <Text style={styles.v}>{questions.length ? `Configuradas (${questions.length})` : 'Sin configurar'}</Text>
            </View>
            <Text style={styles.action}>{questions.length ? 'Cambiar' : 'Configurar'}</Text>
          </Touch>
        </FadeIn>
        <Text style={styles.note}>Por su seguridad, cada cambio se confirma con su contraseña o con sus preguntas de seguridad.</Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', marginTop: 8 },
  avatar: { width: 76, height: 76, borderRadius: 38, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  avatarTxt: { fontSize: 32, fontWeight: '800', color: colors.primary },
  name: { color: '#fff', fontSize: 20, fontWeight: '800', marginTop: 10 },
  badge: { backgroundColor: 'rgba(255,255,255,0.18)', paddingHorizontal: 12, paddingVertical: 4, borderRadius: 12, marginTop: 6 },
  badgeTxt: { color: '#fff', fontSize: 12, fontWeight: '700' },
  box: { backgroundColor: '#fff', borderRadius: 18, paddingHorizontal: 16 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14 },
  divider: { borderBottomWidth: 1, borderBottomColor: colors.border },
  icon: { width: 38, height: 38, borderRadius: 12, backgroundColor: colors.softTint, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  k: { fontSize: 12, color: colors.muted },
  v: { fontSize: 15, color: colors.text, fontWeight: '600', marginTop: 2 },
  action: { color: colors.primary, fontWeight: '700', fontSize: 14 },
  note: { fontSize: 12, color: colors.muted, textAlign: 'center', marginTop: 14, lineHeight: 18 },
  btn: { backgroundColor: colors.primary, minHeight: touchMin + 8, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginTop: 16, flexDirection: 'row' },
  btnTxt: { color: '#fff', fontSize: 16, fontWeight: '800' },
  label: { fontSize: 13, color: colors.muted, marginTop: 14, marginBottom: 6 },
  input: { backgroundColor: '#f8fafc', borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 14, fontSize: 15, color: colors.text },
  lockBadge: { width: 52, height: 52, borderRadius: 16, backgroundColor: colors.softTint, alignItems: 'center', justifyContent: 'center', alignSelf: 'center' },
  vTitle: { fontSize: 18, fontWeight: '800', color: colors.text, textAlign: 'center', marginTop: 10 },
  vSub: { fontSize: 13, color: colors.muted, textAlign: 'center', marginTop: 4, lineHeight: 19 },
  vNote: { fontSize: 12, color: colors.muted, marginTop: 10 },
  segment: { flexDirection: 'row', backgroundColor: '#f1f5f9', borderRadius: 12, padding: 4, marginTop: 14 },
  segBtn: { flex: 1, minHeight: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 9, paddingHorizontal: 4 },
  segOn: { backgroundColor: '#fff' },
  segTxt: { color: colors.muted, fontWeight: '700', fontSize: 13, textAlign: 'center' },
  segTxtOn: { color: colors.primary },
});
