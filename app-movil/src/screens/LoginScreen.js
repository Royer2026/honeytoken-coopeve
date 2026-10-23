import React, { useState } from 'react';
import {
  StyleSheet, Text, View, TouchableOpacity, TextInput,
  ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, Alert,
} from 'react-native';
import { colors, shadow } from '../theme';
import { login } from '../api';
import { notify } from '../notify';

export default function LoginScreen({ onLogin, onGoRegister }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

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
          <TextInput
            style={styles.input}
            placeholder="Su contrasena"
            secureTextEntry
            value={password}
            onChangeText={setPassword}
            placeholderTextColor="#94a3b8"
          />

          <TouchableOpacity
            style={[styles.button, loading && { opacity: 0.7 }]}
            onPress={handleLogin}
            disabled={loading}
          >
            {loading
              ? <ActivityIndicator color="#fff" />
              : <Text style={styles.buttonText}>Ingresar</Text>}
          </TouchableOpacity>

          <TouchableOpacity onPress={() => notify('Coopeve', 'Comuniquese con su sucursal para recuperar su contrasena.')}>
            <Text style={styles.link}>Olvide mi contrasena</Text>
          </TouchableOpacity>

          <View style={styles.divider} />

          <TouchableOpacity style={styles.secondaryButton} onPress={onGoRegister}>
            <Text style={styles.secondaryButtonText}>Crear cuenta nueva</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.footer}>
          <Text style={styles.footerText}>Conexion segura</Text>
          <Text style={styles.footerTextSmall}>Coopeve R.L.  -  Version 2.0</Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1, justifyContent: 'center', padding: 24, paddingTop: 60 },
  brandBox: { alignItems: 'center', marginBottom: 28 },
  logoCircle: {
    width: 72, height: 72, borderRadius: 20, backgroundColor: '#fff',
    alignItems: 'center', justifyContent: 'center', marginBottom: 12,
  },
  logoIcon: { fontSize: 40, fontWeight: 'bold', color: colors.primary },
  brand: { fontSize: 30, fontWeight: 'bold', color: '#fff', letterSpacing: 0.5 },
  brandSub: { fontSize: 14, color: colors.onPrimarySoft, marginTop: 2 },
  card: { backgroundColor: colors.card, borderRadius: 20, padding: 22 },
  cardTitle: { fontSize: 18, fontWeight: 'bold', color: colors.text, marginBottom: 18 },
  label: { fontSize: 13, color: colors.muted, marginBottom: 6, marginTop: 10 },
  input: {
    backgroundColor: '#f8fafc', borderWidth: 1, borderColor: colors.border,
    borderRadius: 12, padding: 14, fontSize: 15, color: colors.text,
  },
  button: {
    backgroundColor: colors.primary, padding: 16, borderRadius: 12,
    alignItems: 'center', marginTop: 22,
  },
  buttonText: { color: '#fff', fontWeight: 'bold', fontSize: 16 },
  link: { color: colors.primary, textAlign: 'center', marginTop: 16, fontSize: 14 },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: 18 },
  secondaryButton: { borderWidth: 1.5, borderColor: colors.primary, padding: 15, borderRadius: 12, alignItems: 'center' },
  secondaryButtonText: { color: colors.primary, fontWeight: 'bold', fontSize: 15 },
  footer: { alignItems: 'center', marginTop: 30 },
  footerText: { color: colors.onPrimarySoft, fontSize: 13 },
  footerTextSmall: { color: colors.onPrimaryFaint, fontSize: 11, marginTop: 4 },
});
