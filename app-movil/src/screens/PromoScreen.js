import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors, shadow, touchMin } from '../theme';
import Touch from '../components/Touch';
import Icon from '../components/Icon';
import ScreenHeader from '../components/ScreenHeader';
import { FadeIn, PopIn, Snowfall } from '../components/Motion';
import { xmas } from '../season';
import { ask, toast } from '../notify';

// Páginas informativas de los banners de Inicio.
const PROMOS = {
  xmas: {
    title: 'Navidad sin intereses',
    sub: 'Promoción de temporada',
    bg: xmas.red,
    hero: '¡3 meses sin intereses!',
    heroSub: 'En tus compras navideñas con cualquier tarjeta de crédito Coopeve.',
    icon: 'gift',
    benefits: [
      ['cart', 'Compras desde B/.100', 'En tiendas de ropa, electrónica, juguetes y supermercados afiliados.'],
      ['calendar', 'Del 1 de diciembre al 6 de enero', 'Las compras se dividen solas en 3 cuotas iguales.'],
      ['sparkle', 'Sin trámites', 'No tienes que registrarte: se aplica automáticamente.'],
      ['star', 'Doble de puntos', 'Acumula el doble de puntos Coopeve en compras navideñas.'],
    ],
    terms: 'Aplica para tarjetas de crédito Coopeve al día en sus pagos. Monto mínimo por compra B/.100. No aplica para retiros en efectivo ni pagos de servicios.',
    cta: 'Activar recordatorio',
    done: 'Te avisaremos de las tiendas afiliadas.',
  },
  oro: {
    title: 'Tarjeta Coopeve Oro',
    sub: 'Mastercard de crédito',
    bg: '#1e293b',
    hero: 'Sin anualidad el primer año',
    heroSub: 'La tarjeta con más beneficios para tus compras y viajes.',
    icon: 'card',
    benefits: [
      ['star', '2 puntos por cada B/.1', 'Canjéalos por millas, compras o abonos a tu saldo.'],
      ['globe', 'Seguro de viaje', 'Cobertura médica internacional al pagar tus boletos con la tarjeta.'],
      ['shield', 'Compras protegidas', 'Protección contra fraude y garantía extendida de 1 año.'],
      ['cash', 'Límite desde B/.2,500', 'Según tu perfil de crédito. Respuesta en 48 horas.'],
    ],
    terms: 'Sujeto a aprobación de crédito. Anualidad a partir del segundo año: B/.60. Tasa de interés efectiva anual según tarifario vigente.',
    cta: 'Solicitar mi tarjeta',
    done: 'Solicitud recibida. Un asesor te contactará en 48 horas.',
  },
};

export default function PromoScreen({ kind = 'oro', goBack, navigate }) {
  const p = PROMOS[kind] || PROMOS.oro;
  const [sent, setSent] = useState(false);

  const act = () => ask(p.cta, kind === 'oro'
    ? 'Enviaremos tu solicitud con los datos de tu perfil. ¿Deseas continuar?'
    : 'Te enviaremos un aviso con las tiendas afiliadas. ¿Deseas activarlo?', [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Confirmar', onPress: () => { setSent(true); toast(p.done, kind === 'oro' ? 'card' : 'gift'); } },
  ]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScreenHeader title={p.title} sub={p.sub} bg={p.bg} onBack={goBack} onHome={() => navigate('home')}>
        {kind === 'xmas' && <Snowfall count={14} />}
        <PopIn style={styles.hero}>
          <View style={styles.heroIcon}><Icon name={p.icon} size={30} color={kind === 'xmas' ? '#b91c1c' : '#1f2937'} /></View>
          <Text style={styles.heroTitle}>{p.hero}</Text>
          <Text style={styles.heroSub}>{p.heroSub}</Text>
        </PopIn>
      </ScreenHeader>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <Text style={styles.section}>Beneficios</Text>
        {p.benefits.map(([icon, t, d], i) => (
          <FadeIn key={t} delay={80 + i * 70} style={[styles.benefit, shadow]}>
            <View style={styles.bIcon}><Icon name={icon} size={20} color={colors.primary} /></View>
            <View style={{ flex: 1 }}>
              <Text style={styles.bTitle}>{t}</Text>
              <Text style={styles.bDesc}>{d}</Text>
            </View>
          </FadeIn>
        ))}
        <Text style={styles.section}>Condiciones</Text>
        <Text style={styles.terms}>{p.terms}</Text>
        <Touch style={[styles.cta, { backgroundColor: p.bg }, sent && { opacity: 0.6 }]} onPress={act} disabled={sent} hitSlop={0}>
          <Text style={styles.ctaTxt}>{sent ? '✓ Listo' : p.cta}</Text>
        </Touch>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', marginTop: 16, paddingBottom: 6 },
  heroIcon: { width: 64, height: 64, borderRadius: 20, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  heroTitle: { color: '#fff', fontSize: 22, fontWeight: '800', marginTop: 12, textAlign: 'center' },
  heroSub: { color: 'rgba(255,255,255,0.85)', fontSize: 14, marginTop: 4, textAlign: 'center', lineHeight: 20 },
  section: { fontSize: 16, fontWeight: '800', color: colors.text, marginTop: 8, marginBottom: 10, marginLeft: 4 },
  benefit: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 16, padding: 14, marginBottom: 10 },
  bIcon: { width: 44, height: 44, borderRadius: 14, backgroundColor: colors.softTint, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  bTitle: { fontSize: 14, fontWeight: '700', color: colors.text },
  bDesc: { fontSize: 12, color: colors.muted, marginTop: 2, lineHeight: 17 },
  terms: { fontSize: 12, color: colors.muted, lineHeight: 18, marginHorizontal: 4 },
  cta: { minHeight: touchMin + 8, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginTop: 20 },
  ctaTxt: { color: '#fff', fontSize: 16, fontWeight: '800' },
});
