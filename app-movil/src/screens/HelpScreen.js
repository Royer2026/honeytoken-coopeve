import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors, shadow, shadowSoft, touchMin } from '../theme';
import Touch from '../components/Touch';
import Icon from '../components/Icon';
import ScreenHeader from '../components/ScreenHeader';
import { FadeIn } from '../components/Motion';
import { toast } from '../notify';

const FAQ = [
  ['¿Cómo autorizo una transferencia?', 'Al confirmar, le enviamos un código de 6 dígitos a su correo registrado. Escríbalo en la app; vence en 5 minutos.'],
  ['Perdí mi tarjeta, ¿qué hago?', 'Vaya a Tarjetas y toque "Congelar". Así nadie podrá usarla mientras solicita una nueva.'],
  ['¿Cuál es el límite de Pago Móvil?', 'Puede enviar hasta B/.500 al día a cualquier celular de Panamá, sin comisión.'],
  ['¿Coopeve me pedirá mi contraseña?', 'Nunca. No le pediremos su contraseña ni su código por llamada, correo o mensaje.'],
];

export default function HelpScreen({ goBack, navigate }) {
  const [open, setOpen] = useState(0);
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScreenHeader title="Ayuda y soporte" sub="Estamos para servirle 24/7" onBack={goBack} onHome={() => navigate('home')} />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <FadeIn style={styles.contactRow}>
          {[['phone', 'Llamar', 'Línea de atención Coopeve: marque *2667 desde su celular.'], ['chat', 'Chat', 'Un asesor le escribirá en breve.'], ['location', 'Sucursales', 'Sucursal más cercana: Vía España.']].map(([icon, t, msg]) => (
            <Touch key={t} style={[styles.contact, shadowSoft]} onPress={() => toast(msg, icon)} hitSlop={0}>
              <Icon name={icon} size={22} color={colors.primary} />
              <Text style={styles.contactTxt}>{t}</Text>
            </Touch>
          ))}
        </FadeIn>
        <Text style={styles.section}>Preguntas frecuentes</Text>
        <FadeIn delay={100} style={[styles.box, shadow]}>
          {FAQ.map(([q, a], i) => (
            <View key={q} style={i < FAQ.length - 1 && styles.divider}>
              <Touch style={styles.q} onPress={() => setOpen(open === i ? -1 : i)} hitSlop={0}
                accessibilityState={{ expanded: open === i }} pressedStyle={{ opacity: 0.6 }}>
                <Text style={styles.qTxt}>{q}</Text>
                <Icon name={open === i ? 'minus' : 'plus'} size={18} color={colors.primary} />
              </Touch>
              {open === i && <Text style={styles.a}>{a}</Text>}
            </View>
          ))}
        </FadeIn>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  contactRow: { flexDirection: 'row', gap: 10 },
  contact: { flex: 1, backgroundColor: '#fff', borderRadius: 16, alignItems: 'center', justifyContent: 'center', minHeight: touchMin + 34 },
  contactTxt: { fontSize: 13, fontWeight: '700', color: colors.text, marginTop: 4 },
  section: { fontSize: 16, fontWeight: '800', color: colors.text, marginTop: 20, marginBottom: 10, marginLeft: 4 },
  box: { backgroundColor: '#fff', borderRadius: 18, paddingHorizontal: 16 },
  divider: { borderBottomWidth: 1, borderBottomColor: colors.border },
  q: { flexDirection: 'row', alignItems: 'center', minHeight: touchMin + 8, paddingVertical: 10 },
  qTxt: { flex: 1, fontSize: 14, fontWeight: '700', color: colors.text, paddingRight: 8 },
  a: { fontSize: 13, color: colors.muted, lineHeight: 19, paddingBottom: 14 },
});
