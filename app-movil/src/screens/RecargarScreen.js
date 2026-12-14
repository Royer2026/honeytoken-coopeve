import React, { useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors, shadow, touchMin } from '../theme';
import Touch from '../components/Touch';
import Icon from '../components/Icon';
import ScreenHeader from '../components/ScreenHeader';
import { FadeIn } from '../components/Motion';
import { formatMoney } from '../utils';
import { shortAccount } from '../bankData';
import { useResponsive } from '../useResponsive';

// Orígenes de recarga (simulación). "bank" por transferencia desde otro banco,
// "card" con una tarjeta de otro banco, "cash" depósito en efectivo en sucursal.
const SOURCES = [
  { id: 'bank', label: 'Otro banco (ACH)', icon: 'bank' },
  { id: 'card', label: 'Tarjeta de otro banco', icon: 'card' },
  { id: 'cash', label: 'Efectivo en sucursal', icon: 'cash' },
];
const QUICK = [25, 50, 100, 200];

export default function RecargarScreen({ profile, goBack, navigate, onDeposit }) {
  const rsp = useResponsive();
  // Solo cuentas en balboas que no estén restringidas (p. ej. aportaciones).
  const dests = (profile.accounts || []).filter((a) => (a.currency || 'PAB') === 'PAB' && !a.restricted);
  const [accId, setAccId] = useState((dests[0] || {}).id);
  const [source, setSource] = useState('bank');
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null); // { amount, acc }

  const acc = dests.find((a) => a.id === accId) || dests[0];
  const src = SOURCES.find((s) => s.id === source);
  const num = Math.round((parseFloat(String(amount).replace(',', '.')) || 0) * 100) / 100;
  const valid = acc && num >= 1 && num <= 10000;

  const confirm = async () => {
    if (!valid || busy) return;
    setBusy(true);
    const ok = await onDeposit({ amount: num, account: acc.id, source: src.label, desc: `Recarga desde ${src.label}` });
    setBusy(false);
    if (ok !== false) setDone({ amount: num, acc: acc.id });
  };

  const contentStyle = rsp.isDesktop
    ? { padding: 24, paddingBottom: 48, maxWidth: 640, width: '100%', alignSelf: 'center' }
    : { padding: 16, paddingBottom: 40 };

  // --- Pantalla de confirmación ---
  if (done) {
    const accNow = (profile.accounts || []).find((a) => a.id === done.acc) || acc;
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <ScreenHeader title="Recarga realizada" onBack={goBack} onHome={() => navigate('home')} />
        <ScrollView contentContainerStyle={contentStyle}>
          <FadeIn style={[styles.okCard, shadow]}>
            <View style={styles.okIcon}><Icon name="check" size={34} color="#fff" /></View>
            <Text style={styles.okAmount}>+{formatMoney(done.amount)}</Text>
            <Text style={styles.okSub}>Se acreditó a {shortAccount(accNow)}</Text>
            <View style={styles.okRow}>
              <Text style={styles.okRowLabel}>Nuevo saldo</Text>
              <Text style={styles.okRowValue}>{formatMoney(accNow.balance)}</Text>
            </View>
          </FadeIn>
          <Touch style={styles.btn} onPress={() => navigate('home')} hitSlop={0}>
            <Text style={styles.btnTxt}>Ir a Inicio</Text>
          </Touch>
          <Touch style={[styles.btn, styles.btnGhost]} onPress={() => { setDone(null); setAmount(''); }} hitSlop={0}>
            <Text style={[styles.btnTxt, { color: colors.primary }]}>Hacer otra recarga</Text>
          </Touch>
        </ScrollView>
      </View>
    );
  }

  // --- Formulario ---
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScreenHeader title="Recargar saldo" sub="Añade fondos a tu cuenta" onBack={goBack} onHome={() => navigate('home')} />
      <ScrollView contentContainerStyle={contentStyle} keyboardShouldPersistTaps="handled">
        <View style={styles.sim}>
          <Icon name="shield" size={16} color={colors.primary} style={{ marginTop: 1 }} />
          <Text style={styles.simTxt}>Esta recarga es una <Text style={{ fontWeight: '700', color: colors.text }}>simulación de demostración</Text>. No mueve dinero real.</Text>
        </View>

        <Text style={styles.label}>¿A qué cuenta?</Text>
        <FadeIn style={[styles.box, shadow]}>
          {dests.map((a, i) => {
            const on = a.id === accId;
            return (
              <Touch key={a.id} style={[styles.opt, i > 0 && styles.optSep]} onPress={() => setAccId(a.id)} accessibilityLabel={a.type} hitSlop={0}>
                <Icon name="coop" size={20} color={colors.primary} />
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text style={styles.optTitle}>{a.type}</Text>
                  <Text style={styles.optDesc}>{shortAccount(a)} · {formatMoney(a.balance)}</Text>
                </View>
                <View style={[styles.radio, on && styles.radioOn]}>{on && <View style={styles.radioDot} />}</View>
              </Touch>
            );
          })}
        </FadeIn>

        <Text style={styles.label}>¿Desde dónde?</Text>
        <FadeIn delay={60} style={[styles.box, shadow]}>
          {SOURCES.map((s, i) => {
            const on = s.id === source;
            return (
              <Touch key={s.id} style={[styles.opt, i > 0 && styles.optSep]} onPress={() => setSource(s.id)} accessibilityLabel={s.label} hitSlop={0}>
                <Icon name={s.icon} size={20} color={colors.primary} />
                <Text style={[styles.optTitle, { flex: 1, marginLeft: 12 }]}>{s.label}</Text>
                <View style={[styles.radio, on && styles.radioOn]}>{on && <View style={styles.radioDot} />}</View>
              </Touch>
            );
          })}
        </FadeIn>

        <Text style={styles.label}>Monto</Text>
        <FadeIn delay={120} style={[styles.box, shadow]}>
          <View style={styles.amountRow}>
            <Text style={styles.currency}>B/.</Text>
            <TextInput
              style={styles.amountInput}
              value={amount}
              onChangeText={(t) => setAmount(t.replace(/[^0-9.,]/g, ''))}
              keyboardType="decimal-pad"
              inputMode="decimal"
              placeholder="0.00"
              placeholderTextColor={colors.placeholder}
              accessibilityLabel="Monto a recargar"
            />
          </View>
          <View style={styles.chips}>
            {QUICK.map((q) => (
              <Touch key={q} style={styles.chip} onPress={() => setAmount(String(q))} accessibilityLabel={`B/.${q}`} hitSlop={0}>
                <Text style={styles.chipTxt}>B/.{q}</Text>
              </Touch>
            ))}
          </View>
          <Text style={styles.hint}>Monto entre B/.1.00 y B/.10,000.00 por recarga.</Text>
        </FadeIn>

        <Touch style={[styles.btn, !valid && styles.btnOff]} onPress={confirm} disabled={!valid || busy} hitSlop={0}>
          {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnTxt}>Recargar {num >= 1 ? formatMoney(num) : ''}</Text>}
        </Touch>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  sim: { flexDirection: 'row', gap: 10, backgroundColor: colors.softTint, borderRadius: 14, padding: 14 },
  simTxt: { flex: 1, fontSize: 12.5, color: colors.muted, lineHeight: 18 },
  label: { fontSize: 14, fontWeight: '700', color: colors.muted, marginTop: 18, marginBottom: 8, marginLeft: 4 },
  box: { backgroundColor: '#fff', borderRadius: 18, padding: 6 },
  opt: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, paddingHorizontal: 12, minHeight: touchMin + 8 },
  optSep: { borderTopWidth: 1, borderTopColor: colors.border },
  optTitle: { fontSize: 15, fontWeight: '600', color: colors.text },
  optDesc: { fontSize: 12.5, color: colors.muted, marginTop: 2 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: colors.primary },
  radioDot: { width: 11, height: 11, borderRadius: 6, backgroundColor: colors.primary },
  amountRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingTop: 12 },
  currency: { fontSize: 26, fontWeight: '800', color: colors.muted, marginRight: 8 },
  amountInput: { flex: 1, fontSize: 34, fontWeight: '800', color: colors.text, padding: 0 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 12, paddingTop: 14 },
  chip: { backgroundColor: colors.softTint, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 8 },
  chipTxt: { fontSize: 14, fontWeight: '700', color: colors.primary },
  hint: { fontSize: 12, color: colors.muted, padding: 12 },
  btn: { backgroundColor: colors.primary, minHeight: touchMin + 8, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginTop: 20 },
  btnOff: { backgroundColor: '#9db9ac' },
  btnGhost: { backgroundColor: colors.softTint, marginTop: 10 },
  btnTxt: { color: '#fff', fontSize: 16, fontWeight: '800' },
  okCard: { backgroundColor: '#fff', borderRadius: 20, padding: 24, alignItems: 'center' },
  okIcon: { width: 64, height: 64, borderRadius: 32, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  okAmount: { fontSize: 38, fontWeight: '800', color: colors.primary, marginTop: 14 },
  okSub: { fontSize: 14, color: colors.muted, marginTop: 4, textAlign: 'center' },
  okRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', alignSelf: 'stretch', marginTop: 20, paddingTop: 16, borderTopWidth: 1, borderTopColor: colors.border },
  okRowLabel: { fontSize: 14, color: colors.muted },
  okRowValue: { fontSize: 18, fontWeight: '800', color: colors.text },
});
