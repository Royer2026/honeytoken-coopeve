import React from 'react';
import { StyleSheet, Text, View, TouchableOpacity, ScrollView } from 'react-native';
import { colors, shadow } from '../theme';
import { formatMoney, formatDate } from '../utils';

const QUICK = [
  { id: 'transfer', icon: '⇄', label: 'Transferir' },
  { id: 'yappy', icon: '📱', label: 'Yappy' },
  { id: 'pay', icon: '🧾', label: 'Pagar' },
  { id: 'more', icon: '☰', label: 'Mas' },
];

export default function HomeScreen({ profile, navigate }) {
  const main = profile.accounts[0];
  const recent = profile.movements.slice(0, 4);

  const onQuick = (id) => {
    if (id === 'transfer') navigate('transfer');
    else if (id === 'more') navigate('more');
    else navigate('transfer');
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.bg }} contentContainerStyle={{ paddingBottom: 30 }}>
      {/* Encabezado */}
      <View style={styles.header}>
        <Text style={styles.hello}>Hola,</Text>
        <Text style={styles.name}>{profile.firstName}</Text>

        <View style={[styles.mainCard, shadow]}>
          <Text style={styles.mainLabel}>{main.type}</Text>
          <Text style={styles.mainNumber}>{main.number}</Text>
          <Text style={styles.mainBalance}>{formatMoney(main.balance, main.currency)}</Text>
          <Text style={styles.mainCurrency}>Saldo disponible</Text>
        </View>
      </View>

      {/* Accesos rapidos */}
      <View style={styles.quickRow}>
        {QUICK.map((q) => (
          <TouchableOpacity key={q.id} style={styles.quickItem} onPress={() => onQuick(q.id)}>
            <View style={styles.quickIconBox}><Text style={styles.quickIcon}>{q.icon}</Text></View>
            <Text style={styles.quickLabel}>{q.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Otras cuentas */}
      <Text style={styles.sectionTitle}>Mis cuentas</Text>
      {profile.accounts.map((acc) => (
        <View key={acc.id} style={[styles.accCard, shadow]}>
          <View style={{ flex: 1 }}>
            <Text style={styles.accType}>{acc.type}</Text>
            <Text style={styles.accNumber}>{acc.number}</Text>
          </View>
          <Text style={styles.accBalance}>{formatMoney(acc.balance, acc.currency)}</Text>
        </View>
      ))}

      {/* Movimientos recientes */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Movimientos recientes</Text>
        <TouchableOpacity onPress={() => navigate('movements')}>
          <Text style={styles.seeAll}>Ver todos</Text>
        </TouchableOpacity>
      </View>
      <View style={[styles.movBox, shadow]}>
        {recent.map((m, i) => (
          <View key={m.id} style={[styles.movRow, i < recent.length - 1 && styles.movDivider]}>
            <View style={styles.movIcon}><Text>{m.amount < 0 ? '↓' : '↑'}</Text></View>
            <View style={{ flex: 1 }}>
              <Text style={styles.movDesc}>{m.desc}</Text>
              <Text style={styles.movDate}>{formatDate(m.date)}</Text>
            </View>
            <Text style={[styles.movAmount, { color: m.amount < 0 ? colors.red : colors.green }]}>
              {formatMoney(m.amount, m.currency)}
            </Text>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  header: {
    backgroundColor: colors.primary, paddingTop: 54, paddingHorizontal: 20, paddingBottom: 70,
    borderBottomLeftRadius: 28, borderBottomRightRadius: 28,
  },
  hello: { color: colors.onPrimarySoft, fontSize: 15 },
  name: { color: '#fff', fontSize: 24, fontWeight: 'bold', marginBottom: 18 },
  mainCard: { backgroundColor: '#fff', borderRadius: 18, padding: 20 },
  mainLabel: { color: colors.muted, fontSize: 13 },
  mainNumber: { color: colors.text, fontSize: 13, marginTop: 2, letterSpacing: 1 },
  mainBalance: { color: colors.text, fontSize: 30, fontWeight: 'bold', marginTop: 10 },
  mainCurrency: { color: colors.muted, fontSize: 12, marginTop: 2 },
  quickRow: {
    flexDirection: 'row', justifyContent: 'space-around',
    marginTop: -40, marginHorizontal: 16, backgroundColor: '#fff',
    borderRadius: 18, paddingVertical: 16, ...shadow,
  },
  quickItem: { alignItems: 'center', flex: 1 },
  quickIconBox: {
    width: 46, height: 46, borderRadius: 14, backgroundColor: colors.softTint,
    alignItems: 'center', justifyContent: 'center', marginBottom: 6,
  },
  quickIcon: { fontSize: 20, color: colors.primary },
  quickLabel: { fontSize: 12, color: colors.text },
  sectionTitle: { fontSize: 16, fontWeight: 'bold', color: colors.text, marginLeft: 20, marginTop: 24, marginBottom: 10 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingRight: 20 },
  seeAll: { color: colors.primary, fontSize: 13, marginTop: 24, marginBottom: 10 },
  accCard: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff',
    marginHorizontal: 16, padding: 16, borderRadius: 14, marginBottom: 10,
  },
  accType: { fontSize: 14, fontWeight: '600', color: colors.text },
  accNumber: { fontSize: 12, color: colors.muted, marginTop: 2 },
  accBalance: { fontSize: 15, fontWeight: 'bold', color: colors.text },
  movBox: { backgroundColor: '#fff', marginHorizontal: 16, borderRadius: 14, paddingHorizontal: 16 },
  movRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14 },
  movDivider: { borderBottomWidth: 1, borderBottomColor: colors.border },
  movIcon: {
    width: 36, height: 36, borderRadius: 18, backgroundColor: '#f1f5f9',
    alignItems: 'center', justifyContent: 'center', marginRight: 12,
  },
  movDesc: { fontSize: 14, color: colors.text },
  movDate: { fontSize: 12, color: colors.muted, marginTop: 2 },
  movAmount: { fontSize: 14, fontWeight: '600' },
});
