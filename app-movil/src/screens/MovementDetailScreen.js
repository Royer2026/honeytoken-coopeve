import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors, shadow, touchMin } from '../theme';
import Touch from '../components/Touch';
import Icon from '../components/Icon';
import ScreenHeader from '../components/ScreenHeader';
import { FadeIn, PopIn } from '../components/Motion';
import { formatMoney, formatDate } from '../utils';
import { ask, toast } from '../notify';
import { shareReceipt } from '../share';

// Detalle de un movimiento: monto, cuenta, fecha y hora, referencia, método...
export default function MovementDetailScreen({ movement: m, goBack, navigate }) {
  if (!m) return null;
  const out = m.amount < 0;

  const rows = [
    ['Estado', m.status],
    ['Fecha', `${formatDate(m.date)}, ${m.time}`],
    ['Cuenta', `${m.account.type}\n${m.account.number}`],
    ['Método', m.method],
    ['Categoría', m.category],
    ['Lugar', m.location],
    ['Referencia', m.ref],
    ['Autorización', m.auth],
  ];

  const report = () => ask(
    'Reportar un problema',
    '¿No reconoce este movimiento? Podemos bloquear preventivamente la tarjeta y abrir un reclamo.',
    [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Reportar', onPress: () => toast('Reclamo abierto. Le contactaremos en 24 h.') },
    ],
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScreenHeader title="Detalle del movimiento" onBack={goBack} onHome={() => navigate('home')} />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <FadeIn style={[styles.hero, shadow]}>
          <PopIn style={[styles.heroIcon, { backgroundColor: out ? colors.redSoft : colors.greenSoft }]}>
            <Icon name={m.icon} size={28} color={out ? colors.red : colors.green} />
          </PopIn>
          <Text style={styles.heroDesc}>{m.desc}</Text>
          <Text style={[styles.heroAmount, { color: out ? colors.red : colors.green }]}>{formatMoney(m.amount, m.currency)}</Text>
          <View style={styles.statusPill}>
            <Icon name="check" size={12} color={colors.green} style={{ marginRight: 4 }} />
            <Text style={styles.statusTxt}>{out ? 'Pago realizado' : 'Dinero recibido'}</Text>
          </View>
        </FadeIn>

        <FadeIn delay={80} style={[styles.box, shadow]}>
          {rows.map(([k, v], i) => (
            <View key={k} style={[styles.row, i < rows.length - 1 && styles.divider]}>
              <Text style={styles.k}>{k}</Text>
              <Text style={styles.v} selectable>{v}</Text>
            </View>
          ))}
        </FadeIn>

        <FadeIn delay={140} style={styles.actions}>
          <Touch style={styles.action} onPress={() => shareReceipt({
            title: out ? 'Pago realizado' : 'Dinero recibido',
            amount: formatMoney(m.amount, m.currency),
            subtitle: m.desc,
            color: out ? '#0e7a3a' : '#15803d',
            fileName: `comprobante-${m.ref}`,
            rows: [
              ['Fecha', `${formatDate(m.date)}, ${m.time}`],
              ['Cuenta', `${m.account.type} ••${String(m.account.number).slice(-4)}`],
              ['Método', m.method],
              ['Categoría', m.category],
              ['Referencia', m.ref],
              ['Autorización', m.auth],
            ],
          })} hitSlop={0}>
            <Icon name="download" size={20} color={colors.primary} />
            <Text style={styles.actionTxt}>Comprobante</Text>
          </Touch>
          <Touch style={styles.action} onPress={() => navigate('account', { accountId: m.account.id })} hitSlop={0}>
            <Icon name="bank" size={20} color={colors.primary} />
            <Text style={styles.actionTxt}>Ver cuenta</Text>
          </Touch>
          <Touch style={styles.action} onPress={report} hitSlop={0}>
            <Icon name="flag" size={20} color={colors.red} />
            <Text style={styles.actionTxt}>Reportar</Text>
          </Touch>
        </FadeIn>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { backgroundColor: '#fff', borderRadius: 20, padding: 22, alignItems: 'center' },
  heroIcon: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
  heroDesc: { fontSize: 16, fontWeight: '700', color: colors.text, marginTop: 12, textAlign: 'center' },
  heroAmount: { fontSize: 32, fontWeight: '800', marginTop: 4 },
  statusPill: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: colors.greenSoft,
    paddingHorizontal: 12, paddingVertical: 5, borderRadius: 14, marginTop: 10,
  },
  statusTxt: { color: colors.green, fontSize: 12, fontWeight: '700' },
  box: { backgroundColor: '#fff', borderRadius: 18, paddingHorizontal: 16, marginTop: 16 },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 13 },
  divider: { borderBottomWidth: 1, borderBottomColor: colors.border },
  k: { fontSize: 13, color: colors.muted, width: 100 },
  v: { fontSize: 13, color: colors.text, fontWeight: '600', flex: 1, textAlign: 'right' },
  actions: { flexDirection: 'row', gap: 10, marginTop: 16 },
  action: {
    flex: 1, backgroundColor: '#fff', borderRadius: 14, alignItems: 'center', justifyContent: 'center',
    minHeight: touchMin + 26, ...shadow,
  },
  actionTxt: { fontSize: 12, color: colors.text, fontWeight: '600', marginTop: 4 },
});
