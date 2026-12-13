import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors, shadow, shadowSoft, touchMin } from '../theme';
import Touch from '../components/Touch';
import Icon from '../components/Icon';
import ScreenHeader from '../components/ScreenHeader';
import { FadeIn, PopIn } from '../components/Motion';
import { CountUp } from '../components/Decor';
import { formatMoney } from '../utils';
import { ask, notify, toast } from '../notify';

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto',
  'septiembre', 'octubre', 'noviembre', 'diciembre'];

function longDate(iso) {
  if (!iso) return '—';
  const [y, m, d] = iso.split('-');
  return `${Number(d)} de ${MESES[Number(m) - 1]} de ${y}`;
}

function Row({ label, value, strong }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={[styles.rowValue, strong && { fontWeight: '800' }]}>{value}</Text>
    </View>
  );
}

// Detalle de un préstamo o de la tarjeta de crédito: lo que se debe, cuota y avance.
export default function DebtScreen({ profile, debtId, goBack, navigate, onTx }) {
  const debts = profile.debts || [];
  const d = debts.find((x) => x.id === debtId) || debts[0];
  const [show, setShow] = useState(true);
  if (!d) return null;

  const isCard = d.kind === 'credit';
  const owed = Math.abs(d.balance);
  // Avance: % pagado del préstamo, o % usado del límite de la tarjeta.
  const pct = isCard
    ? Math.min(100, (owed / d.limit) * 100)
    : Math.min(100, (1 - owed / d.original) * 100);
  const remaining = isCard ? null : d.term_months - d.paid_installments;
  const payment = isCard ? d.min_payment : d.monthly_payment;

  const from = profile.accounts[0];
  const paidOff = owed < 0.005;
  // Paga la cuota (o el pago mínimo) desde la cuenta de ahorros.
  const onPay = () => {
    const amount = Math.min(payment, owed);
    if (paidOff) { notify('Sin saldo pendiente', 'Esta deuda ya está pagada por completo.'); return; }
    if (amount > from.balance) {
      notify('Fondos insuficientes', `Su ${from.type} tiene ${formatMoney(from.balance)} y el pago es de ${formatMoney(amount)}.`);
      return;
    }
    ask(
      isCard ? 'Pagar tarjeta' : 'Pagar cuota',
      `Se debitarán ${formatMoney(amount)} de su ${from.type} (${formatMoney(from.balance)} disponibles).`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Pagar',
          onPress: () => {
            onTx && onTx({
              amount, debt_id: d.id, category: isCard ? 'Tarjeta' : 'Préstamo',
              desc: isCard ? 'Pago Tarjeta de Crédito Coopeve Oro' : `Pago ${d.type}`,
            });
            toast(`Pago de ${formatMoney(amount)} realizado`);
          },
        },
      ],
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScreenHeader title={d.type} sub={d.number} onBack={goBack} onHome={() => navigate('home')}>
        <PopIn style={styles.balanceBox}>
          <View style={{ flex: 1 }}>
            <Text style={styles.balLabel}>{isCard ? 'Saldo utilizado' : 'Saldo adeudado'}</Text>
            {show
              ? <CountUp style={styles.balance} value={d.balance} format={(n) => formatMoney(n, d.currency)} />
              : <Text style={styles.balance}>B/. •••••</Text>}
            <Text style={styles.balSub}>
              {isCard
                ? `Disponible ${show ? formatMoney(d.available) : '•••••'} de ${formatMoney(d.limit)}`
                : `Monto original ${show ? formatMoney(d.original) : '•••••'}`}
            </Text>
          </View>
          <Touch onPress={() => setShow((v) => !v)} style={styles.eye} accessibilityLabel={show ? 'Ocultar saldo' : 'Mostrar saldo'}>
            <Icon name={show ? 'eye' : 'eyeOff'} size={18} color="#fff" />
          </Touch>
        </PopIn>
      </ScreenHeader>

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 48 }}>
        <FadeIn>
          <View style={[styles.card, shadowSoft]}>
            <View style={styles.progressHead}>
              <Text style={styles.progressLabel}>{isCard ? 'Uso del límite' : 'Avance del préstamo'}</Text>
              <Text style={styles.progressPct}>{Math.round(pct)} %{isCard ? ' usado' : ' pagado'}</Text>
            </View>
            <View style={styles.track}>
              <View style={[styles.fill, { width: `${pct}%`, backgroundColor: isCard && pct > 80 ? '#dc2626' : colors.primary }]} />
            </View>
            {!isCard && (
              <Text style={styles.progressSub}>
                {d.paid_installments} de {d.term_months} cuotas pagadas · faltan {remaining}
              </Text>
            )}
          </View>
        </FadeIn>

        <FadeIn delay={80}>
          <View style={[styles.due, shadowSoft]}>
            <Icon name="calendar" size={24} color="#b45309" />
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={styles.dueLabel}>{isCard ? 'Pago mínimo' : 'Próxima cuota'}</Text>
              <Text style={styles.dueAmount}>{formatMoney(payment)}</Text>
              <Text style={styles.dueDate}>Vence el {longDate(d.next_due)}</Text>
            </View>
          </View>
        </FadeIn>

        <FadeIn delay={140}>
          <View style={[styles.card, shadowSoft]}>
            <Text style={styles.h}>Detalles</Text>
            <Row label="Tipo" value={d.type} />
            <Row label="Número" value={d.number} />
            <Row label="Tasa de interés" value={`${d.rate.toFixed(2)} % anual`} />
            {isCard ? (
              <>
                <Row label="Límite de crédito" value={formatMoney(d.limit)} />
                <Row label="Saldo utilizado" value={formatMoney(owed)} strong />
                <Row label="Disponible" value={formatMoney(d.available)} />
              </>
            ) : (
              <>
                <Row label="Monto original" value={formatMoney(d.original)} />
                <Row label="Plazo" value={`${d.term_months} meses`} />
                <Row label="Cuota mensual" value={formatMoney(d.monthly_payment)} />
                <Row label="Saldo pendiente" value={formatMoney(owed)} strong />
              </>
            )}
          </View>
        </FadeIn>

        <Touch onPress={onPay} style={[styles.payBtn, shadow]} accessibilityLabel={isCard ? 'Pagar tarjeta' : 'Pagar cuota'}>
          <Text style={styles.payTxt}>
            {paidOff ? 'Deuda pagada ✓' : `${isCard ? 'Pagar mínimo' : 'Pagar cuota'} ${formatMoney(Math.min(payment, owed))}`}
          </Text>
        </Touch>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  balanceBox: {
    flexDirection: 'row', alignItems: 'center', marginTop: 14,
    backgroundColor: 'rgba(255,255,255,0.12)', borderRadius: 16, padding: 14,
  },
  balLabel: { color: '#d1fae5', fontSize: 13 },
  balance: { color: '#fecaca', fontSize: 28, fontWeight: '800', marginTop: 2 },
  balSub: { color: '#d1fae5', fontSize: 12, marginTop: 4 },
  eye: { width: touchMin, height: touchMin, alignItems: 'center', justifyContent: 'center' },
  card: { backgroundColor: colors.card || '#fff', borderRadius: 16, padding: 16, marginBottom: 12 },
  progressHead: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  progressLabel: { fontSize: 14, fontWeight: '700', color: colors.text },
  progressPct: { fontSize: 14, fontWeight: '800', color: colors.primary },
  track: { height: 10, backgroundColor: '#e2e8f0', borderRadius: 6, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 6 },
  progressSub: { fontSize: 12, color: colors.muted, marginTop: 8 },
  due: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff7ed', borderRadius: 16,
    padding: 16, marginBottom: 12, borderLeftWidth: 5, borderLeftColor: '#f59e0b',
  },
  dueLabel: { fontSize: 13, color: '#9a3412' },
  dueAmount: { fontSize: 22, fontWeight: '800', color: colors.text, marginTop: 2 },
  dueDate: { fontSize: 12, color: colors.muted, marginTop: 2 },
  h: { fontSize: 15, fontWeight: '800', color: colors.text, marginBottom: 6 },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderTopWidth: 1, borderTopColor: '#f1f5f9' },
  rowLabel: { fontSize: 13, color: colors.muted },
  rowValue: { fontSize: 13, color: colors.text, fontWeight: '600', flexShrink: 1, textAlign: 'right', marginLeft: 12 },
  payBtn: {
    backgroundColor: colors.primary, borderRadius: 14, minHeight: touchMin + 6, alignItems: 'center',
    justifyContent: 'center', marginTop: 4,
  },
  payTxt: { color: '#fff', fontSize: 16, fontWeight: '800' },
});
