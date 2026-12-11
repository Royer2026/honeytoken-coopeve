import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme';
import Touch from './Touch';
import Icon from './Icon';
import { formatMoney, relativeDate } from '../utils';
import { shortAccount } from '../bankData';

// Fila de movimiento tocable: muestra de qué cuenta salió y abre el detalle.
export default function MovementRow({ m, onPress, last, showAccount = true }) {
  const out = m.amount < 0;
  return (
    <Touch
      onPress={onPress}
      style={[styles.row, !last && styles.divider]}
      pressedStyle={{ backgroundColor: '#f1f5f9' }}
      accessibilityLabel={`${m.desc}, ${formatMoney(m.amount, m.currency)}, ${relativeDate(m.date)}. Ver detalle`}
      hitSlop={0}
    >
      <View style={[styles.icon, { backgroundColor: out ? colors.redSoft : colors.greenSoft }]}>
        <Icon name={m.icon || (out ? 'arrowDown' : 'arrowUp')} size={17} color={out ? colors.red : colors.green} />
      </View>
      <View style={{ flex: 1, paddingRight: 8 }}>
        <Text style={styles.desc} numberOfLines={1}>{m.desc}</Text>
        <Text style={styles.meta} numberOfLines={1}>
          {relativeDate(m.date)} · {m.time}{showAccount && m.account ? `  ·  ${shortAccount(m.account)}` : ''}
        </Text>
      </View>
      <Text style={[styles.amount, { color: out ? colors.red : colors.green }]}>{formatMoney(m.amount, m.currency)}</Text>
      <Icon name="chevronRight" size={18} color="#94a3b8" style={{ marginLeft: 6 }} />
    </Touch>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 13, paddingHorizontal: 16 },
  divider: { borderBottomWidth: 1, borderBottomColor: colors.border },
  icon: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  desc: { fontSize: 14, color: colors.text, fontWeight: '600' },
  meta: { fontSize: 12, color: colors.muted, marginTop: 2 },
  amount: { fontSize: 14, fontWeight: '700' },
});
