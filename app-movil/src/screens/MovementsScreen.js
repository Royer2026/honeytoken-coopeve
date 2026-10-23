import React from 'react';
import { StyleSheet, Text, View, ScrollView } from 'react-native';
import { colors, shadow } from '../theme';
import { formatMoney, formatDate } from '../utils';

export default function MovementsScreen({ profile }) {
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={styles.header}>
        <Text style={styles.title}>Movimientos</Text>
        <Text style={styles.sub}>{profile.accounts[0].type}</Text>
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 30 }}>
        <View style={[styles.box, shadow]}>
          {profile.movements.map((m, i) => (
            <View key={m.id} style={[styles.row, i < profile.movements.length - 1 && styles.divider]}>
              <View style={styles.icon}><Text>{m.amount < 0 ? '↓' : '↑'}</Text></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.desc}>{m.desc}</Text>
                <Text style={styles.meta}>{formatDate(m.date)}  -  {m.category}</Text>
              </View>
              <Text style={[styles.amount, { color: m.amount < 0 ? colors.red : colors.green }]}>
                {formatMoney(m.amount, m.currency)}
              </Text>
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { backgroundColor: colors.primary, paddingTop: 54, paddingHorizontal: 20, paddingBottom: 20 },
  title: { color: '#fff', fontSize: 22, fontWeight: 'bold' },
  sub: { color: colors.onPrimarySoft, fontSize: 13, marginTop: 2 },
  box: { backgroundColor: '#fff', borderRadius: 14, paddingHorizontal: 16 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14 },
  divider: { borderBottomWidth: 1, borderBottomColor: colors.border },
  icon: {
    width: 36, height: 36, borderRadius: 18, backgroundColor: '#f1f5f9',
    alignItems: 'center', justifyContent: 'center', marginRight: 12,
  },
  desc: { fontSize: 14, color: colors.text },
  meta: { fontSize: 12, color: colors.muted, marginTop: 2 },
  amount: { fontSize: 14, fontWeight: '600' },
});
