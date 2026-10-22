import React, { useState } from 'react';
import {
  StyleSheet, Text, View, TouchableOpacity, TextInput, ScrollView, Alert,
} from 'react-native';
import { colors, shadow } from '../theme';
import { formatMoney } from '../utils';

export default function TransferScreen({ profile, goBack }) {
  const [from] = useState(profile.accounts[0]);
  const [to, setTo] = useState('');
  const [amount, setAmount] = useState('');
  const [detail, setDetail] = useState('');

  const doTransfer = () => {
    if (!to || !amount) {
      Alert.alert('Datos incompletos', 'Ingrese la cuenta destino y el monto.');
      return;
    }
    Alert.alert(
      'Transferencia enviada',
      `Se transfirieron ${formatMoney(parseFloat(amount) || 0, from.currency)} a la cuenta ${to}.`,
      [{ text: 'Aceptar', onPress: goBack }]
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={styles.header}>
        <TouchableOpacity onPress={goBack} style={styles.back}><Text style={styles.backTxt}>{'‹'}  Volver</Text></TouchableOpacity>
        <Text style={styles.title}>Transferir</Text>
      </View>

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <View style={[styles.card, shadow]}>
          <Text style={styles.label}>Cuenta origen</Text>
          <View style={styles.fromBox}>
            <Text style={styles.fromType}>{from.type}</Text>
            <Text style={styles.fromBal}>{formatMoney(from.balance, from.currency)}</Text>
          </View>

          <Text style={styles.label}>Cuenta / IBAN destino</Text>
          <TextInput
            style={styles.input}
            placeholder="CR05 0152 0000 0000 0000"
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

          <TouchableOpacity style={styles.button} onPress={doTransfer}>
            <Text style={styles.buttonText}>Transferir</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { backgroundColor: colors.primary, paddingTop: 54, paddingHorizontal: 20, paddingBottom: 20 },
  back: { marginBottom: 8 },
  backTxt: { color: '#c7d7f5', fontSize: 15 },
  title: { color: '#fff', fontSize: 22, fontWeight: 'bold' },
  card: { backgroundColor: '#fff', borderRadius: 16, padding: 18 },
  label: { fontSize: 13, color: colors.muted, marginTop: 14, marginBottom: 6 },
  fromBox: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    backgroundColor: '#eaf1ff', borderRadius: 12, padding: 14,
  },
  fromType: { fontSize: 14, fontWeight: '600', color: colors.text },
  fromBal: { fontSize: 14, fontWeight: 'bold', color: colors.primary },
  input: {
    backgroundColor: '#f8fafc', borderWidth: 1, borderColor: colors.border,
    borderRadius: 12, padding: 14, fontSize: 15, color: colors.text,
  },
  button: { backgroundColor: colors.primary, padding: 16, borderRadius: 12, alignItems: 'center', marginTop: 24 },
  buttonText: { color: '#fff', fontWeight: 'bold', fontSize: 16 },
});
