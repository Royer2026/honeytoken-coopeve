import React, { useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors, shadow, shadowSoft, touchMin } from '../theme';
import Touch from '../components/Touch';
import Icon from '../components/Icon';
import ScreenHeader from '../components/ScreenHeader';
import { FadeIn, PopIn } from '../components/Motion';
import { formatMoney, receiptStamp, refNumber } from '../utils';
import { notify, toast } from '../notify';

// Pago Móvil Coopeve: enviar dinero a un número de celular o cobrar con QR.
const CONTACTS = [
  { name: 'María González', phone: '6234-5678', color: '#f472b6' },
  { name: 'Luis Pérez', phone: '6987-1122', color: '#60a5fa' },
  { name: 'Ana Castillo', phone: '6555-0193', color: '#f59e0b' },
  { name: 'Carlos Ríos', phone: '6741-8820', color: '#34d399' },
  { name: 'Sofía Herrera', phone: '6302-4471', color: '#a78bfa' },
];
const QUICK_AMOUNTS = [5, 10, 20, 50];
const DAILY_LIMIT = 500;

const initials = (n) => n.split(' ').map((p) => p[0]).slice(0, 2).join('');

// Código QR decorativo (dibujado con cuadritos, fijo para cada cliente).
function FakeQR({ seedText, size = 200 }) {
  const N = 25;
  const cells = useMemo(() => {
    let x = [...seedText].reduce((a, c) => a + c.charCodeAt(0), 7);
    const rnd = () => { x = (x * 9301 + 49297) % 233280; return x / 233280; };
    const finder = (r, c) => {
      const inBox = (r0, c0) => r >= r0 && r < r0 + 7 && c >= c0 && c < c0 + 7;
      const box = [[0, 0], [0, N - 7], [N - 7, 0]].find(([r0, c0]) => inBox(r0, c0));
      if (!box) return null;
      const rr = r - box[0]; const cc = c - box[1];
      return rr === 0 || rr === 6 || cc === 0 || cc === 6 || (rr >= 2 && rr <= 4 && cc >= 2 && cc <= 4);
    };
    return Array.from({ length: N * N }, (_, i) => {
      const r = Math.floor(i / N); const c = i % N;
      const f = finder(r, c);
      return f === null ? rnd() > 0.52 : f;
    });
  }, [seedText]);
  const cell = size / N;
  return (
    <View style={{ width: size, height: size, flexDirection: 'row', flexWrap: 'wrap' }} accessibilityLabel="Código QR de cobro">
      {cells.map((on, i) => (
        <View key={i} style={{ width: cell, height: cell, backgroundColor: on ? '#0f172a' : '#fff' }} />
      ))}
    </View>
  );
}

export default function PagoMovilScreen({ profile, goBack, navigate, onTx }) {
  const [mode, setMode] = useState('send'); // send | receive
  const [step, setStep] = useState('form'); // form | confirm | sending | done
  const [phone, setPhone] = useState('');
  const [contact, setContact] = useState(null);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [receipt, setReceipt] = useState(null);

  const from = profile.accounts[0];
  const amountNum = parseFloat(amount.replace(',', '.')) || 0;
  const cleanPhone = phone.replace(/\D/g, '');
  const prettyPhone = cleanPhone.length > 4 ? `${cleanPhone.slice(0, 4)}-${cleanPhone.slice(4, 8)}` : cleanPhone;

  const pick = (c) => { setContact(c); setPhone(c.phone.replace('-', '')); };
  const onPhone = (t) => { setContact(null); setPhone(t.replace(/\D/g, '').slice(0, 8)); };

  const next = () => {
    if (!/^6\d{7}$/.test(cleanPhone)) {
      notify('Número inválido', 'Escriba un celular de Panamá de 8 dígitos que empiece con 6 (ej. 6234-5678).');
      return;
    }
    if (amountNum <= 0) { notify('Monto requerido', 'Indique cuánto desea enviar.'); return; }
    if (amountNum > DAILY_LIMIT) { notify('Límite diario', `Por Pago Móvil puede enviar hasta ${formatMoney(DAILY_LIMIT)} al día.`); return; }
    if (amountNum > from.balance) { notify('Fondos insuficientes', 'El monto supera el saldo disponible.'); return; }
    setStep('confirm');
  };

  const send = () => {
    setStep('sending');
    setTimeout(() => {
      onTx && onTx({ amount: amountNum, desc: `Pago Móvil a ${toName}`.slice(0, 120), category: 'Pago Móvil' });
      setReceipt({ ref: refNumber(), stamp: receiptStamp() });
      setStep('done');
    }, 1500);
  };

  const reset = () => { setStep('form'); setPhone(''); setContact(null); setAmount(''); setNote(''); };
  const toName = contact ? contact.name : `+507 ${prettyPhone}`;

  // ---------- Pantalla de éxito ----------
  if (step === 'done') {
    return (
      <View style={[styles.flex, { backgroundColor: '#0369a1' }]}>
        <ScrollView contentContainerStyle={styles.doneWrap}>
          <PopIn style={styles.doneCheck}><Icon name="check" size={46} color="#0369a1" /></PopIn>
          <FadeIn delay={200} style={{ alignItems: 'center' }}>
            <Text style={styles.doneTitle}>¡Enviado!</Text>
            <Text style={styles.doneAmount}>{formatMoney(amountNum)}</Text>
            <Text style={styles.doneTo}>a {toName}</Text>
          </FadeIn>
          <FadeIn delay={320} style={styles.doneCard}>
            {[
              ['Celular', `+507 ${prettyPhone}`],
              ['Desde', `${from.type} ${from.number.slice(-4)}`],
              ['Concepto', note || 'Pago Móvil'],
              ['Referencia', receipt.ref],
              ['Fecha', receipt.stamp],
            ].map(([k, v]) => (
              <View key={k} style={styles.doneRow}><Text style={styles.doneK}>{k}</Text><Text style={styles.doneV}>{v}</Text></View>
            ))}
          </FadeIn>
          <FadeIn delay={420} style={{ alignSelf: 'stretch' }}>
            <Touch style={styles.whiteBtn} onPress={() => toast('Comprobante compartido.', 'share')} hitSlop={0}>
              <Text style={styles.whiteBtnTxt}>Compartir comprobante</Text>
            </Touch>
            <Touch style={styles.ghostBtn} onPress={reset} hitSlop={0}>
              <Text style={styles.ghostBtnTxt}>Enviar otro</Text>
            </Touch>
            <Touch style={styles.ghostBtn} onPress={() => navigate('home')} hitSlop={0}>
              <Text style={styles.ghostBtnTxt}>Ir a Inicio</Text>
            </Touch>
          </FadeIn>
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={[styles.flex, { backgroundColor: colors.bg }]}>
      <ScreenHeader
        title="Pago Móvil"
        sub="Envía y cobra con solo un número de celular"
        bg="#0369a1"
        onBack={step === 'confirm' ? () => setStep('form') : goBack}
        onHome={() => navigate('home')}
      >
        <View style={styles.segment}>
          {[['send', 'Enviar'], ['receive', 'Cobrar']].map(([id, label]) => (
            <Touch key={id} onPress={() => { setMode(id); setStep('form'); }} hitSlop={0}
              style={[styles.segBtn, mode === id && styles.segOn]} accessibilityState={{ selected: mode === id }}>
              <Text style={[styles.segTxt, mode === id && styles.segTxtOn]}>{label}</Text>
            </Touch>
          ))}
        </View>
      </ScreenHeader>

      {mode === 'receive' ? (
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40, alignItems: 'center' }}>
          <PopIn style={[styles.qrCard, shadow]}>
            <Text style={styles.qrTitle}>Escanea para pagarme</Text>
            <View style={styles.qrFrame}><FakeQR seedText={profile.fullName} size={200} /></View>
            <Text style={styles.qrName}>{profile.fullName}</Text>
            <Text style={styles.qrPhone}>+507 6•••-••48 · {from.type}</Text>
          </PopIn>
          <FadeIn delay={120} style={{ alignSelf: 'stretch' }}>
            <Touch style={styles.primaryBtn} onPress={() => toast('Enlace de cobro copiado.', 'copy')} hitSlop={0}>
              <Text style={styles.primaryTxt}>Compartir enlace de cobro</Text>
            </Touch>
            <Text style={styles.hint}>Quien escanee el código podrá enviarte dinero desde cualquier banco afiliado.</Text>
          </FadeIn>
        </ScrollView>
      ) : step === 'confirm' || step === 'sending' ? (
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
          <FadeIn style={[styles.confirmCard, shadow]}>
            <View style={[styles.bigAvatar, { backgroundColor: contact ? contact.color : '#94a3b8' }]}>
              <Text style={styles.bigAvatarTxt}>{contact ? initials(contact.name) : '#'}</Text>
            </View>
            <Text style={styles.confirmTo}>{toName}</Text>
            <Text style={styles.confirmPhone}>+507 {prettyPhone}</Text>
            <Text style={styles.confirmAmount}>{formatMoney(amountNum)}</Text>
            {!!note && <Text style={styles.confirmNote}>“{note}”</Text>}
            <Text style={styles.confirmFrom}>Desde {from.type} ••{from.number.slice(-4)} · Sin comisión</Text>
          </FadeIn>
          <Touch style={[styles.primaryBtn, { backgroundColor: '#0369a1' }]} onPress={send} disabled={step === 'sending'} hitSlop={0}>
            {step === 'sending' ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryTxt}>Enviar {formatMoney(amountNum)}</Text>}
          </Touch>
        </ScrollView>
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
          <Text style={styles.label}>Contactos frecuentes</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14, paddingVertical: 4 }}>
            {CONTACTS.map((c, i) => (
              <FadeIn key={c.phone} delay={i * 60}>
                <Touch onPress={() => pick(c)} style={styles.contact} accessibilityLabel={`Enviar a ${c.name}`} hitSlop={0}>
                  <View style={[styles.avatar, { backgroundColor: c.color }, contact?.phone === c.phone && styles.avatarOn]}>
                    <Text style={styles.avatarTxt}>{initials(c.name)}</Text>
                  </View>
                  <Text style={styles.contactName} numberOfLines={1}>{c.name.split(' ')[0]}</Text>
                </Touch>
              </FadeIn>
            ))}
          </ScrollView>

          <Text style={styles.label}>Número de celular</Text>
          <View style={styles.phoneBox}>
            <Text style={styles.prefix}>🇵🇦 +507</Text>
            <TextInput style={styles.phoneInput} value={prettyPhone} onChangeText={onPhone}
              placeholder="6234-5678" placeholderTextColor={colors.placeholder} keyboardType="phone-pad"
              inputMode="tel" accessibilityLabel="Número de celular" />
          </View>
          {contact && <Text style={styles.contactHint}>✓ {contact.name}</Text>}

          <Text style={styles.label}>Monto</Text>
          <View style={styles.amountBox}>
            <Text style={styles.currency}>B/.</Text>
            <TextInput style={styles.amountInput} value={amount}
              onChangeText={(t) => setAmount(t.replace(/[^\d.,]/g, ''))}
              placeholder="0.00" placeholderTextColor="#cbd5e1" keyboardType="decimal-pad" inputMode="decimal"
              accessibilityLabel="Monto a enviar" />
          </View>
          <View style={styles.quickRow}>
            {QUICK_AMOUNTS.map((q) => (
              <Touch key={q} onPress={() => setAmount(String(q))} style={[styles.quickChip, amountNum === q && styles.quickOn]} hitSlop={0}>
                <Text style={[styles.quickTxt, amountNum === q && { color: '#fff' }]}>B/.{q}</Text>
              </Touch>
            ))}
          </View>

          <Text style={styles.label}>Concepto (opcional)</Text>
          <TextInput style={styles.input} value={note} onChangeText={setNote} maxLength={40}
            placeholder="Ej: Almuerzo" placeholderTextColor={colors.placeholder} />

          <Text style={styles.limit}>Disponible: {formatMoney(from.balance)} · Límite diario {formatMoney(DAILY_LIMIT)}</Text>
          <Touch style={[styles.primaryBtn, { backgroundColor: '#0369a1' }]} onPress={next} hitSlop={0}>
            <Text style={styles.primaryTxt}>Continuar</Text>
          </Touch>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  segment: { flexDirection: 'row', backgroundColor: 'rgba(0,0,0,0.2)', borderRadius: 14, padding: 4, marginTop: 14 },
  segBtn: { flex: 1, minHeight: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 11 },
  segOn: { backgroundColor: '#fff' },
  segTxt: { color: '#e0f2fe', fontWeight: '700', fontSize: 14 },
  segTxtOn: { color: '#0369a1' },
  label: { fontSize: 13, color: colors.muted, fontWeight: '700', marginTop: 16, marginBottom: 8 },
  contact: { alignItems: 'center', width: 62 },
  avatar: { width: 54, height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center' },
  avatarOn: { borderWidth: 3, borderColor: '#0369a1' },
  avatarTxt: { color: '#fff', fontWeight: '800', fontSize: 17 },
  contactName: { fontSize: 12, color: colors.text, marginTop: 5 },
  phoneBox: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 14, borderWidth: 1, borderColor: colors.border },
  prefix: { paddingHorizontal: 12, fontSize: 15, fontWeight: '700', color: colors.text, borderRightWidth: 1, borderRightColor: colors.border, paddingVertical: 14 },
  phoneInput: { flex: 1, padding: 14, fontSize: 17, fontWeight: '600', color: colors.text, letterSpacing: 1 },
  contactHint: { color: '#0369a1', fontSize: 12, fontWeight: '700', marginTop: 6 },
  amountBox: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff', borderRadius: 16, paddingVertical: 10, ...shadowSoft },
  currency: { fontSize: 26, fontWeight: '800', color: colors.muted, marginRight: 4 },
  amountInput: { fontSize: 38, fontWeight: '800', color: colors.text, minWidth: 120, textAlign: 'center' },
  quickRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  quickChip: { flex: 1, minHeight: 38, borderRadius: 19, backgroundColor: '#e0f2fe', alignItems: 'center', justifyContent: 'center' },
  quickOn: { backgroundColor: '#0369a1' },
  quickTxt: { color: '#0369a1', fontWeight: '700', fontSize: 13 },
  input: { backgroundColor: '#fff', borderRadius: 14, borderWidth: 1, borderColor: colors.border, padding: 14, fontSize: 15, color: colors.text },
  limit: { fontSize: 12, color: colors.muted, marginTop: 14, textAlign: 'center' },
  primaryBtn: { backgroundColor: colors.primary, minHeight: touchMin + 8, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginTop: 14 },
  primaryTxt: { color: '#fff', fontSize: 16, fontWeight: '800' },
  hint: { fontSize: 12, color: colors.muted, textAlign: 'center', marginTop: 10, lineHeight: 18 },
  qrCard: { backgroundColor: '#fff', borderRadius: 24, padding: 22, alignItems: 'center', alignSelf: 'stretch' },
  qrTitle: { fontSize: 16, fontWeight: '800', color: colors.text, marginBottom: 14 },
  qrFrame: { padding: 12, borderRadius: 16, borderWidth: 3, borderColor: '#0369a1' },
  qrName: { fontSize: 16, fontWeight: '800', color: colors.text, marginTop: 14 },
  qrPhone: { fontSize: 13, color: colors.muted, marginTop: 2 },
  confirmCard: { backgroundColor: '#fff', borderRadius: 22, padding: 24, alignItems: 'center' },
  bigAvatar: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center' },
  bigAvatarTxt: { color: '#fff', fontSize: 26, fontWeight: '800' },
  confirmTo: { fontSize: 18, fontWeight: '800', color: colors.text, marginTop: 12 },
  confirmPhone: { fontSize: 13, color: colors.muted, marginTop: 2 },
  confirmAmount: { fontSize: 38, fontWeight: '800', color: '#0369a1', marginTop: 14 },
  confirmNote: { fontSize: 14, color: colors.text, fontStyle: 'italic', marginTop: 4 },
  confirmFrom: { fontSize: 12, color: colors.muted, marginTop: 12 },
  doneWrap: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 24, paddingTop: 60 },
  doneCheck: { width: 92, height: 92, borderRadius: 46, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  doneTitle: { color: '#fff', fontSize: 26, fontWeight: '800', marginTop: 16 },
  doneAmount: { color: '#fff', fontSize: 40, fontWeight: '800', marginTop: 4 },
  doneTo: { color: '#e0f2fe', fontSize: 15, marginTop: 2 },
  doneCard: { backgroundColor: 'rgba(255,255,255,0.12)', borderRadius: 18, padding: 16, marginTop: 20, alignSelf: 'stretch' },
  doneRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6 },
  doneK: { color: '#bae6fd', fontSize: 13 },
  doneV: { color: '#fff', fontSize: 13, fontWeight: '700', flexShrink: 1, textAlign: 'right', marginLeft: 10 },
  whiteBtn: { backgroundColor: '#fff', minHeight: touchMin + 8, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginTop: 20 },
  whiteBtnTxt: { color: '#0369a1', fontSize: 16, fontWeight: '800' },
  ghostBtn: { minHeight: touchMin + 4, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  ghostBtnTxt: { color: '#fff', fontSize: 15, fontWeight: '700' },
});
