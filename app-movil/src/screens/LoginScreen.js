import React, { useState } from 'react';
import {
  StyleSheet, Text, View, TouchableOpacity, TextInput,
  ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView,
} from 'react-native';
import { colors, shadow } from '../theme';
import { login } from '../api';
import { notify } from '../notify';
import { greeting } from '../utils';

export default function LoginScreen({ onLogin, onGoRegister }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [remember, setRemember] = useState(true);
  const [loading, setLoading] = useState(false);
  const [bioLoading, setBioLoading] = useState(false);

  const handleLogin = async () => {
    if (!username || !password) {
      notify('Datos incompletos', 'Ingrese su usuario y contrasena.');
      return;
    }
    setLoading(true);
    try {
      const profile = await login(username, password);
      onLogin(profile);
    } catch (e) {
      notify('No se pudo iniciar sesion', e.message);
    } finally {
      setLoading(false);
    }
  };

  // Acceso biometrico simulado: escanea y luego pide la contrasena.
  const handleBiometric = () => {
    setBioLoading(true);
    setTimeout(() => {
      setBioLoading(false);
      notify(
        'Acceso biometrico',
        'No se detecto una huella registrada en este dispositivo. Ingrese su usuario y contrasena para continuar.'
      );
    }, 1300);
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.primary }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.brandBox}>
          <View style={styles.logoCircle}>
            <Text style={styles.logoIcon}>C</Text>
          </View>
          <Text style={styles.brand}>Coopeve</Text>
          <Text style={styles.brandSub}>Banca en Linea</Text>
        </View>

        <View style={[styles.card, shadow]}>
          <Text style={styles.greeting}>{greeting()}</Text>
          <Text style={styles.cardTitle}>Iniciar sesion</Text>

          <Text style={styles.label}>Usuario</Text>
          <TextInput
            style={styles.input}
            placeholder="Ej: jcarlos"
            autoCapitalize="none"
            autoCorrect={false}
            value={username}
            onChangeText={setUsername}
            placeholderTextColor="#94a3b8"
          />

          <Text style={styles.label}>Contrasena</Text>
          <View style={styles.passRow}>
            <TextInput
              style={styles.passInput}
              placeholder="Su contrasena"
              secureTextEntry={!showPass}
              value={password}
              onChangeText={setPassword}
              placeholderTextColor="#94a3b8"
            />
            <TouchableOpacity onPress={() => setShowPass((v) => !v)} style={styles.eyeBtn}>
              <Text style={styles.eyeTxt}>{showPass ? '🙈' : '👁'}</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.optionsRow}>
            <TouchableOpacity style={styles.remember} onPress={() => setRemember((v) => !v)}>
              <View style={[styles.checkbox, remember && styles.checkboxOn]}>
                {remember && <Text style={styles.checkTick}>✓</Text>}
              </View>
              <Text style={styles.rememberTxt}>Recordar usuario</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => notify('Coopeve', 'Comuniquese con su sucursal para recuperar su contrasena.')}>
              <Text style={styles.link}>Olvide mi clave</Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={[styles.button, loading && { opacity: 0.7 }]}
            onPress={handleLogin}
            disabled={loading}
          >
            {loading
              ? <ActivityIndicator color="#fff" />
              : <Text style={styles.buttonText}>Ingresar</Text>}
          </TouchableOpacity>

          <TouchableOpacity style={styles.bioBtn} onPress={handleBiometric} disabled={bioLoading}>
            {bioLoading
              ? <ActivityIndicator color={colors.primary} />
              : <Text style={styles.bioIcon}>☝</Text>}
            <Text style={styles.bioTxt}>{bioLoading ? 'Verificando...' : 'Ingresar con huella'}</Text>
          </TouchableOpacity>

          <View style={styles.divider} />

          <TouchableOpacity style={styles.secondaryButton} onPress={onGoRegister}>
            <Text style={styles.secondaryButtonText}>Crear cuenta nueva</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.footer}>
          <Text style={styles.footerText}>🔒  Conexion segura cifrada</Text>
          <Text style={styles.footerTextSmall}>Coopeve R.L.  -  Version 2.0</Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1, justifyContent: 'center', padding: 24, paddingTop: 60 },
  brandBox: { alignItems: 'center', marginBottom: 24 },
  logoCircle: {
    width: 72, height: 72, borderRadius: 20, backgroundColor: '#fff',
    alignItems: 'center', justifyContent: 'center', marginBottom: 12,
  },
  logoIcon: { fontSize: 40, fontWeight: 'bold', color: colors.primary },
  brand: { fontSize: 30, fontWeight: 'bold', color: '#fff', letterSpacing: 0.5 },
  brandSub: { fontSize: 14, color: colors.onPrimarySoft, marginTop: 2 },
  card: { backgroundColor: colors.card, borderRadius: 20, padding: 22 },
  greeting: { fontSize: 13, color: colors.primary, fontWeight: '600' },
  cardTitle: { fontSize: 18, fontWeight: 'bold', color: colors.text, marginBottom: 14, marginTop: 2 },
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
  eyeBtn: { paddingHorizontal: 14, paddingVertical: 10 },
  eyeTxt: { fontSize: 18 },
  optionsRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 14 },
  remember: { flexDirection: 'row', alignItems: 'center' },
  checkbox: {
    width: 20, height: 20, borderRadius: 6, borderWidth: 1.5, borderColor: colors.border,
    alignItems: 'center', justifyContent: 'center', marginRight: 8,
  },
  checkboxOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  checkTick: { color: '#fff', fontSize: 12, fontWeight: 'bold' },
  rememberTxt: { fontSize: 13, color: colors.muted },
  button: {
    backgroundColor: colors.primary, padding: 16, borderRadius: 12,
    alignItems: 'center', marginTop: 20,
  },
  buttonText: { color: '#fff', fontWeight: 'bold', fontSize: 16 },
  bioBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    marginTop: 12, paddingVertical: 12,
  },
  bioIcon: { fontSize: 20, marginRight: 8 },
  bioTxt: { color: colors.primary, fontWeight: '600', fontSize: 14 },
  link: { color: colors.primary, fontSize: 13 },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: 16 },
  secondaryButton: { borderWidth: 1.5, borderColor: colors.primary, padding: 15, borderRadius: 12, alignItems: 'center' },
  secondaryButtonText: { color: colors.primary, fontWeight: 'bold', fontSize: 15 },
  footer: { alignItems: 'center', marginTop: 26 },
  footerText: { color: colors.onPrimarySoft, fontSize: 13 },
  footerTextSmall: { color: colors.onPrimaryFaint, fontSize: 11, marginTop: 4 },
});
