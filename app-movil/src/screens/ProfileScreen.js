import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors, shadow } from '../theme';
import Icon from '../components/Icon';
import ScreenHeader from '../components/ScreenHeader';
import { FadeIn, PopIn } from '../components/Motion';

function mask(email) {
  if (!email || !email.includes('@')) return 'Sin correo registrado';
  const [u, d] = email.split('@');
  return `${u.slice(0, 1)}***${u.length > 2 ? u.slice(-1) : ''}@${d}`;
}

// Mi perfil: datos del cliente (los sensibles, ocultos).
export default function ProfileScreen({ profile, goBack, navigate }) {
  const rows = [
    ['user', 'Nombre completo', profile.fullName],
    ['chat', 'Correo electrónico', mask(profile.email)],
    ['mobile', 'Celular', '+507 6•••-••48'],
    ['location', 'Dirección', 'Ciudad de Panamá, Panamá'],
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
        <Text style={styles.note}>Para actualizar sus datos personales visite cualquier sucursal con su cédula.</Text>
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
  note: { fontSize: 12, color: colors.muted, textAlign: 'center', marginTop: 16, lineHeight: 18 },
});
