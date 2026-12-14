import React, { useState } from 'react';
import { ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { colors, shadow, touchMin } from '../theme';
import Touch from '../components/Touch';
import Icon from '../components/Icon';
import ScreenHeader from '../components/ScreenHeader';
import { FadeIn } from '../components/Motion';
import { formatMoney } from '../utils';
import { toast } from '../notify';
import { useResponsive } from '../useResponsive';

// Límites de consumo de una tarjeta. El cupo (máximo autorizado) lo asigna la
// cooperativa; el cliente solo puede REDUCIR sus límites por seguridad, nunca
// subirlos por encima de lo autorizado.
function Stepper({ label, desc, value, setValue, step, min, max }) {
  const pct = max > min ? (value - min) / (max - min) : 0;
  const atMax = value >= max;
  return (
    <View style={styles.item}>
      <Text style={styles.itemTitle}>{label}</Text>
      <Text style={styles.itemDesc}>{desc}</Text>
      <View style={styles.stepRow}>
        <Touch style={styles.stepBtn} onPress={() => setValue(Math.max(min, value - step))} accessibilityLabel={`Bajar ${label}`} hitSlop={0}>
          <Icon name="minus" size={20} color={colors.primary} />
        </Touch>
        <Text style={styles.value}>{formatMoney(value)}</Text>
        <Touch
          style={[styles.stepBtn, atMax && styles.stepBtnOff]}
          onPress={() => setValue(Math.min(max, value + step))}
          disabled={atMax}
          accessibilityLabel={`Subir ${label}`}
          hitSlop={0}
        >
          <Icon name="plus" size={20} color={atMax ? colors.placeholder : colors.primary} />
        </Touch>
      </View>
      <View style={styles.track}><View style={[styles.fill, { width: `${Math.round(pct * 100)}%` }]} /></View>
      <View style={styles.minmax}>
        <Text style={styles.mm}>{formatMoney(min)}</Text>
        <Text style={styles.mm}>Máx. autorizado {formatMoney(max)}</Text>
      </View>
    </View>
  );
}

export default function LimitsScreen({ profile, cardId, goBack, navigate }) {
  const rsp = useResponsive();
  const card = profile.cards.find((c) => c.id === cardId) || profile.cards[0];
  const isCredit = card.type === 'Credito' || card.type === 'Crédito';

  // Cupo asignado por la cooperativa. Puede venir en la tarjeta o en la deuda de crédito.
  const creditDebt = (profile.debts || []).find((d) => d.kind === 'credit');
  const creditLimit = isCredit
    ? (card.limit != null ? card.limit : (creditDebt ? creditDebt.limit : 0))
    : 0;
  const used = isCredit
    ? (card.balance != null ? Math.abs(card.balance) : (creditDebt ? Math.abs(creditDebt.balance) : 0))
    : 0;
  const available = Math.max(0, Math.round((creditLimit - used) * 100) / 100);

  // Montos máximos que autoriza la cooperativa (no los fija el cliente).
  const authorized = creditLimit > 0 ? creditLimit : 3000;
  const purchaseMax = isCredit ? authorized : 2000;
  const atmMax = Math.min(1000, isCredit ? authorized : 1000);

  // Los límites de consumo empiezan en el máximo autorizado; solo se pueden bajar.
  const [purchase, setPurchase] = useState(purchaseMax);
  const [atm, setAtm] = useState(atmMax);
  const [online, setOnline] = useState(true);
  const [intl, setIntl] = useState(false);
  const [intlUntil, setIntlUntil] = useState(null);
  const [contactless, setContactless] = useState(true);

  // Al activar "Uso en el extranjero" se habilita la tarjeta por 30 días para
  // viajar y se avisa hasta qué fecha queda habilitada.
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const setIntlTravel = (on) => {
    setIntl(on);
    if (on) {
      const d = new Date(Date.now() + 30 * 24 * 3600 * 1000);
      const txt = `${d.getDate()} de ${MESES[d.getMonth()]} de ${d.getFullYear()}`;
      setIntlUntil(txt);
      toast(`Tarjeta habilitada para viajar hasta el ${txt}.`, 'check');
    } else {
      setIntlUntil(null);
      toast('Uso en el extranjero desactivado.', 'snow');
    }
  };

  const toggle = (label, value, setter, desc, extra) => (
    <View>
      <View style={[styles.toggleRow]}>
        <View style={{ flex: 1, paddingRight: 10 }}>
          <Text style={styles.itemTitle}>{label}</Text>
          <Text style={styles.itemDesc}>{desc}</Text>
        </View>
        <Switch value={value} onValueChange={setter} accessibilityLabel={label}
          trackColor={{ false: '#cbd5e1', true: '#86efac' }} thumbColor={value ? colors.primary : '#f8fafc'} />
      </View>
      {extra}
    </View>
  );

  const contentStyle = rsp.isDesktop
    ? { padding: 24, paddingBottom: 48, maxWidth: 640, width: '100%', alignSelf: 'center' }
    : { padding: 16, paddingBottom: 40 };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScreenHeader title="Límites" sub={`${card.name} •••• ${card.number.slice(-4)}`} onBack={goBack} onHome={() => navigate('home')} />
      <ScrollView contentContainerStyle={contentStyle}>
        {isCredit && creditLimit > 0 && (
          <FadeIn style={[styles.cupo, shadow]}>
            <View style={styles.cupoHead}>
              <Text style={styles.cupoLabel}>Cupo de crédito</Text>
              <View style={styles.coopTag}>
                <Icon name="shield" size={12} color={colors.primary} style={{ marginRight: 4 }} />
                <Text style={styles.coopTagTxt}>Asignado por la cooperativa</Text>
              </View>
            </View>
            <Text style={styles.cupoValue}>{formatMoney(creditLimit)}</Text>
            <View style={styles.cupoRow}>
              <View><Text style={styles.cupoMiniLabel}>Utilizado</Text><Text style={styles.cupoMini}>{formatMoney(used)}</Text></View>
              <View><Text style={styles.cupoMiniLabel}>Disponible</Text><Text style={[styles.cupoMini, { color: colors.primary }]}>{formatMoney(available)}</Text></View>
            </View>
            <Text style={styles.cupoNote}>La cooperativa asigna este cupo según tu historial crediticio. No puede modificarse desde la app.</Text>
          </FadeIn>
        )}

        <View style={[styles.banner, isCredit && creditLimit > 0 && { marginTop: 14 }]}>
          <Icon name="info" size={16} color={colors.primary} style={{ marginTop: 1 }} />
          <Text style={styles.bannerTxt}>Los montos máximos los autoriza la cooperativa. Puedes <Text style={{ fontWeight: '700', color: colors.text }}>reducirlos por seguridad</Text>, pero no subirlos por encima de lo autorizado.</Text>
        </View>

        <FadeIn delay={80} style={[styles.box, shadow, { marginTop: 14 }]}>
          <Stepper label="Compras por día" desc="Monto máximo de compras en comercios en un mismo día."
            value={purchase} setValue={setPurchase} step={100} min={100} max={purchaseMax} />
          <View style={styles.sep} />
          <Stepper label="Retiros en cajero por día" desc="Efectivo que puede retirar en cajeros automáticos."
            value={atm} setValue={setAtm} step={50} min={50} max={atmMax} />
        </FadeIn>
        <FadeIn delay={160} style={[styles.box, shadow, { marginTop: 14 }]}>
          {toggle('Compras por internet', online, setOnline, 'Tiendas en línea y suscripciones.')}
          <View style={styles.sep} />
          {toggle('Uso en el extranjero', intl, setIntlTravel, 'Actívelo antes de viajar para evitar bloqueos.',
            intlUntil ? (
              <View style={styles.travelNote}>
                <Icon name="shield" size={14} color={colors.primary} style={{ marginRight: 6 }} />
                <Text style={styles.travelTxt}>Habilitada para viajar hasta el {intlUntil}.</Text>
              </View>
            ) : null)}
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
  cupo: { backgroundColor: '#fff', borderRadius: 18, padding: 18 },
  cupoHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  cupoLabel: { fontSize: 14, fontWeight: '700', color: colors.muted },
  coopTag: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.softTint, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  coopTagTxt: { fontSize: 11, fontWeight: '700', color: colors.primary },
  cupoValue: { fontSize: 32, fontWeight: '800', color: colors.text, marginTop: 6 },
  cupoRow: { flexDirection: 'row', gap: 40, marginTop: 12 },
  cupoMiniLabel: { fontSize: 11, color: colors.muted },
  cupoMini: { fontSize: 16, fontWeight: '700', color: colors.text, marginTop: 2 },
  cupoNote: { fontSize: 12, color: colors.muted, marginTop: 12, lineHeight: 17 },
  banner: { flexDirection: 'row', gap: 10, backgroundColor: colors.softTint, borderRadius: 14, padding: 14 },
  bannerTxt: { flex: 1, fontSize: 12.5, color: colors.muted, lineHeight: 18 },
  item: { paddingVertical: 4 },
  itemTitle: { fontSize: 15, fontWeight: '700', color: colors.text },
  itemDesc: { fontSize: 12, color: colors.muted, marginTop: 2, lineHeight: 17 },
  stepRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12 },
  stepBtn: { width: touchMin, height: touchMin, borderRadius: touchMin / 2, backgroundColor: colors.softTint, alignItems: 'center', justifyContent: 'center' },
  stepBtnOff: { backgroundColor: colors.border },
  value: { fontSize: 24, fontWeight: '800', color: colors.text },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.border, marginTop: 12, overflow: 'hidden' },
  fill: { height: 6, backgroundColor: colors.primary },
  minmax: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
  mm: { fontSize: 11, color: colors.muted },
  sep: { height: 1, backgroundColor: colors.border, marginVertical: 14 },
  toggleRow: { flexDirection: 'row', alignItems: 'center' },
  travelNote: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.softTint, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, marginTop: 10 },
  travelTxt: { flex: 1, fontSize: 12.5, fontWeight: '600', color: colors.primary },
  btn: { backgroundColor: colors.primary, minHeight: touchMin + 8, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginTop: 18 },
  btnTxt: { color: '#fff', fontSize: 16, fontWeight: '800' },
});
