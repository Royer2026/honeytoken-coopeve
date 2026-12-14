import React, { useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { colors, shadow, shadowSoft, touchMin } from '../theme';
import Touch from '../components/Touch';
import Icon from '../components/Icon';
import ScreenHeader from '../components/ScreenHeader';
import { FadeIn, PopIn } from '../components/Motion';
import { centsInput, formatMoney, receiptStamp, refNumber } from '../utils';
import { ask, notify, toast } from '../notify';
import { shareReceipt } from '../share';
import { setAutopay } from '../api';

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
// Fecha de vencimiento de la factura actual (en 5 días), que es cuando se debita el pago automático.
function dueLabel() {
  const d = new Date(Date.now() + 5 * 86400000);
  return `${d.getDate()} ${MESES[d.getMonth()]}`;
}

// Pago de servicios (empresas ficticias).
const SERVICES = [
  { id: 'luz', icon: 'bolt', name: 'Electricidad', company: 'Energía del Istmo', due: 64.2, bg: '#fef3c7', fg: '#b45309' },
  { id: 'agua', icon: 'water', name: 'Agua', company: 'Aguas Metropolitanas', due: 18.5, bg: '#e0f2fe', fg: '#0369a1' },
  { id: 'internet', icon: 'wifi', name: 'Internet y TV', company: 'ConectaPlus', due: 49.99, bg: '#ede9fe', fg: '#6d28d9' },
  { id: 'cel', icon: 'mobile', name: 'Celular', company: 'MóvilPa', due: 25.0, bg: '#dcfce7', fg: '#15803d' },
  { id: 'tarjeta', icon: 'card', name: 'Tarjeta Coopeve Oro', company: 'Pago mínimo', due: 120.0, bg: '#fee2e2', fg: '#b91c1c' },
];

export default function PayScreen({ profile, goBack, navigate, onTx, onProfile }) {
  const [svc, setSvc] = useState(null);
  const [saving, setSaving] = useState(null); // id del servicio cuyo pago automático se está guardando
  const autopay = profile.autopay || {};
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
    setContract(s.id === 'tarjeta' ? (tc ? tc.number.replace(/\*/g, '•') : '5312 •••• 2043') : (autopay[s.id]?.contract || ''));
    setState('form');
  };

  const validContract = (s, c) => s.id === 'tarjeta' || String(c || '').replace(/\D/g, '').length >= 6;

  const saveAutopay = async (s, enabled, c) => {
    setSaving(s.id);
    try {
      if (profile.session) {
        const saved = await setAutopay(profile.session, s.id, enabled, c);
        if (saved && onProfile) onProfile(saved);
      } else if (onProfile) {
        // Cuenta de demostración: se guarda solo mientras dure la sesión.
        const next = { ...autopay };
        if (enabled) next[s.id] = { contract: c || '' };
        else delete next[s.id];
        onProfile({ ...profile, autopay: next });
      }
      toast(enabled ? `Pago automático activado: ${s.name}.` : `Pago automático quitado: ${s.name}.`, enabled ? 'check' : 'close');
    } catch (e) {
      notify('Pago automático', e.message);
    } finally {
      setSaving(null);
    }
  };

  // Activar / quitar desde la lista o desde la pantalla del servicio.
  const toggleAutopay = (s, c) => {
    if (autopay[s.id]) {
      ask('Quitar pago automático', `${s.name} ya no se pagará solo. Tendrá que pagarlo usted antes del vencimiento.`, [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Quitar', style: 'destructive', onPress: () => saveAutopay(s, false) },
      ]);
      return;
    }
    const contractVal = s.id === 'tarjeta' ? '' : (c ?? autopay[s.id]?.contract ?? '');
    if (!validContract(s, contractVal)) {
      if (!svc) choose(s);
      notify('Número de contrato', 'Escriba el número de cliente o contrato de su factura y vuelva a activar el pago automático.');
      return;
    }
    ask('Activar pago automático',
      `Pagaremos ${s.name} (${s.company}) de su ${from.type} ••${from.number.slice(-4)} el día de vencimiento, ` +
      `empezando el ${dueLabel()} con ${formatMoney(s.due)}, y así cada mes. Puede quitarlo cuando quiera.`, [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Activar', onPress: () => saveAutopay(s, true, contractVal) },
      ]);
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
          <Touch style={[styles.btn, { alignSelf: 'stretch' }]} onPress={() => shareReceipt({
            title: 'Pago realizado',
            amount: formatMoney(receipt.n),
            subtitle: `${svc.name} · ${svc.company}`,
            color: colors.primary,
            fileName: `comprobante-${receipt.ref}`,
            rows: [['Contrato', contract], ['Desde', from.type], ['Referencia', receipt.ref], ['Fecha', receipt.stamp]],
          })} hitSlop={0}>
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
            <TextInput style={styles.input} value={amount} onChangeText={(t) => setAmount(centsInput(t))}
              keyboardType="number-pad" inputMode="numeric" />
            <Text style={styles.from}>Se debitará de {from.type} ••{from.number.slice(-4)}</Text>
          </FadeIn>
          <FadeIn delay={80} style={[styles.box, shadowSoft, { marginTop: 12 }]}>
            <View style={styles.autoRow}>
              <View style={[styles.autoIcon, autopay[svc.id] && { backgroundColor: '#dcfce7' }]}>
                <Icon name="clock" size={20} color={autopay[svc.id] ? colors.green : colors.muted} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.autoTitle}>Pago automático</Text>
                <Text style={styles.autoSub}>
                  {autopay[svc.id]
                    ? `Activo · se pagará solo el ${dueLabel()} y cada mes`
                    : 'Guarde estos datos y lo pagamos por usted cada mes'}
                </Text>
              </View>
              {saving === svc.id ? <ActivityIndicator color={colors.primary} /> : (
                <Switch value={!!autopay[svc.id]} onValueChange={() => toggleAutopay(svc, contract)}
                  trackColor={{ true: colors.green, false: '#cbd5e1' }} thumbColor="#fff"
                  accessibilityLabel={`Pago automático de ${svc.name}`} />
              )}
            </View>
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
        <Text style={styles.listHint}>Active el pago automático y nos encargamos de pagar cada factura el día de vencimiento.</Text>
        {services.map((s, i) => {
          const on = !!autopay[s.id];
          return (
            <FadeIn key={s.id} delay={i * 60}>
              <View style={[styles.svcCard, shadowSoft]}>
                <Touch style={styles.svc} onPress={() => choose(s)} hitSlop={0}
                  pressedStyle={{ opacity: 0.85 }} accessibilityLabel={`Pagar ${s.name}`}>
                  <View style={[styles.svcIcon, { backgroundColor: s.bg }]}><Icon name={s.icon} size={22} color={s.fg} /></View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.svcName}>{s.name}</Text>
                    <Text style={styles.svcCo}>{s.company}</Text>
                  </View>
                  <Text style={styles.svcDue}>{formatMoney(s.due)}</Text>
                  <Icon name="chevronRight" size={20} color="#94a3b8" style={{ marginLeft: 6 }} />
                </Touch>
                <View style={styles.svcFoot}>
                  <Icon name="clock" size={15} color={on ? colors.green : colors.muted} style={{ marginRight: 6 }} />
                  <Text style={[styles.svcFootTxt, on && { color: colors.green, fontWeight: '700' }]}>
                    {on ? `Automático · ${dueLabel()}` : 'Pago automático'}
                  </Text>
                  {saving === s.id ? <ActivityIndicator color={colors.primary} /> : (
                    <Switch value={on} onValueChange={() => toggleAutopay(s)}
                      trackColor={{ true: colors.green, false: '#cbd5e1' }} thumbColor="#fff"
                      accessibilityLabel={`Pago automático de ${s.name}`} />
                  )}
                </View>
              </View>
            </FadeIn>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  svcCard: { backgroundColor: '#fff', borderRadius: 16, marginBottom: 10, overflow: 'hidden' },
  svc: { flexDirection: 'row', alignItems: 'center', padding: 14 },
  svcFoot: { flexDirection: 'row', alignItems: 'center', borderTopWidth: 1, borderTopColor: colors.border, paddingHorizontal: 14, paddingVertical: 6, minHeight: 44 },
  svcFootTxt: { flex: 1, fontSize: 13, color: colors.muted },
  listHint: { fontSize: 12, color: colors.muted, marginBottom: 10, lineHeight: 17 },
  autoRow: { flexDirection: 'row', alignItems: 'center' },
  autoIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: '#f1f5f9', alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  autoTitle: { fontSize: 15, fontWeight: '700', color: colors.text },
  autoSub: { fontSize: 12, color: colors.muted, marginTop: 2 },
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
