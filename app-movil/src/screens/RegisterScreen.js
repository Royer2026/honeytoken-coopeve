import React, { useState } from 'react';
import {
  StyleSheet, Text, View, TouchableOpacity, TextInput,
  ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, Alert,
} from 'react-native';
import { colors, shadow } from '../theme';
import { register } from '../api';
import { notify } from '../notify';

export default function RegisterScreen({ onRegistered, onGoLogin }) {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const handleRegister = async () => {
    if (!fullName || !email || !username || !password) {
      notify('Datos incompletos', 'Completa todos los campos.');
      return;
    }
    if (!email.includes('@')) {
      notify('Correo invalido', 'Escribe un correo valido (debe tener @).');
      return;
    }
    setLoading(true);
    try {
      const profile = await register(fullName, email, username, password);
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
          <View style={styles.logoCircle}><Text style={styles.logoIcon}>C</Text></View>
          <Text style={styles.brand}>Coopeve</Text>
          <Text style={styles.brandSub}>Crear cuenta</Text>
        </View>

        <View style={[styles.card, shadow]}>
          <Text style={styles.cardTitle}>Registro de cliente</Text>

          <Text style={styles.label}>Nombre completo</Text>
          <TextInput style={styles.input} placeholder="Ej: Maria Rodriguez" value={fullName}
            onChangeText={setFullName} placeholderTextColor="#94a3b8" />

          <Text style={styles.label}>Correo electronico</Text>
          <TextInput style={styles.input} placeholder="tucorreo@gmail.com" value={email}
            onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address"
            placeholderTextColor="#94a3b8" />
          <Text style={styles.hint}>Aqui llegaran las alertas de seguridad de tu cuenta.</Text>

          <Text style={styles.label}>Usuario</Text>
          <TextInput style={styles.input} placeholder="Ej: maria.r" value={username}
            onChangeText={setUsername} autoCapitalize="none" autoCorrect={false}
            placeholderTextColor="#94a3b8" />

          <Text style={styles.label}>Contrasena</Text>
          <TextInput style={styles.input} placeholder="Crea una contrasena" secureTextEntry
            value={password} onChangeText={setPassword} placeholderTextColor="#94a3b8" />

          <TouchableOpacity style={[styles.button, loading && { opacity: 0.7 }]}
            onPress={handleRegister} disabled={loading}>
            {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Crear cuenta</Text>}
          </TouchableOpacity>

          <TouchableOpacity onPress={onGoLogin}>
            <Text style={styles.link}>Ya tengo cuenta, iniciar sesion</Text>
          </TouchableOpacity>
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
  hint: { fontSize: 11, color: colors.accent, marginTop: 5 },
  button: { backgroundColor: colors.primary, padding: 16, borderRadius: 12, alignItems: 'center', marginTop: 22 },
  buttonText: { color: '#fff', fontWeight: 'bold', fontSize: 16 },
  link: { color: colors.primary, textAlign: 'center', marginTop: 16, fontSize: 14 },
});
