import React, { useState } from 'react';
import { StyleSheet, Text, View, TouchableOpacity, ScrollView } from 'react-native';
import { colors, shadow, shadowSoft } from '../theme';
import { formatMoney, relativeDate, greeting } from '../utils';
import { notify } from '../notify';

const QUICK = [
  { id: 'transfer', icon: '⇄', label: 'Transferir' },
  { id: 'yappy', icon: '📲', label: 'Yappy' },
  { id: 'pay', icon: '🧾', label: 'Pagar' },
  { id: 'more', icon: '☰', label: 'Mas' },
];

const ACC_ICON = { acc_ahorro: '🐷', acc_corriente: '🏦', acc_dolares: '💵' };

export default function HomeScreen({ profile, navigate }) {
  const [showBalance, setShowBalance] = useState(true);
  const main = profile.accounts[0];
  const recent = profile.movements.slice(0, 4);

  // Resumen del mes a partir de los movimientos.
  const income = profile.movements.filter((m) => m.amount > 0).reduce((s, m) => s + m.amount, 0);
  const expense = profile.movements.filter((m) => m.amount < 0).reduce((s, m) => s + Math.abs(m.amount), 0);

  const hidden = 'B/. •••••••';

  const onQuick = (id) => {
    if (id === 'transfer') navigate('transfer');
    else if (id === 'more') navigate('more');
    else if (id === 'yappy') notify('Yappy', 'Abriendo Yappy... servicio no disponible en esta version demo.');
    else navigate('transfer');
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.bg }} contentContainerStyle={{ paddingBottom: 30 }}>
      {/* Encabezado */}
      <View style={styles.header}>
        <View style={styles.topRow}>
          <View>
            <Text style={styles.hello}>{greeting()},</Text>
            <Text style={styles.name}>{profile.firstName}</Text>
          </View>
          <TouchableOpacity
            style={styles.bell}
            onPress={() => notify('Notificaciones', 'Tiene 2 avisos nuevos de seguridad. Revise su correo registrado.')}
          >
            <Text style={styles.bellIcon}>🔔</Text>
            <View style={styles.bellDot} />
          </TouchableOpacity>
        </View>

        <View style={[styles.mainCard, shadow]}>
          <View style={styles.mainTop}>
            <Text style={styles.mainLabel}>{main.type}</Text>
            <TouchableOpacity onPress={() => setShowBalance((v) => !v)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
              <Text style={styles.eye}>{showBalance ? '👁' : '🙈'}</Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.mainNumber}>{main.number}</Text>
          <Text style={styles.mainBalance}>{showBalance ? formatMoney(main.balance, main.currency) : hidden}</Text>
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

      {/* Resumen del mes */}
      <View style={styles.summaryRow}>
        <View style={[styles.summaryCard, shadowSoft]}>
          <View style={[styles.summaryIcon, { backgroundColor: colors.greenSoft }]}><Text>↑</Text></View>
          <View>
            <Text style={styles.summaryLabel}>Ingresos</Text>
            <Text style={[styles.summaryValue, { color: colors.green }]}>{formatMoney(income)}</Text>
          </View>
        </View>
        <View style={[styles.summaryCard, shadowSoft]}>
          <View style={[styles.summaryIcon, { backgroundColor: colors.redSoft }]}><Text>↓</Text></View>
          <View>
            <Text style={styles.summaryLabel}>Gastos</Text>
            <Text style={[styles.summaryValue, { color: colors.red }]}>{formatMoney(expense)}</Text>
          </View>
        </View>
      </View>

      {/* Banner promocional */}
      <TouchableOpacity
        style={styles.promo}
        onPress={() => notify('Coopeve', 'Promocion exclusiva para clientes. Solicite su tarjeta Oro en su sucursal.')}
      >
        <View style={{ flex: 1 }}>
          <Text style={styles.promoTitle}>Tarjeta Coopeve Oro</Text>
          <Text style={styles.promoSub}>Sin anualidad el primer ano. Pide la tuya hoy.</Text>
        </View>
        <Text style={styles.promoArrow}>›</Text>
      </TouchableOpacity>

      {/* Otras cuentas */}
      <Text style={styles.sectionTitle}>Mis cuentas</Text>
      {profile.accounts.map((acc) => (
        <View key={acc.id} style={[styles.accCard, shadowSoft]}>
          <View style={styles.accIconBox}><Text style={styles.accIcon}>{ACC_ICON[acc.id] || '💳'}</Text></View>
          <View style={{ flex: 1 }}>
            <Text style={styles.accType}>{acc.type}</Text>
            <Text style={styles.accNumber}>{acc.number}</Text>
          </View>
          <Text style={styles.accBalance}>{showBalance ? formatMoney(acc.balance, acc.currency) : hidden}</Text>
        </View>
      ))}

      {/* Movimientos recientes */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Movimientos recientes</Text>
        <TouchableOpacity onPress={() => navigate('movements')}>
          <Text style={styles.seeAll}>Ver todos</Text>
        </TouchableOpacity>
      </View>
      <View style={[styles.movBox, shadowSoft]}>
        {recent.map((m, i) => (
          <View key={m.id} style={[styles.movRow, i < recent.length - 1 && styles.movDivider]}>
            <View style={[styles.movIcon, { backgroundColor: m.amount < 0 ? colors.redSoft : colors.greenSoft }]}>
              <Text>{m.amount < 0 ? '↓' : '↑'}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.movDesc}>{m.desc}</Text>
              <Text style={styles.movDate}>{relativeDate(m.date)}</Text>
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
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 18 },
  hello: { color: colors.onPrimarySoft, fontSize: 15 },
  name: { color: '#fff', fontSize: 24, fontWeight: 'bold' },
  bell: {
    width: 42, height: 42, borderRadius: 21, backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center', justifyContent: 'center',
  },
  bellIcon: { fontSize: 18 },
  bellDot: {
    position: 'absolute', top: 10, right: 11, width: 9, height: 9, borderRadius: 5,
    backgroundColor: '#ef4444', borderWidth: 1.5, borderColor: colors.primary,
  },
  mainCard: { backgroundColor: '#fff', borderRadius: 18, padding: 20 },
  mainTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  mainLabel: { color: colors.muted, fontSize: 13 },
  eye: { fontSize: 16 },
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
  summaryRow: { flexDirection: 'row', gap: 12, marginHorizontal: 16, marginTop: 18 },
  summaryCard: {
    flex: 1, flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff',
    borderRadius: 14, padding: 14,
  },
  summaryIcon: {
    width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', marginRight: 10,
  },
  summaryLabel: { fontSize: 12, color: colors.muted },
  summaryValue: { fontSize: 15, fontWeight: 'bold', marginTop: 2 },
  promo: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: colors.slate,
    marginHorizontal: 16, marginTop: 16, borderRadius: 16, padding: 18,
  },
  promoTitle: { color: colors.gold, fontSize: 15, fontWeight: 'bold' },
  promoSub: { color: '#cbd5e1', fontSize: 12, marginTop: 3 },
  promoArrow: { color: colors.gold, fontSize: 26, marginLeft: 8 },
  sectionTitle: { fontSize: 16, fontWeight: 'bold', color: colors.text, marginLeft: 20, marginTop: 24, marginBottom: 10 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingRight: 20 },
  seeAll: { color: colors.primary, fontSize: 13, marginTop: 24, marginBottom: 10 },
  accCard: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff',
    marginHorizontal: 16, padding: 14, borderRadius: 14, marginBottom: 10,
  },
  accIconBox: {
    width: 42, height: 42, borderRadius: 12, backgroundColor: colors.softTint,
    alignItems: 'center', justifyContent: 'center', marginRight: 12,
  },
  accIcon: { fontSize: 18 },
  accType: { fontSize: 14, fontWeight: '600', color: colors.text },
  accNumber: { fontSize: 12, color: colors.muted, marginTop: 2 },
  accBalance: { fontSize: 15, fontWeight: 'bold', color: colors.text },
  movBox: { backgroundColor: '#fff', marginHorizontal: 16, borderRadius: 14, paddingHorizontal: 16 },
  movRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14 },
  movDivider: { borderBottomWidth: 1, borderBottomColor: colors.border },
  movIcon: {
    width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', marginRight: 12,
  },
  movDesc: { fontSize: 14, color: colors.text },
  movDate: { fontSize: 12, color: colors.muted, marginTop: 2 },
  movAmount: { fontSize: 14, fontWeight: '600' },
});
