import React, { useState } from 'react';
import { ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { colors, shadow, touchMin } from '../theme';
import Touch from '../components/Touch';
import Icon from '../components/Icon';
import ScreenHeader from '../components/ScreenHeader';
import { FadeIn } from '../components/Motion';
import { formatMoney } from '../utils';
import { toast } from '../notify';

// Límites de una tarjeta: montos diarios y dónde se puede usar.
function Stepper({ label, desc, value, setValue, step, min, max }) {
  const pct = (value - min) / (max - min);
  return (
    <View style={styles.item}>
      <Text style={styles.itemTitle}>{label}</Text>
      <Text style={styles.itemDesc}>{desc}</Text>
      <View style={styles.stepRow}>
        <Touch style={styles.stepBtn} onPress={() => setValue(Math.max(min, value - step))} accessibilityLabel={`Bajar ${label}`} hitSlop={0}>
          <Icon name="minus" size={20} color={colors.primary} />
        </Touch>
        <Text style={styles.value}>{formatMoney(value)}</Text>
        <Touch style={styles.stepBtn} onPress={() => setValue(Math.min(max, value + step))} accessibilityLabel={`Subir ${label}`} hitSlop={0}>
          <Icon name="plus" size={20} color={colors.primary} />
        </Touch>
      </View>
      <View style={styles.track}><View style={[styles.fill, { width: `${Math.round(pct * 100)}%` }]} /></View>
      <View style={styles.minmax}><Text style={styles.mm}>{formatMoney(min)}</Text><Text style={styles.mm}>{formatMoney(max)}</Text></View>
    </View>
  );
}

export default function LimitsScreen({ profile, cardId, goBack, navigate }) {
  const card = profile.cards.find((c) => c.id === cardId) || profile.cards[0];
  const [purchase, setPurchase] = useState(1000);
  const [atm, setAtm] = useState(500);
  const [online, setOnline] = useState(true);
  const [intl, setIntl] = useState(false);
  const [contactless, setContactless] = useState(true);

  const toggle = (label, value, setter, desc) => (
    <View style={[styles.toggleRow]}>
      <View style={{ flex: 1, paddingRight: 10 }}>
        <Text style={styles.itemTitle}>{label}</Text>
        <Text style={styles.itemDesc}>{desc}</Text>
      </View>
      <Switch value={value} onValueChange={setter} accessibilityLabel={label}
        trackColor={{ false: '#cbd5e1', true: '#86efac' }} thumbColor={value ? colors.primary : '#f8fafc'} />
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScreenHeader title="Límites" sub={`${card.name} •••• ${card.number.slice(-4)}`} onBack={goBack} onHome={() => navigate('home')} />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <FadeIn style={[styles.box, shadow]}>
          <Stepper label="Compras por día" desc="Monto máximo de compras en comercios en un mismo día."
            value={purchase} setValue={setPurchase} step={100} min={100} max={5000} />
          <View style={styles.sep} />
          <Stepper label="Retiros en cajero por día" desc="Efectivo que puede retirar en cajeros automáticos."
            value={atm} setValue={setAtm} step={50} min={50} max={1000} />
        </FadeIn>
        <FadeIn delay={100} style={[styles.box, shadow, { marginTop: 14 }]}>
          {toggle('Compras por internet', online, setOnline, 'Tiendas en línea y suscripciones.')}
          <View style={styles.sep} />
          {toggle('Uso en el extranjero', intl, setIntl, 'Actívelo antes de viajar para evitar bloqueos.')}
          <View style={styles.sep} />
          {toggle('Pago sin contacto', contactless, setContactless, 'Acercar la tarjeta al datáfono.')}
        </FadeIn>
        <Touch style={styles.btn} onPress={() => { toast('Límites actualizados.'); goBack(); }} hitSlop={0}>
          <Text style={styles.btnTxt}>Guardar cambios</Text>
        </Touch>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: '#fff', borderRadius: 18, padding: 16 },
  item: { paddingVertical: 4 },
  itemTitle: { fontSize: 15, fontWeight: '700', color: colors.text },
  itemDesc: { fontSize: 12, color: colors.muted, marginTop: 2, lineHeight: 17 },
  stepRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12 },
  stepBtn: { width: touchMin, height: touchMin, borderRadius: touchMin / 2, backgroundColor: colors.softTint, alignItems: 'center', justifyContent: 'center' },
  value: { fontSize: 24, fontWeight: '800', color: colors.text },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.border, marginTop: 12, overflow: 'hidden' },
  fill: { height: 6, backgroundColor: colors.primary },
  minmax: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
  mm: { fontSize: 11, color: colors.muted },
  sep: { height: 1, backgroundColor: colors.border, marginVertical: 14 },
  toggleRow: { flexDirection: 'row', alignItems: 'center' },
  btn: { backgroundColor: colors.primary, minHeight: touchMin + 8, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginTop: 18 },
  btnTxt: { color: '#fff', fontSize: 16, fontWeight: '800' },
});
