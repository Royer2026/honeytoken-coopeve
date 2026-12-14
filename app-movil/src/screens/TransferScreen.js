import React, { useState } from 'react';
import {
  StyleSheet, Text, View, TextInput, ScrollView, ActivityIndicator,
} from 'react-native';
import { colors, shadow, touchMin } from '../theme';
import Touch from '../components/Touch';
import Icon from '../components/Icon';
import { FadeIn, PopIn } from '../components/Motion';
import { Blobs } from '../components/Decor';
import { centsInput, formatMoney, receiptStamp, refNumber } from '../utils';
import { notify } from '../notify';
import { sendOtp, verifyOtp } from '../api';
import { shareReceipt } from '../share';

const BENEFICIARIES = [
  { id: 'b1', name: 'Maria Gonzalez', acc: '04-01-0000-884521' },
  { id: 'b2', name: 'Luis Perez', acc: '04-01-0000-227740' },
  { id: 'b3', name: 'Comercial Delta S.A.', acc: '04-02-0000-119833' },
];

export default function TransferScreen({ profile, goBack, onTx }) {
  const from = profile.accounts[0];
  const [to, setTo] = useState('');
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [detail, setDetail] = useState('');
  const [step, setStep] = useState('form'); // form | review | processing | done
  const [receipt, setReceipt] = useState(null);
  const [otp, setOtp] = useState('');
  const [otpInfo, setOtpInfo] = useState(null);   // { sent, masked, demo_code } del servidor
  const [otpState, setOtpState] = useState('idle'); // idle | sending | ready | error
  const [checking, setChecking] = useState(false);

  // Pide al servidor un codigo nuevo y lo envia al correo registrado del cliente.
  const requestOtp = async () => {
    setOtpState('sending');
    setOtp('');
    try {
      const info = await sendOtp(profile.email);
      setOtpInfo(info);
      setOtpState('ready');
    } catch (e) {
      setOtpInfo(null);
      setOtpState('error');
      notify('Código de seguridad', e.message);
    }
  };

  const amountNum = parseFloat(amount) || 0;

  const goReview = () => {
    if (!to || !amount) {
      notify('Datos incompletos', 'Ingrese la cuenta destino y el monto.');
      return;
    }
    if (amountNum <= 0) {
      notify('Monto inválido', 'Ingrese un monto mayor a cero.');
      return;
    }
    if (amountNum > from.balance) {
      notify('Fondos insuficientes', 'El monto supera el saldo disponible de la cuenta.');
      return;
    }
    setStep('review');
    requestOtp();
  };

  const confirm = async () => {
    if (!/^\d{6}$/.test(otp)) {
      notify('Código requerido', 'Ingrese el código de 6 dígitos que enviamos a su correo.');
      return;
    }
    setChecking(true);
    let result;
    try {
      result = await verifyOtp(profile.email, otp);
    } catch (e) {
      setChecking(false);
      notify('Código de seguridad', 'No se pudo verificar el código. Intente de nuevo.');
      return;
    }
    setChecking(false);
    if (!result.valid) {
      const msg = {
        expired: 'El código venció o ya fue usado. Pulse "Reenviar código" para recibir uno nuevo.',
        blocked: 'Demasiados intentos fallidos. Solicite un código nuevo.',
      }[result.reason] || 'El código es incorrecto. Revise el correo e intente de nuevo.';
      notify('Código inválido', msg);
      return;
    }
    setStep('processing');
    setTimeout(() => {
      onTx && onTx({ amount: amountNum, desc: `Transferencia a ${name || to}`.slice(0, 120), category: 'Transferencia' });
      setReceipt({ ref: refNumber(), stamp: receiptStamp() });
      setStep('done');
    }, 1800);
  };

  const pickBeneficiary = (b) => { setTo(b.acc); setName(b.name); };

  // ---- Pantalla de comprobante ----
  if (step === 'done' && receipt) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <View style={styles.header}>
          <Blobs variant="header" />
          <Text style={styles.title}>Comprobante</Text>
        </View>
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
          <View style={[styles.card, shadow, { alignItems: 'center' }]}>
            <PopIn style={styles.okCircle}><Icon name="check" size={38} color={colors.green} /></PopIn>
            <Text style={styles.okTitle}>Transferencia exitosa</Text>
            <Text style={styles.okAmount}>{formatMoney(amountNum, from.currency)}</Text>

            <View style={styles.receiptBox}>
              <Receipt label="Para" value={name || 'Cuenta destino'} />
              <Receipt label="Cuenta" value={to} />
              <Receipt label="Desde" value={from.type} />
              {detail ? <Receipt label="Detalle" value={detail} /> : null}
              <Receipt label="Referencia" value={receipt.ref} />
              <Receipt label="Fecha" value={receipt.stamp} last />
            </View>

            <Touch
              style={[styles.button, { alignSelf: 'stretch' }]}
              pressedStyle={{ backgroundColor: colors.primaryDark }}
              onPress={() => shareReceipt({
                title: 'Transferencia exitosa',
                amount: formatMoney(amountNum, from.currency),
                subtitle: `a ${name || 'Cuenta destino'}`,
                color: colors.primary,
                fileName: `comprobante-${receipt.ref}`,
                rows: [
                  ['Para', name || 'Cuenta destino'],
                  ['Cuenta', to],
                  ['Desde', from.type],
                  ...(detail ? [['Detalle', detail]] : []),
                  ['Referencia', receipt.ref],
                  ['Fecha', receipt.stamp],
                ],
              })}
              hitSlop={0}
            >
              <Text style={styles.buttonText}>Compartir comprobante</Text>
            </Touch>
            <Touch style={[styles.ghost, { alignSelf: 'stretch' }]} onPress={goBack} hitSlop={0}>
              <Text style={styles.ghostTxt}>Finalizar</Text>
            </Touch>
          </View>
        </ScrollView>
      </View>
    );
  }

  // ---- Pantalla de revision/confirmacion ----
  if (step === 'review' || step === 'processing') {
    const busy = step === 'processing';
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <View style={styles.header}>
          <Blobs variant="header" />
          {!busy && (
            <Touch onPress={() => setStep('form')} style={styles.back} accessibilityLabel="Volver">
              <Icon name="chevronLeft" size={22} color={colors.onPrimarySoft} style={{ marginRight: 4 }} />
              <Text style={styles.backTxt}>Volver</Text>
            </Touch>
          )}
          <Text style={styles.title}>Confirmar transferencia</Text>
        </View>
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
          <View style={[styles.card, shadow]}>
            <Text style={styles.reviewAmount}>{formatMoney(amountNum, from.currency)}</Text>
            <Text style={styles.reviewSub}>Monto a transferir</Text>
            <View style={styles.receiptBox}>
              <Receipt label="Para" value={name || 'Cuenta destino'} />
              <Receipt label="Cuenta destino" value={to} />
              <Receipt label="Cuenta origen" value={from.type} />
              <Receipt label="Saldo disponible" value={formatMoney(from.balance, from.currency)} />
              {detail ? <Receipt label="Detalle" value={detail} last /> : null}
            </View>

            {/* Codigo de seguridad (OTP) simulado */}
            <View style={styles.otpBox}>
              <Text style={styles.otpTitle}>Código de seguridad</Text>
              {otpState === 'sending' && (
                <View style={styles.otpRow}>
                  <ActivityIndicator color={colors.primary} size="small" />
                  <Text style={[styles.otpSub, { marginTop: 0, marginLeft: 8 }]}>Enviando código a su correo…</Text>
                </View>
              )}
              {otpState === 'ready' && otpInfo?.sent && (
                <Text style={styles.otpSub}>
                  Enviamos un código de 6 dígitos a {otpInfo.masked}. Vence en 5 minutos. Revise también la carpeta de spam.
                </Text>
              )}
              {otpState === 'ready' && !otpInfo?.sent && otpInfo?.demo_code && (
                <View style={styles.demoBox}>
                  <Text style={styles.demoTxt}>
                    {otpInfo.masked
                      ? `No pudimos enviar el correo a ${otpInfo.masked}.`
                      : 'Esta cuenta no tiene un correo registrado.'}
                    {' '}Código de demostración:
                  </Text>
                  <Text style={styles.demoCode} selectable>{otpInfo.demo_code}</Text>
                </View>
              )}
              {otpState === 'error' && (
                <Text style={[styles.otpSub, { color: colors.red }]}>No se pudo enviar el código. Pulse "Reenviar código".</Text>
              )}
              <TextInput
                style={styles.otpInput}
                value={otp}
                onChangeText={(t) => setOtp(t.replace(/\D/g, '').slice(0, 6))}
                placeholder="••••••"
                placeholderTextColor={colors.placeholder}
                keyboardType="number-pad"
                inputMode="numeric"
                editable={!busy}
                autoComplete="one-time-code"
                textContentType="oneTimeCode"
                accessibilityLabel="Código de seguridad de 6 dígitos"
              />
              <Touch
                accessibilityRole="link"
                style={styles.resend}
                disabled={busy}
                onPress={requestOtp}
              >
                <Text style={styles.resendTxt}>Reenviar código</Text>
              </Touch>
            </View>

            <Text style={styles.warn}>Revise los datos. Esta operación no se puede revertir.</Text>

            <Touch
              style={[styles.button, busy && { opacity: 0.8 }]}
              pressedStyle={{ backgroundColor: colors.primaryDark }}
              onPress={confirm}
              disabled={busy || checking || otpState === 'sending'}
              accessibilityState={{ busy: busy || checking }}
              hitSlop={0}
            >
              {busy || checking
                ? <ActivityIndicator color="#fff" />
                : <Text style={styles.buttonText}>Confirmar transferencia</Text>}
            </Touch>
            {busy && <Text style={styles.processing} accessibilityLiveRegion="polite">Procesando operación segura...</Text>}
          </View>
        </ScrollView>
      </View>
    );
  }

  // ---- Formulario ----
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={styles.header}>
          <Blobs variant="header" />
        <Touch onPress={goBack} style={styles.back} accessibilityLabel="Volver">
          <Icon name="chevronLeft" size={22} color={colors.onPrimarySoft} style={{ marginRight: 4 }} />
          <Text style={styles.backTxt}>Volver</Text>
        </Touch>
        <Text style={styles.title}>Transferir</Text>
      </View>

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <Text style={styles.benefTitle}>Beneficiarios frecuentes</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 6 }}>
          {BENEFICIARIES.map((b) => (
            <Touch
              key={b.id}
              style={styles.benef}
              onPress={() => pickBeneficiary(b)}
              accessibilityLabel={`Elegir beneficiario ${b.name}`}
              hitSlop={0}
            >
              <View style={[styles.benefAvatar, to === b.acc && styles.benefAvatarOn]}>
                <Text style={styles.benefInitial}>{b.name.charAt(0)}</Text>
              </View>
              <Text style={styles.benefName} numberOfLines={1}>{b.name.split(' ')[0]}</Text>
            </Touch>
          ))}
        </ScrollView>

        <View style={[styles.card, shadow]}>
          <Text style={styles.label}>Cuenta origen</Text>
          <View style={styles.fromBox}>
            <Text style={styles.fromType}>{from.type}</Text>
            <Text style={styles.fromBal}>{formatMoney(from.balance, from.currency)}</Text>
          </View>

          <Text style={styles.label}>Beneficiario</Text>
          <TextInput
            style={styles.input}
            placeholder="Nombre del beneficiario"
            accessibilityLabel="Beneficiario"
            value={name}
            onChangeText={setName}
            placeholderTextColor={colors.placeholder}
          />

          <Text style={styles.label}>Cuenta destino</Text>
          <TextInput
            style={styles.input}
            placeholder="04-01-0000-000000"
            accessibilityLabel="Cuenta destino"
            value={to}
            onChangeText={setTo}
            placeholderTextColor={colors.placeholder}
          />

          <Text style={styles.label}>Monto</Text>
          <TextInput
            style={styles.input}
            placeholder="0.00"
            accessibilityLabel="Monto"
            keyboardType="number-pad"
            inputMode="numeric"
            value={amount}
            onChangeText={(t) => setAmount(centsInput(t))}
            placeholderTextColor={colors.placeholder}
          />

          <Text style={styles.label}>Detalle (opcional)</Text>
          <TextInput
            style={styles.input}
            placeholder="Ej: Pago de alquiler"
            accessibilityLabel="Detalle, opcional"
            value={detail}
            onChangeText={setDetail}
            placeholderTextColor={colors.placeholder}
          />

          <Touch style={styles.button} pressedStyle={{ backgroundColor: colors.primaryDark }} onPress={goReview} hitSlop={0}>
            <Text style={styles.buttonText}>Continuar</Text>
          </Touch>
        </View>
      </ScrollView>
    </View>
  );
}

function Receipt({ label, value, last }) {
  return (
    <View style={[styles.rRow, !last && styles.rDivider]}>
      <Text style={styles.rLabel}>{label}</Text>
      <Text style={styles.rValue} numberOfLines={1}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    backgroundColor: colors.primary, paddingTop: 54, paddingHorizontal: 20, paddingBottom: 20,
    overflow: 'hidden', borderBottomLeftRadius: 24, borderBottomRightRadius: 24,
  },
  back: { marginBottom: 6, marginLeft: -4, flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', minHeight: touchMin },
  backTxt: { color: colors.onPrimarySoft, fontSize: 15 },
  title: { color: '#fff', fontSize: 26, fontWeight: '800' },
  card: { backgroundColor: '#fff', borderRadius: 16, padding: 18 },
  label: { fontSize: 13, color: colors.muted, marginTop: 14, marginBottom: 6 },
  fromBox: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    backgroundColor: colors.softTint, borderRadius: 12, padding: 14,
  },
  fromType: { fontSize: 14, fontWeight: '600', color: colors.text },
  fromBal: { fontSize: 14, fontWeight: 'bold', color: colors.primary },
  input: {
    backgroundColor: '#f8fafc', borderWidth: 1, borderColor: colors.border,
    borderRadius: 12, padding: 14, fontSize: 15, color: colors.text,
  },
  button: { backgroundColor: colors.primary, padding: 16, borderRadius: 12, alignItems: 'center', marginTop: 24 },
  buttonText: { color: '#fff', fontWeight: 'bold', fontSize: 16 },
  ghost: { padding: 14, alignItems: 'center', marginTop: 8, minHeight: touchMin },
  ghostTxt: { color: colors.muted, fontSize: 15, fontWeight: '600' },
  // beneficiarios
  benefTitle: { fontSize: 13, color: colors.muted, fontWeight: '600', marginBottom: 10, marginLeft: 4 },
  benef: { alignItems: 'center', marginRight: 16, width: 64 },
  benefAvatar: {
    width: 52, height: 52, borderRadius: 26, backgroundColor: colors.softTint,
    alignItems: 'center', justifyContent: 'center', marginBottom: 6,
    borderWidth: 2, borderColor: 'transparent',
  },
  benefAvatarOn: { borderColor: colors.primary },
  benefInitial: { fontSize: 20, fontWeight: 'bold', color: colors.primary },
  benefName: { fontSize: 12, color: colors.text },
  // review
  reviewAmount: { fontSize: 30, fontWeight: 'bold', color: colors.text, textAlign: 'center', marginTop: 6 },
  reviewSub: { fontSize: 13, color: colors.muted, textAlign: 'center', marginBottom: 10 },
  warn: { fontSize: 12, color: colors.muted, textAlign: 'center', marginTop: 16 },
  processing: { fontSize: 13, color: colors.primary, textAlign: 'center', marginTop: 12 },
  // OTP
  otpBox: { backgroundColor: colors.softTint, borderRadius: 14, padding: 14, marginTop: 16 },
  otpTitle: { fontSize: 14, fontWeight: '800', color: colors.text },
  otpSub: { fontSize: 12, color: colors.muted, marginTop: 4, lineHeight: 17 },
  otpInput: {
    backgroundColor: '#fff', borderWidth: 1.5, borderColor: colors.primary, borderRadius: 12,
    marginTop: 10, paddingVertical: 12, fontSize: 24, letterSpacing: 10, textAlign: 'center',
    color: colors.text, fontWeight: '700',
  },
  otpRow: { flexDirection: 'row', alignItems: 'center', marginTop: 6 },
  demoBox: { backgroundColor: '#fef3c7', borderRadius: 10, padding: 10, marginTop: 8 },
  demoTxt: { fontSize: 12, color: '#78350f', lineHeight: 17 },
  demoCode: { fontSize: 22, fontWeight: '800', color: '#78350f', letterSpacing: 6, marginTop: 4, textAlign: 'center' },
  resend: { alignSelf: 'center', minHeight: touchMin, justifyContent: 'center' },
  resendTxt: { color: colors.primary, fontWeight: '700', fontSize: 13 },
  // receipt rows
  receiptBox: { backgroundColor: '#f8fafc', borderRadius: 12, paddingHorizontal: 14, marginTop: 16, alignSelf: 'stretch' },
  rRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 12 },
  rDivider: { borderBottomWidth: 1, borderBottomColor: colors.border },
  rLabel: { fontSize: 13, color: colors.muted },
  rValue: { fontSize: 13, color: colors.text, fontWeight: '600', maxWidth: '60%' },
  // success
  okCircle: {
    width: 72, height: 72, borderRadius: 36, backgroundColor: colors.greenSoft,
    alignItems: 'center', justifyContent: 'center', marginTop: 6, marginBottom: 12,
  },
  okTitle: { fontSize: 18, fontWeight: 'bold', color: colors.text },
  okAmount: { fontSize: 26, fontWeight: 'bold', color: colors.primary, marginTop: 6 },
});
