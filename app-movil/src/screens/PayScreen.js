import React, { useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors, shadow, shadowSoft, touchMin } from '../theme';
import Touch from '../components/Touch';
import Icon from '../components/Icon';
import ScreenHeader from '../components/ScreenHeader';
import { FadeIn, PopIn } from '../components/Motion';
import { formatMoney, receiptStamp, refNumber } from '../utils';
import { notify, toast } from '../notify';

// Pago de servicios (empresas ficticias).
const SERVICES = [
  { id: 'luz', icon: 'bolt', name: 'Electricidad', company: 'Energía del Istmo', due: 64.2, bg: '#fef3c7', fg: '#b45309' },
  { id: 'agua', icon: 'water', name: 'Agua', company: 'Aguas Metropolitanas', due: 18.5, bg: '#e0f2fe', fg: '#0369a1' },
  { id: 'internet', icon: 'wifi', name: 'Internet y TV', company: 'ConectaPlus', due: 49.99, bg: '#ede9fe', fg: '#6d28d9' },
  { id: 'cel', icon: 'mobile', name: 'Celular', company: 'MóvilPa', due: 25.0, bg: '#dcfce7', fg: '#15803d' },
  { id: 'tarjeta', icon: 'card', name: 'Tarjeta Coopeve Oro', company: 'Pago mínimo', due: 120.0, bg: '#fee2e2', fg: '#b91c1c' },
];

export default function PayScreen({ profile, goBack, navigate, onTx }) {
  const [svc, setSvc] = useState(null);
  const [contract, setContract] = useState('');
  const [amount, setAmount] = useState('');
  const [state, setState] = useState('form'); // form | paying | done
  const [receipt, setReceipt] = useState(null);
  const from = profile.accounts[0];
  const tc = (profile.debts || []).find((d) => d.kind === 'credit');
  // La tarjeta muestra lo que realmente se debe (pago mínimo de su perfil).
  const services = SERVICES
    .map((s) => (s.id === 'tarjeta' && tc ? { ...s, due: tc.min_payment, owed: -tc.balance } : s))
    .filter((s) => s.id !== 'tarjeta' || !tc || tc.balance < 0);

  const choose = (s) => {
    setSvc(s); setAmount(s.due.toFixed(2));
    setContract(s.id === 'tarjeta' ? (tc ? tc.number.replace(/\*/g, '•') : '5312 •••• 2043') : '');
    setState('form');
  };

  const pay = () => {
    const n = parseFloat(amount) || 0;
    if (svc.id !== 'tarjeta' && contract.replace(/\D/g, '').length < 6) {
      notify('Número de contrato', 'Escriba el número de cliente o contrato que aparece en su factura (mínimo 6 dígitos).');
      return;
    }
    if (n <= 0) { notify('Monto requerido', 'Indique el monto a pagar.'); return; }
    if (n > from.balance) { notify('Fondos insuficientes', 'El monto supera el saldo disponible.'); return; }
    if (svc.owed != null && n > svc.owed) {
      notify('Monto mayor a la deuda', `Su tarjeta tiene un saldo de ${formatMoney(svc.owed)}. No puede pagar más de eso.`);
      return;
    }
    setState('paying');
    setTimeout(() => {
      if (onTx) {
        onTx(svc.id === 'tarjeta' && tc
          ? { amount: n, desc: 'Pago Tarjeta de Crédito Coopeve Oro', category: 'Tarjeta', debt_id: tc.id }
          : { amount: n, desc: `${svc.company} - ${svc.name}`, category: 'Servicios' });
      }
      setReceipt({ ref: refNumber(), stamp: receiptStamp(), n });
      setState('done');
    }, 1400);
  };

  if (svc && state === 'done') {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <ScreenHeader title="Pago realizado" onBack={() => setSvc(null)} onHome={() => navigate('home')} />
        <ScrollView contentContainerStyle={{ padding: 16, alignItems: 'center' }}>
          <PopIn style={styles.check}><Icon name="check" size={40} color="#fff" /></PopIn>
          <FadeIn delay={150} style={[styles.box, shadow, { alignSelf: 'stretch', marginTop: 16 }]}>
            <Text style={styles.doneAmount}>{formatMoney(receipt.n)}</Text>
            <Text style={styles.doneSvc}>{svc.name} · {svc.company}</Text>
            {[['Contrato', contract], ['Desde', from.type], ['Referencia', receipt.ref], ['Fecha', receipt.stamp]].map(([k, v]) => (
              <View key={k} style={styles.kv}><Text style={styles.k}>{k}</Text><Text style={styles.v}>{v}</Text></View>
            ))}
          </FadeIn>
          <Touch style={[styles.btn, { alignSelf: 'stretch' }]} onPress={() => toast('Comprobante compartido.', 'share')} hitSlop={0}>
            <Text style={styles.btnTxt}>Compartir comprobante</Text>
          </Touch>
          <Touch style={styles.linkBtn} onPress={() => navigate('home')} hitSlop={0}><Text style={styles.link}>Ir a Inicio</Text></Touch>
        </ScrollView>
      </View>
    );
  }

  if (svc) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <ScreenHeader title={svc.name} sub={svc.company} onBack={() => setSvc(null)} onHome={() => navigate('home')} />
        <ScrollView contentContainerStyle={{ padding: 16 }} keyboardShouldPersistTaps="handled">
          <FadeIn style={[styles.box, shadow]}>
            <View style={styles.dueRow}>
              <View style={[styles.svcIcon, { backgroundColor: svc.bg }]}><Icon name={svc.icon} size={22} color={svc.fg} /></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.dueLabel}>Saldo pendiente</Text>
                <Text style={styles.due}>{formatMoney(svc.due)}</Text>
              </View>
              <Text style={styles.dueDate}>Vence en 5 días</Text>
            </View>
            <Text style={styles.label}>{svc.id === 'tarjeta' ? 'Tarjeta' : 'Número de cliente o contrato'}</Text>
            <TextInput style={styles.input} value={contract} onChangeText={setContract} editable={svc.id !== 'tarjeta'}
              placeholder="Ej: 10458823" placeholderTextColor={colors.placeholder} keyboardType="number-pad" />
            <Text style={styles.label}>Monto a pagar</Text>
            <TextInput style={styles.input} value={amount} onChangeText={(t) => setAmount(t.replace(/[^\d.]/g, ''))}
              keyboardType="decimal-pad" inputMode="decimal" />
            <Text style={styles.from}>Se debitará de {from.type} ••{from.number.slice(-4)}</Text>
          </FadeIn>
          <Touch style={styles.btn} onPress={pay} disabled={state === 'paying'} hitSlop={0}>
            {state === 'paying' ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnTxt}>Pagar {formatMoney(parseFloat(amount) || 0)}</Text>}
          </Touch>
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScreenHeader title="Pagar servicios" sub="Luz, agua, internet, celular y tarjetas" onBack={goBack} onHome={() => navigate('home')} />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        {services.map((s, i) => (
          <FadeIn key={s.id} delay={i * 60}>
            <Touch style={[styles.svc, shadowSoft]} onPress={() => choose(s)} hitSlop={0}
              pressedStyle={{ opacity: 0.85, transform: [{ scale: 0.98 }] }} accessibilityLabel={`Pagar ${s.name}`}>
              <View style={[styles.svcIcon, { backgroundColor: s.bg }]}><Icon name={s.icon} size={22} color={s.fg} /></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.svcName}>{s.name}</Text>
                <Text style={styles.svcCo}>{s.company}</Text>
              </View>
              <Text style={styles.svcDue}>{formatMoney(s.due)}</Text>
              <Icon name="chevronRight" size={20} color="#94a3b8" style={{ marginLeft: 6 }} />
            </Touch>
          </FadeIn>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  svc: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 16, padding: 14, marginBottom: 10 },
  svcIcon: { width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  svcName: { fontSize: 15, fontWeight: '700', color: colors.text },
  svcCo: { fontSize: 12, color: colors.muted, marginTop: 2 },
  svcDue: { fontSize: 14, fontWeight: '700', color: colors.text },
  box: { backgroundColor: '#fff', borderRadius: 18, padding: 18 },
  dueRow: { flexDirection: 'row', alignItems: 'center' },
  dueLabel: { fontSize: 12, color: colors.muted },
  due: { fontSize: 22, fontWeight: '800', color: colors.text },
  dueDate: { fontSize: 11, fontWeight: '700', color: '#b45309', backgroundColor: '#fef3c7', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, overflow: 'hidden' },
  label: { fontSize: 13, color: colors.muted, marginTop: 16, marginBottom: 6 },
  input: { backgroundColor: '#f8fafc', borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 14, fontSize: 16, color: colors.text },
  from: { fontSize: 12, color: colors.muted, marginTop: 12 },
  btn: { backgroundColor: colors.primary, minHeight: touchMin + 8, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginTop: 16 },
  btnTxt: { color: '#fff', fontSize: 16, fontWeight: '800' },
  check: { width: 80, height: 80, borderRadius: 40, backgroundColor: colors.green, alignItems: 'center', justifyContent: 'center', marginTop: 10 },
  doneAmount: { fontSize: 30, fontWeight: '800', color: colors.text, textAlign: 'center' },
  doneSvc: { fontSize: 13, color: colors.muted, textAlign: 'center', marginBottom: 10 },
  kv: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderTopWidth: 1, borderTopColor: colors.border },
  k: { fontSize: 13, color: colors.muted },
  v: { fontSize: 13, fontWeight: '700', color: colors.text },
  linkBtn: { minHeight: touchMin, justifyContent: 'center', marginTop: 6 },
  link: { color: colors.primary, fontWeight: '700', fontSize: 15 },
});
