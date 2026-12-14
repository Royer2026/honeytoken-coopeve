import React, { useEffect, useRef, useState } from 'react';
import {
  StyleSheet, Text, View, TextInput,
  ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView,
} from 'react-native';
import { colors, shadow, touchMin } from '../theme';
import Touch from '../components/Touch';
import Logo from '../components/Logo';
import Icon from '../components/Icon';
import { FadeIn, Snowfall } from '../components/Motion';
import { Blobs, Lights } from '../components/Decor';
import { isChristmas, seasonGreeting } from '../season';
import { login, warmUp } from '../api';
import { notify } from '../notify';
import { greeting } from '../utils';

export default function LoginScreen({ onLogin, onGoRegister, onGoStaff, onGoRecover, cobro, notice, onDismissNotice }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [remember, setRemember] = useState(true);
  const [loading, setLoading] = useState(false);
  const [bioLoading, setBioLoading] = useState(false);
  const christmas = isChristmas();
  const [slow, setSlow] = useState(false);
  const slowTimer = useRef(null);

  // Despierta al servidor apenas se muestra el login.
  useEffect(() => { warmUp(); return () => clearTimeout(slowTimer.current); }, []);

  const handleLogin = async () => {
    if (!username || !password) {
      notify('Datos incompletos', 'Ingrese su usuario y contraseña.');
      return;
    }
    setLoading(true);
    // Si tarda, mostramos un mensaje tranquilizador en vez de una espera muda.
    slowTimer.current = setTimeout(() => setSlow(true), 3500);
    try {
      const profile = await login(username, password);
      onLogin(profile);
    } catch (e) {
      notify('No se pudo iniciar sesión', e.message);
    } finally {
      clearTimeout(slowTimer.current);
      setSlow(false);
      setLoading(false);
    }
  };

  // Acceso biometrico simulado: escanea y luego pide la contrasena.
  const handleBiometric = () => {
    setBioLoading(true);
    setTimeout(() => {
      setBioLoading(false);
      notify(
        'Acceso biométrico',
        'No se detectó una huella registrada en este dispositivo. Ingrese su usuario y contraseña para continuar.'
      );
    }, 1300);
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.primary }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <Blobs variant="login" />
      {christmas && <Snowfall count={22} />}
      {christmas && <Lights count={16} style={styles.lights} />}
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <FadeIn style={styles.brandBox} offset={-10}>
          <Logo size={78} subtitle="Banca en Línea" />
          {christmas && <Text style={styles.season}>{'❄\uFE0E'}  {seasonGreeting()}  {'❄\uFE0E'}</Text>}
        </FadeIn>

        <FadeIn delay={120} style={[styles.card, shadow]}>
          <Text style={styles.greeting}>{greeting()}</Text>
          <Text style={styles.cardTitle} accessibilityRole="header">Iniciar sesión</Text>
          {notice && (
            <View style={styles.noticeBox} accessibilityLiveRegion="assertive">
              <Icon name="shield" size={18} color="#b91c1c" style={{ marginRight: 8, marginTop: 1 }} />
              <Text style={styles.noticeTxt}>{notice}</Text>
            </View>
          )}
          {cobro && (
            <View style={styles.cobroBox} accessibilityLiveRegion="polite">
              <Icon name="phone" size={18} color="#0369a1" style={{ marginRight: 8 }} />
              <Text style={styles.cobroTxt}>
                {cobro.name || `+507 ${cobro.phone.slice(0, 4)}-${cobro.phone.slice(4)}`} le cobra
                {cobro.amount ? ` B/.${cobro.amount}` : ''} por Pago Móvil. Inicie sesión para pagar.
              </Text>
            </View>
          )}

          <Text style={styles.label} nativeID="lblUser">Usuario</Text>
          <TextInput
            style={styles.input}
            placeholder="Ej: jcarlos"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="username"
            textContentType="username"
            returnKeyType="next"
            value={username}
            onChangeText={(t) => { if (notice && onDismissNotice) onDismissNotice(); setUsername(t); }}
            placeholderTextColor={colors.placeholder}
            accessibilityLabel="Usuario"
            accessibilityLabelledBy="lblUser"
          />

          <Text style={styles.label} nativeID="lblPass">Contraseña</Text>
          <View style={styles.passRow}>
            <TextInput
              style={styles.passInput}
              placeholder="Su contraseña"
              secureTextEntry={!showPass}
              autoComplete="password"
              textContentType="password"
              returnKeyType="go"
              onSubmitEditing={handleLogin}
              value={password}
              onChangeText={setPassword}
              placeholderTextColor={colors.placeholder}
              accessibilityLabel="Contraseña"
              accessibilityLabelledBy="lblPass"
            />
            <Touch
              onPress={() => setShowPass((v) => !v)}
              style={styles.eyeBtn}
              accessibilityLabel={showPass ? 'Ocultar contraseña' : 'Mostrar contraseña'}
              hitSlop={0}
            >
              <Icon name={showPass ? 'eyeOff' : 'eye'} size={18} color={colors.muted} />
            </Touch>
          </View>

          <View style={styles.optionsRow}>
            <Touch
              style={styles.remember}
              onPress={() => setRemember((v) => !v)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: remember }}
              accessibilityLabel="Recordar usuario"
              pressedStyle={{ opacity: 0.8 }}
            >
              <View style={[styles.checkbox, remember && styles.checkboxOn]}>
                {remember && <Icon name="check" size={12} color="#fff" />}
              </View>
              <Text style={styles.rememberTxt}>Recordar usuario</Text>
            </Touch>
            <Touch
              accessibilityRole="link"
              style={styles.linkBtn}
              onPress={onGoRecover}
            >
              <Text style={styles.link}>Olvidé mi clave</Text>
            </Touch>
          </View>

          <Touch
            style={[styles.button, loading && { opacity: 0.7 }]}
            pressedStyle={{ backgroundColor: colors.primaryDark }}
            onPress={handleLogin}
            disabled={loading}
            accessibilityLabel="Ingresar"
            accessibilityState={{ busy: loading }}
            hitSlop={0}
          >
            {loading
              ? <ActivityIndicator color="#fff" />
              : <Text style={styles.buttonText}>Ingresar</Text>}
          </Touch>
          {slow && (
            <Text style={styles.slow} accessibilityLiveRegion="polite">
              Estableciendo conexión segura con el banco… esto puede tardar unos segundos.
            </Text>
          )}

          <Touch style={styles.bioBtn} onPress={handleBiometric} disabled={bioLoading} accessibilityLabel="Ingresar con huella" hitSlop={0}>
            {bioLoading
              ? <ActivityIndicator color={colors.primary} />
              : <Icon name="fingerprint" size={20} color={colors.primary} style={{ marginRight: 8 }} />}
            <Text style={styles.bioTxt}>{bioLoading ? 'Verificando...' : 'Ingresar con huella'}</Text>
          </Touch>

          <View style={styles.divider} />

          <Touch style={styles.secondaryButton} pressedStyle={{ backgroundColor: colors.softTint }} onPress={onGoRegister} hitSlop={0}>
            <Text style={styles.secondaryButtonText}>Crear cuenta nueva</Text>
          </Touch>
        </FadeIn>

        {/* SEÑUELO: portal de colaboradores (ver StaffPortalScreen) */}
        <Touch style={styles.staffBtn} onPress={onGoStaff} hitSlop={0} accessibilityLabel="Portal de colaboradores">
          <Icon name="user" size={14} color={colors.onPrimarySoft} style={{ marginRight: 6 }} />
          <Text style={styles.staffTxt}>¿Eres colaborador? <Text style={{ fontWeight: '700', textDecorationLine: 'underline' }}>Portal interno</Text></Text>
        </Touch>

        <View style={styles.footer}>
          <View style={styles.footerRow}>
            <Icon name="lock" size={13} color={colors.onPrimarySoft} style={{ marginRight: 6 }} />
            <Text style={styles.footerText}>Conexión segura cifrada</Text>
          </View>
          <Text style={styles.footerTextSmall}>Coopeve R.L.  ·  Versión 2.0</Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1, justifyContent: 'center', padding: 24, paddingTop: 60 },
  brandBox: { alignItems: 'center', marginBottom: 24 },
  lights: { position: 'absolute', top: 0, left: 0, right: 0 },
  logoRing: {
    padding: 6, borderRadius: 30, backgroundColor: 'rgba(255,255,255,0.16)', marginBottom: 14,
  },
  logoCircle: {
    width: 76, height: 76, borderRadius: 24, backgroundColor: '#fff',
    alignItems: 'center', justifyContent: 'center',
    shadowColor: '#022c14', shadowOpacity: 0.35, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 8,
  },
  logoIcon: { fontSize: 42, fontWeight: '900', color: colors.primary },
  brand: { fontSize: 32, fontWeight: '800', color: '#fff', letterSpacing: 0.5 },
  brandSub: { fontSize: 14, color: colors.onPrimarySoft, marginTop: 2 },
  season: { fontSize: 13, color: '#fde68a', fontWeight: '600', marginTop: 8, letterSpacing: 0.3 },
  card: { backgroundColor: colors.card, borderRadius: 24, padding: 24 },
  greeting: { fontSize: 13, color: colors.primary, fontWeight: '600' },
  noticeBox: { flexDirection: 'row', alignItems: 'flex-start', backgroundColor: '#fee2e2', borderWidth: 1, borderColor: '#fecaca', borderRadius: 12, padding: 12, marginBottom: 12 },
  noticeTxt: { flex: 1, color: '#991b1b', fontSize: 13, fontWeight: '600', lineHeight: 18 },
  cobroBox: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#e0f2fe', borderRadius: 12, padding: 12, marginBottom: 12 },
  cobroTxt: { flex: 1, color: '#075985', fontSize: 13, fontWeight: '600', lineHeight: 18 },
  cardTitle: { fontSize: 22, fontWeight: '800', color: colors.text, marginBottom: 14, marginTop: 2 },
  label: { fontSize: 13, color: colors.muted, marginBottom: 6, marginTop: 10 },
  input: {
    backgroundColor: '#f8fafc', borderWidth: 1, borderColor: colors.border,
    borderRadius: 12, padding: 14, fontSize: 15, color: colors.text,
  },
  passRow: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: '#f8fafc', borderWidth: 1, borderColor: colors.border, borderRadius: 12,
  },
  passInput: { flex: 1, padding: 14, fontSize: 15, color: colors.text },
  eyeBtn: { width: touchMin + 4, height: touchMin + 4, alignItems: 'center', justifyContent: 'center' },
  optionsRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 14 },
  remember: { flexDirection: 'row', alignItems: 'center', minHeight: touchMin },
  checkbox: {
    width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: colors.muted,
    alignItems: 'center', justifyContent: 'center', marginRight: 8,
  },
  checkboxOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  rememberTxt: { fontSize: 13, color: colors.muted },
  button: {
    backgroundColor: colors.primary, padding: 16, borderRadius: 12,
    alignItems: 'center', marginTop: 20,
  },
  buttonText: { color: '#fff', fontWeight: 'bold', fontSize: 16 },
  bioBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    marginTop: 12, minHeight: touchMin + 4,
  },
  slow: { fontSize: 12, color: colors.muted, textAlign: 'center', marginTop: 10, lineHeight: 17 },
  bioTxt: { color: colors.primary, fontWeight: '600', fontSize: 14 },
  linkBtn: { minHeight: touchMin, justifyContent: 'center' },
  link: { color: colors.primary, fontSize: 13, fontWeight: '600' },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: 16 },
  secondaryButton: { borderWidth: 1.5, borderColor: colors.primary, padding: 15, borderRadius: 12, alignItems: 'center' },
  secondaryButtonText: { color: colors.primary, fontWeight: 'bold', fontSize: 15 },
  staffBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', minHeight: touchMin, marginTop: 14 },
  staffTxt: { color: colors.onPrimarySoft, fontSize: 13 },
  footer: { alignItems: 'center', marginTop: 14 },
  footerRow: { flexDirection: 'row', alignItems: 'center' },
  footerText: { color: colors.onPrimarySoft, fontSize: 13 },
  footerTextSmall: { color: colors.onPrimaryFaint, fontSize: 12, marginTop: 4 },
});
