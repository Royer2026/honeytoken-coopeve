import React, { useState } from 'react';
import {
  StyleSheet, Text, View, TouchableOpacity, TextInput, ScrollView, ActivityIndicator,
} from 'react-native';
import { colors, shadow } from '../theme';
import { formatMoney, receiptStamp, refNumber } from '../utils';
import { notify } from '../notify';

const BENEFICIARIES = [
  { id: 'b1', name: 'Maria Gonzalez', acc: '04-01-0000-884521' },
  { id: 'b2', name: 'Luis Perez', acc: '04-01-0000-227740' },
  { id: 'b3', name: 'Comercial Delta S.A.', acc: '04-02-0000-119833' },
];

export default function TransferScreen({ profile, goBack }) {
  const [from] = useState(profile.accounts[0]);
  const [to, setTo] = useState('');
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [detail, setDetail] = useState('');
  const [step, setStep] = useState('form'); // form | review | processing | done
  const [receipt, setReceipt] = useState(null);

  const amountNum = parseFloat(amount) || 0;

  const goReview = () => {
    if (!to || !amount) {
      notify('Datos incompletos', 'Ingrese la cuenta destino y el monto.');
      return;
    }
    if (amountNum <= 0) {
      notify('Monto invalido', 'Ingrese un monto mayor a cero.');
      return;
    }
    if (amountNum > from.balance) {
      notify('Fondos insuficientes', 'El monto supera el saldo disponible de la cuenta.');
      return;
    }
    setStep('review');
  };

  const confirm = () => {
    setStep('processing');
    setTimeout(() => {
      setReceipt({ ref: refNumber(), stamp: receiptStamp() });
      setStep('done');
    }, 1800);
  };

  const pickBeneficiary = (b) => { setTo(b.acc); setName(b.name); };

  // ---- Pantalla de comprobante ----
  if (step === 'done' && receipt) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <View style={styles.header}><Text style={styles.title}>Comprobante</Text></View>
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
          <View style={[styles.card, shadow, { alignItems: 'center' }]}>
            <View style={styles.okCircle}><Text style={styles.okTick}>✓</Text></View>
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

            <TouchableOpacity
              style={styles.button}
              onPress={() => notify('Coopeve', 'Comprobante enviado a su correo registrado.')}
            >
              <Text style={styles.buttonText}>Compartir comprobante</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.ghost} onPress={goBack}>
              <Text style={styles.ghostTxt}>Finalizar</Text>
            </TouchableOpacity>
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
          {!busy && (
            <TouchableOpacity onPress={() => setStep('form')} style={styles.back}>
              <Text style={styles.backTxt}>{'‹'}  Volver</Text>
            </TouchableOpacity>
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

            <Text style={styles.warn}>Revise los datos. Esta operacion no se puede revertir.</Text>

            <TouchableOpacity style={[styles.button, busy && { opacity: 0.8 }]} onPress={confirm} disabled={busy}>
              {busy
                ? <ActivityIndicator color="#fff" />
                : <Text style={styles.buttonText}>Confirmar transferencia</Text>}
            </TouchableOpacity>
            {busy && <Text style={styles.processing}>Procesando operacion segura...</Text>}
          </View>
        </ScrollView>
      </View>
    );
  }

  // ---- Formulario ----
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={styles.header}>
        <TouchableOpacity onPress={goBack} style={styles.back}><Text style={styles.backTxt}>{'‹'}  Volver</Text></TouchableOpacity>
        <Text style={styles.title}>Transferir</Text>
      </View>

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <Text style={styles.benefTitle}>Beneficiarios frecuentes</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 6 }}>
          {BENEFICIARIES.map((b) => (
            <TouchableOpacity key={b.id} style={styles.benef} onPress={() => pickBeneficiary(b)}>
              <View style={styles.benefAvatar}><Text style={styles.benefInitial}>{b.name.charAt(0)}</Text></View>
              <Text style={styles.benefName} numberOfLines={1}>{b.name.split(' ')[0]}</Text>
            </TouchableOpacity>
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
            value={name}
            onChangeText={setName}
            placeholderTextColor="#94a3b8"
          />

          <Text style={styles.label}>Cuenta destino</Text>
          <TextInput
            style={styles.input}
            placeholder="04-01-0000-000000"
            value={to}
            onChangeText={setTo}
            placeholderTextColor="#94a3b8"
          />

          <Text style={styles.label}>Monto</Text>
          <TextInput
            style={styles.input}
            placeholder="0.00"
            keyboardType="decimal-pad"
            value={amount}
            onChangeText={setAmount}
            placeholderTextColor="#94a3b8"
          />

          <Text style={styles.label}>Detalle (opcional)</Text>
          <TextInput
            style={styles.input}
            placeholder="Ej: Pago de alquiler"
            value={detail}
            onChangeText={setDetail}
            placeholderTextColor="#94a3b8"
          />

          <TouchableOpacity style={styles.button} onPress={goReview}>
            <Text style={styles.buttonText}>Continuar</Text>
          </TouchableOpacity>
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
  header: { backgroundColor: colors.primary, paddingTop: 54, paddingHorizontal: 20, paddingBottom: 20 },
  back: { marginBottom: 8 },
  backTxt: { color: colors.onPrimarySoft, fontSize: 15 },
  title: { color: '#fff', fontSize: 22, fontWeight: 'bold' },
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
  ghost: { padding: 14, alignItems: 'center', marginTop: 8 },
  ghostTxt: { color: colors.muted, fontSize: 15, fontWeight: '600' },
  // beneficiarios
  benefTitle: { fontSize: 13, color: colors.muted, fontWeight: '600', marginBottom: 10, marginLeft: 4 },
  benef: { alignItems: 'center', marginRight: 16, width: 64 },
  benefAvatar: {
    width: 52, height: 52, borderRadius: 26, backgroundColor: colors.softTint,
    alignItems: 'center', justifyContent: 'center', marginBottom: 6,
  },
  benefInitial: { fontSize: 20, fontWeight: 'bold', color: colors.primary },
  benefName: { fontSize: 12, color: colors.text },
  // review
  reviewAmount: { fontSize: 30, fontWeight: 'bold', color: colors.text, textAlign: 'center', marginTop: 6 },
  reviewSub: { fontSize: 13, color: colors.muted, textAlign: 'center', marginBottom: 10 },
  warn: { fontSize: 12, color: colors.muted, textAlign: 'center', marginTop: 16 },
  processing: { fontSize: 13, color: colors.primary, textAlign: 'center', marginTop: 12 },
  // receipt rows
  receiptBox: { backgroundColor: '#f8fafc', borderRadius: 12, paddingHorizontal: 14, marginTop: 16 },
  rRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 12 },
  rDivider: { borderBottomWidth: 1, borderBottomColor: colors.border },
  rLabel: { fontSize: 13, color: colors.muted },
  rValue: { fontSize: 13, color: colors.text, fontWeight: '600', maxWidth: '60%' },
  // success
  okCircle: {
    width: 72, height: 72, borderRadius: 36, backgroundColor: colors.greenSoft,
    alignItems: 'center', justifyContent: 'center', marginTop: 6, marginBottom: 12,
  },
  okTick: { fontSize: 38, color: colors.green, fontWeight: 'bold' },
  okTitle: { fontSize: 18, fontWeight: 'bold', color: colors.text },
  okAmount: { fontSize: 26, fontWeight: 'bold', color: colors.primary, marginTop: 6 },
});
