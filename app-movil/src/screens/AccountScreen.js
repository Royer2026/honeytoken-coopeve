import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors, shadow, shadowSoft, touchMin } from '../theme';
import Touch from '../components/Touch';
import Icon from '../components/Icon';
import ScreenHeader from '../components/ScreenHeader';
import MovementRow from '../components/MovementRow';
import { FadeIn, PopIn } from '../components/Motion';
import { CountUp } from '../components/Decor';
import { formatMoney } from '../utils';
import { enrichAll } from '../bankData';
import { toast } from '../notify';

const RATE = {
  acc_ahorro: '2.25 % anual', acc_aportes: 'Dividendo estimado 4.50 % anual', acc_navidad: '3.00 % anual',
};
const NOTE = {
  acc_aportes: 'Son su capital como asociado de la cooperativa. No se pueden retirar mientras sea socio; generan dividendos cada año.',
  acc_navidad: 'El saldo se libera el 1 de diciembre de cada año a su Cuenta de Ahorros.',
};

// Detalle de una cuenta: saldo, datos y sus movimientos.
export default function AccountScreen({ profile, accountId, goBack, navigate }) {
  const acc = profile.accounts.find((a) => a.id === accountId) || profile.accounts[0];
  const [show, setShow] = useState(true);
  const movements = useMemo(() => enrichAll(profile).filter((m) => m.account.id === acc.id), [profile, acc.id]);
  const income = movements.filter((m) => m.amount > 0).reduce((s, m) => s + m.amount, 0);
  const expense = movements.filter((m) => m.amount < 0).reduce((s, m) => s + Math.abs(m.amount), 0);
  // Saldo retenido ficticio (cheques en canje, etc.)
  const held = acc.id === 'acc_corriente' && acc.balance > 300 ? 150 : 0;
  const overdraft = acc.balance < 0;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScreenHeader title={acc.type} sub={acc.number} onBack={goBack} onHome={() => navigate('home')}>
        <PopIn style={styles.balanceBox}>
          <View style={{ flex: 1 }}>
            <Text style={styles.balLabel}>{acc.restricted ? 'Saldo acumulado' : 'Saldo disponible'}</Text>
            {show
              ? <CountUp style={styles.balance} value={acc.balance - held} format={(n) => formatMoney(n, acc.currency)} />
              : <Text style={styles.balance}>{acc.currency === 'USD' ? '$' : 'B/.'} •••••</Text>}
            <Text style={styles.balSub}>{acc.restricted ? 'No retirable · Débito mensual ' + formatMoney(acc.monthly || 0) : 'Saldo total '}{acc.restricted ? '' : show ? formatMoney(acc.balance, acc.currency) : '•••••'}{held ? ` · Retenido ${formatMoney(held)}` : ''}</Text>
            {overdraft && (
              <Text style={styles.overdraft}>En sobregiro · Límite {formatMoney(acc.overdraft_limit || 500)} · Interés 18 % anual</Text>
            )}
          </View>
          <Touch onPress={() => setShow((v) => !v)} style={styles.eye} accessibilityLabel={show ? 'Ocultar saldo' : 'Mostrar saldo'}>
            <Icon name={show ? 'eye' : 'eyeOff'} size={18} color="#fff" />
          </Touch>
        </PopIn>
      </ScreenHeader>

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <FadeIn style={styles.actions}>
          <Touch style={styles.action} onPress={() => navigate('transfer')} hitSlop={0}>
            <View style={[styles.aIcon, { backgroundColor: '#dcfce7' }]}><Icon name="transfer" size={20} color={colors.green} /></View>
            <Text style={styles.aTxt}>Transferir</Text>
          </Touch>
          <Touch style={styles.action} onPress={() => toast('Número de cuenta copiado.', 'copy')} hitSlop={0}>
            <View style={[styles.aIcon, { backgroundColor: '#e0f2fe' }]}><Icon name="copy" size={19} color="#0369a1" /></View>
            <Text style={styles.aTxt}>Copiar n.º</Text>
          </Touch>
          <Touch style={styles.action} onPress={() => toast('Estado de cuenta enviado a su correo.', 'download')} hitSlop={0}>
            <View style={[styles.aIcon, { backgroundColor: '#fef3c7' }]}><Icon name="download" size={19} color="#b45309" /></View>
            <Text style={styles.aTxt}>Estado de cuenta</Text>
          </Touch>
        </FadeIn>

        <FadeIn delay={80} style={[styles.summary, shadowSoft]}>
          <View style={styles.sumItem}>
            <Text style={styles.sumLabel}>Entradas del mes</Text>
            <Text style={[styles.sumVal, { color: colors.green }]}>{formatMoney(income, acc.currency)}</Text>
          </View>
          <View style={styles.sumSep} />
          <View style={styles.sumItem}>
            <Text style={styles.sumLabel}>Salidas del mes</Text>
            <Text style={[styles.sumVal, { color: colors.red }]}>{formatMoney(-expense, acc.currency)}</Text>
          </View>
        </FadeIn>

        <Text style={styles.section}>Movimientos de esta cuenta</Text>
        <FadeIn delay={140} style={[styles.box, shadow]}>
          {movements.length === 0 && <Text style={styles.empty}>Esta cuenta no tiene movimientos este mes.</Text>}
          {movements.map((m, i) => (
            <MovementRow key={m.id} m={m} showAccount={false} last={i === movements.length - 1}
              onPress={() => navigate('movement', { movement: m })} />
          ))}
        </FadeIn>

        <View style={[styles.info, shadowSoft]}>
          <Text style={styles.infoTitle}>Datos de la cuenta</Text>
          <Text style={styles.infoRow}>Titular: <Text style={styles.b}>{profile.fullName}</Text></Text>
          <Text style={styles.infoRow}>Moneda: <Text style={styles.b}>{acc.currency === 'USD' ? 'Dólares (USD)' : 'Balboas (PAB)'}</Text></Text>
          <Text style={styles.infoRow}>Tasa de interés: <Text style={styles.b}>{RATE[acc.id] || '0.00 %'}</Text></Text>
          {acc.monthly ? (
            <Text style={styles.infoRow}>Débito automático: <Text style={styles.b}>{formatMoney(acc.monthly)} al mes</Text></Text>
          ) : null}
          {NOTE[acc.id] ? <Text style={[styles.infoRow, styles.note]}>{NOTE[acc.id]}</Text> : null}
          <Text style={styles.infoRow}>Estado: <Text style={[styles.b, { color: colors.green }]}>Activa</Text></Text>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  balanceBox: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.18)',
    borderRadius: 18, padding: 16, marginTop: 14,
  },
  balLabel: { color: '#bbf7d0', fontSize: 12 },
  balance: { color: '#fff', fontSize: 28, fontWeight: '800', marginTop: 2 },
  overdraft: {
    color: '#7f1d1d', backgroundColor: '#fecaca', alignSelf: 'flex-start', fontSize: 12, fontWeight: '800',
    paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, marginTop: 6, overflow: 'hidden',
  },
  balSub: { color: colors.onPrimarySoft, fontSize: 12, marginTop: 4 },
  eye: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center' },
  actions: { flexDirection: 'row', gap: 10 },
  action: { flex: 1, backgroundColor: '#fff', borderRadius: 16, paddingVertical: 14, alignItems: 'center', minHeight: touchMin + 30, ...shadowSoft },
  aIcon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  aTxt: { fontSize: 12, fontWeight: '600', color: colors.text, textAlign: 'center' },
  summary: { flexDirection: 'row', backgroundColor: '#fff', borderRadius: 16, padding: 16, marginTop: 14 },
  sumItem: { flex: 1, alignItems: 'center' },
  sumSep: { width: 1, backgroundColor: colors.border },
  sumLabel: { fontSize: 12, color: colors.muted },
  sumVal: { fontSize: 16, fontWeight: '800', marginTop: 4 },
  section: { fontSize: 16, fontWeight: '800', color: colors.text, marginTop: 20, marginBottom: 10, marginLeft: 4 },
  box: { backgroundColor: '#fff', borderRadius: 16, overflow: 'hidden' },
  empty: { padding: 20, textAlign: 'center', color: colors.muted },
  info: { backgroundColor: '#fff', borderRadius: 16, padding: 16, marginTop: 16 },
  infoTitle: { fontSize: 14, fontWeight: '800', color: colors.text, marginBottom: 8 },
  infoRow: { fontSize: 13, color: colors.muted, marginTop: 4 },
  b: { color: colors.text, fontWeight: '700' },
  note: { marginTop: 6, fontSize: 12.5, lineHeight: 18, color: colors.muted || '#64748b' },
});
