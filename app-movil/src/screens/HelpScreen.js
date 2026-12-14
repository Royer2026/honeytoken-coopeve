import React, { useState } from 'react';
import { Linking, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors, shadow, shadowSoft, touchMin } from '../theme';
import Touch from '../components/Touch';
import Icon from '../components/Icon';
import ScreenHeader from '../components/ScreenHeader';
import { FadeIn } from '../components/Motion';
import { notify, toast } from '../notify';
import { copyText } from '../share';

const FAQ = [
  ['¿Cómo autorizo una transferencia?', 'Al confirmar, le enviamos un código de 6 dígitos a su correo registrado. Escríbalo en la app; vence en 5 minutos.'],
  ['Perdí mi tarjeta, ¿qué hago?', 'Vaya a Tarjetas y toque "Congelar". Así nadie podrá usarla mientras solicita una nueva. Para reactivarla le pediremos un código enviado a su correo.'],
  ['¿Cuál es el límite de Pago Móvil?', 'Hasta B/.500 por transacción y B/.500 acumulados al día, a cualquier celular de Panamá y sin comisión.'],
  ['¿Coopeve me pedirá mi contraseña?', 'Nunca. No le pediremos su contraseña ni su código por llamada, correo o mensaje.'],
];

// Sucursales y teléfonos (datos de demostración del proyecto: los números son ficticios).
export const BRANCHES = [
  { id: 'central', name: 'Línea de atención 24/7', area: 'Desde cualquier celular', phone: '*2667', hours: 'Todos los días, 24 horas' },
  { id: 'david', name: 'Sucursal David', area: 'Av. Obaldía, David, Chiriquí', phone: '774-2667', hours: 'Lun a vie 8:00–16:00 · Sáb 8:00–12:00' },
  { id: 'santiago', name: 'Casa Matriz Santiago', area: 'Av. Central, Santiago, Veraguas', phone: '958-2667', hours: 'Lun a vie 8:00–16:00 · Sáb 8:00–12:00' },
  { id: 'panama', name: 'Sucursal Vía España', area: 'Vía España, Ciudad de Panamá', phone: '263-2667', hours: 'Lun a vie 8:00–16:00' },
  { id: 'chitre', name: 'Sucursal Chitré', area: 'Paseo Enrique Geenzier, Chitré, Herrera', phone: '996-2667', hours: 'Lun a vie 8:00–16:00' },
  { id: 'penonome', name: 'Sucursal Penonomé', area: 'Vía Interamericana, Penonomé, Coclé', phone: '997-2667', hours: 'Lun a vie 8:00–16:00' },
  { id: 'sona', name: 'Sucursal Soná', area: 'Calle Principal, Soná, Veraguas', phone: '998-2667', hours: 'Lun a vie 8:00–15:00' },
];

const telUrl = (p) => `tel:${p.replace(/[^\d*+]/g, '').replace('*', '%2A')}`;

export default function HelpScreen({ goBack, navigate }) {
  const [open, setOpen] = useState(0);
  const [panel, setPanel] = useState(null); // 'call' | 'branches' | null

  const call = async (b) => {
    try {
      const url = telUrl(b.phone);
      if (Platform.OS !== 'web' && !(await Linking.canOpenURL(url))) throw new Error('sin teléfono');
      await Linking.openURL(url);
    } catch (e) {
      notify(b.name, `Este dispositivo no puede hacer llamadas. Marque ${b.phone} desde su celular.`);
    }
  };
  const copy = async (b) => {
    if (await copyText(b.phone)) toast(`Número copiado: ${b.phone}`, 'copy');
    else notify(b.name, b.phone);
  };
  const openMap = (b) => Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent('Coopeve ' + b.area)}`)
    .catch(() => notify(b.name, b.area));

  const tiles = [
    ['call', 'call', 'Llamar', () => setPanel(panel === 'call' ? null : 'call')],
    ['chat', 'chat', 'Chat', () => navigate('chat')],
    ['branches', 'location', 'Sucursales', () => setPanel(panel === 'branches' ? null : 'branches')],
  ];

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScreenHeader title="Ayuda y soporte" sub="Estamos para servirle 24/7" onBack={goBack} onHome={() => navigate('home')} />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <FadeIn style={styles.contactRow}>
          {tiles.map(([id, icon, t, onPress]) => (
            <Touch key={id} style={[styles.contact, shadowSoft, panel === id && styles.contactOn]} onPress={onPress} hitSlop={0}
              accessibilityState={{ expanded: panel === id }}>
              <Icon name={icon} size={22} color={panel === id ? '#fff' : colors.primary} />
              <Text style={[styles.contactTxt, panel === id && { color: '#fff' }]}>{t}</Text>
            </Touch>
          ))}
        </FadeIn>

        {panel && (
          <FadeIn style={[styles.box, shadow, { marginTop: 14 }]}>
            <Text style={styles.panelTitle}>{panel === 'call' ? 'Teléfonos por sucursal' : 'Nuestras sucursales'}</Text>
            {BRANCHES.filter((b) => panel === 'call' || b.id !== 'central').map((b, i, arr) => (
              <View key={b.id} style={[styles.branch, i < arr.length - 1 && styles.divider]}>
                <View style={styles.branchIcon}><Icon name={panel === 'call' ? 'call' : 'location'} size={18} color={colors.primary} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.branchName}>{b.name}</Text>
                  <Text style={styles.branchMeta}>{panel === 'call' ? b.phone : b.area}</Text>
                  {panel === 'branches' && <Text style={styles.branchMeta}>{b.hours} · Tel. {b.phone}</Text>}
                </View>
                {panel === 'call' ? (
                  <>
                    <Touch style={styles.iconBtn} onPress={() => copy(b)} accessibilityLabel={`Copiar número de ${b.name}`} hitSlop={0}>
                      <Icon name="copy" size={18} color={colors.primary} />
                    </Touch>
                    <Touch style={[styles.iconBtn, styles.iconBtnOn]} onPress={() => call(b)} accessibilityLabel={`Llamar a ${b.name}`} hitSlop={0}>
                      <Icon name="call" size={18} color="#fff" />
                    </Touch>
                  </>
                ) : (
                  <Touch style={styles.iconBtn} onPress={() => openMap(b)} accessibilityLabel={`Ver ${b.name} en el mapa`} hitSlop={0}>
                    <Icon name="location" size={18} color={colors.primary} />
                  </Touch>
                )}
              </View>
            ))}
          </FadeIn>
        )}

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
  contactOn: { backgroundColor: colors.primary },
  contactTxt: { fontSize: 13, fontWeight: '700', color: colors.text, marginTop: 4 },
  panelTitle: { fontSize: 15, fontWeight: '800', color: colors.text, paddingTop: 14, paddingBottom: 4 },
  branch: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, gap: 8 },
  branchIcon: { width: 36, height: 36, borderRadius: 12, backgroundColor: colors.softTint, alignItems: 'center', justifyContent: 'center', marginRight: 4 },
  branchName: { fontSize: 14, fontWeight: '700', color: colors.text },
  branchMeta: { fontSize: 12, color: colors.muted, marginTop: 2 },
  iconBtn: { width: touchMin, height: touchMin, borderRadius: 12, backgroundColor: colors.softTint, alignItems: 'center', justifyContent: 'center' },
  iconBtnOn: { backgroundColor: colors.primary },
  section: { fontSize: 16, fontWeight: '800', color: colors.text, marginTop: 20, marginBottom: 10, marginLeft: 4 },
  box: { backgroundColor: '#fff', borderRadius: 18, paddingHorizontal: 16 },
  divider: { borderBottomWidth: 1, borderBottomColor: colors.border },
  q: { flexDirection: 'row', alignItems: 'center', minHeight: touchMin + 8, paddingVertical: 10 },
  qTxt: { flex: 1, fontSize: 14, fontWeight: '700', color: colors.text, paddingRight: 8 },
  a: { fontSize: 13, color: colors.muted, lineHeight: 19, paddingBottom: 14 },
});
