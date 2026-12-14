import React, { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, View, ScrollView } from 'react-native';
import { colors, shadow, touchMin } from '../theme';
import Touch from '../components/Touch';
import Icon from '../components/Icon';
import { Blobs } from '../components/Decor';
import { notify, toast } from '../notify';
import { cardEvent, sendOtp, verifyOtp } from '../api';
import { fullCardNumber, cardCvv } from '../bankData';
import { useResponsive } from '../useResponsive';

const cardColor = (i) => (i % 2 === 0 ? colors.primaryDark : colors.slate);

export default function CardsScreen({ profile, navigate, onBack, onProfile }) {
  const rsp = useResponsive();
  // Estado por tarjeta: congelada y numero revelado.
  const [frozen, setFrozen] = useState(() => Object.fromEntries((profile.frozen_cards || []).map((id) => [id, true])));
  const [revealed, setRevealed] = useState({});

  // Reactivar exige un código enviado al correo registrado (como las transferencias).
  const [unlock, setUnlock] = useState(null); // { id, info, code, busy }

  const requestCode = async (id) => {
    setUnlock({ id, info: null, code: '', busy: true });
    try {
      const info = await sendOtp(profile.email, 'card');
      setUnlock({ id, info, code: '', busy: false });
    } catch (e) {
      setUnlock(null);
      notify('Código de seguridad', e.message);
    }
  };

  const confirmUnlock = async () => {
    if (!/^\d{6}$/.test(unlock.code)) { notify('Código requerido', 'Escriba el código de 6 dígitos que enviamos a su correo.'); return; }
    setUnlock((u) => ({ ...u, busy: true }));
    let r;
    try {
      r = await verifyOtp(profile.email, unlock.code);
    } catch (e) {
      setUnlock((u) => ({ ...u, busy: false }));
      notify('Código de seguridad', 'No se pudo verificar el código. Intente de nuevo.');
      return;
    }
    if (!r.valid) {
      setUnlock((u) => ({ ...u, busy: false, code: '' }));
      notify('Código inválido', r.reason === 'expired'
        ? 'El código venció o ya fue usado. Pida uno nuevo.'
        : r.reason === 'blocked' ? 'Demasiados intentos fallidos. Pida un código nuevo.' : 'El código es incorrecto.');
      return;
    }
    setFrozen((s) => ({ ...s, [unlock.id]: false }));
    saveCard(unlock.id, 'unfreeze');
    setUnlock(null);
    toast('Tarjeta reactivada correctamente.', 'check');
  };

  const toggleFreeze = (id) => {
    if (frozen[id]) { requestCode(id); return; }
    setFrozen((s) => ({ ...s, [id]: true }));
    saveCard(id, 'freeze');
    if (unlock && unlock.id === id) setUnlock(null);
    toast('Tarjeta congelada: no se aceptarán consumos.', 'snow');
  };
  // Guarda el estado en el servidor: queda registrado y llega un aviso al correo del cliente.
  const saveCard = async (id, action) => {
    if (!profile.session) return;
    try {
      const saved = await cardEvent(profile.session, id, action);
      if (saved && onProfile) onProfile(saved);
    } catch (e) { /* el cambio local ya se aplicó */ }
  };
  const toggleReveal = (id) => setRevealed((s) => ({ ...s, [id]: !s[id] }));

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={styles.header}>
        <Blobs variant="header" />
        {onBack && (
          <Touch onPress={onBack} style={styles.back} accessibilityLabel="Volver" pressedStyle={{ opacity: 0.6 }}>
            <Icon name="chevronLeft" size={24} color="#fff" style={{ marginTop: -2 }} />
            <Text style={styles.backTxt}>Volver</Text>
          </Touch>
        )}
        <Text style={styles.title}>Mis tarjetas</Text>
      </View>
      <ScrollView contentContainerStyle={rsp.isDesktop ? styles.gridDesk : { padding: 16, paddingBottom: 56 }}>
        {profile.cards.map((c, i) => {
          const isFrozen = frozen[c.id];
          const isRevealed = revealed[c.id];
          const number = isRevealed ? fullCardNumber(c) : '•••• •••• •••• ' + c.number.slice(-4);
          return (
            <View key={c.id} style={rsp.isDesktop ? styles.cardCol : { marginBottom: 18 }}>
              <View style={[styles.card, { backgroundColor: cardColor(i) }, shadow, isFrozen && { opacity: 0.55 }]}>
                <Blobs variant="card" />
                <View style={styles.cardTop}>
                  <Text style={styles.cardName}>{c.name}</Text>
                  <Text style={styles.cardBrand}>{c.brand}</Text>
                </View>
                <Text style={styles.cardNumber}>{number}</Text>
                <View style={styles.cardBottom}>
                  <View>
                    <Text style={styles.cardMetaLabel}>Titular</Text>
                    <Text style={styles.cardMetaValue}>{profile.fullName}</Text>
                  </View>
                  <View>
                    <Text style={styles.cardMetaLabel}>Vence</Text>
                    <Text style={styles.cardMetaValue}>{c.expiry}</Text>
                  </View>
                  <View>
                    <Text style={styles.cardMetaLabel}>{isRevealed ? 'CVV' : 'Tipo'}</Text>
                    <Text style={styles.cardMetaValue}>{isRevealed ? cardCvv(c) : c.type}</Text>
                  </View>
                </View>
                {isFrozen && (
                  <View style={styles.frozenBadge}><Icon name="snow" size={12} color={colors.slate} style={{ marginRight: 4 }} /><Text style={styles.frozenTxt}>Congelada</Text></View>
                )}
              </View>

              {/* Controles de la tarjeta */}
              <View style={styles.controls}>
                <Touch
                  style={styles.ctrl}
                  onPress={() => toggleReveal(c.id)}
                  accessibilityLabel={isRevealed ? 'Ocultar número de tarjeta' : 'Ver número de tarjeta'}
                  hitSlop={0}
                >
                  <Icon name={isRevealed ? 'eyeOff' : 'eye'} size={18} color={colors.primary} />
                  <Text style={styles.ctrlTxt}>{isRevealed ? 'Ocultar' : 'Ver número'}</Text>
                </Touch>
                <Touch
                  style={styles.ctrl}
                  onPress={() => toggleFreeze(c.id)}
                  accessibilityLabel={isFrozen ? 'Reactivar tarjeta' : 'Congelar tarjeta'}
                  hitSlop={0}
                >
                  <Icon name={isFrozen ? 'unlock' : 'snow'} size={18} color={colors.primary} />
                  <Text style={styles.ctrlTxt}>{isFrozen ? 'Reactivar' : 'Congelar'}</Text>
                </Touch>
                <Touch
                  style={styles.ctrl}
                  onPress={() => navigate('limits', { cardId: c.id })}
                  accessibilityLabel="Límites de la tarjeta"
                  hitSlop={0}
                >
                  <Icon name="limits" size={18} color={colors.primary} />
                  <Text style={styles.ctrlTxt}>Límites</Text>
                </Touch>
              </View>

              {unlock && unlock.id === c.id && (
                <View style={[styles.unlockBox, shadow]}>
                  <Text style={styles.unlockTitle}>Reactivar {c.name}</Text>
                  {unlock.busy && !unlock.info ? (
                    <ActivityIndicator color={colors.primary} style={{ marginVertical: 12 }} />
                  ) : (
                    <>
                      <Text style={styles.unlockSub}>
                        {unlock.info?.sent
                          ? `Enviamos un código de 6 dígitos a ${unlock.info.masked}. Vence en 5 minutos; revise también spam.`
                          : unlock.info?.demo_code
                            ? `No pudimos enviar el correo. Código de demostración: ${unlock.info.demo_code}`
                            : 'Escriba el código que enviamos a su correo.'}
                      </Text>
                      <TextInput style={styles.unlockInput} value={unlock.code} maxLength={6}
                        onChangeText={(t) => setUnlock((u) => ({ ...u, code: t.replace(/\D/g, '') }))}
                        keyboardType="number-pad" inputMode="numeric" placeholder="••••••"
                        placeholderTextColor={colors.placeholder} accessibilityLabel="Código de seguridad" />
                      <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
                        <Touch style={[styles.unlockBtn, styles.unlockGhost]} onPress={() => requestCode(c.id)} hitSlop={0}>
                          <Text style={[styles.unlockBtnTxt, { color: colors.primary }]}>Reenviar</Text>
                        </Touch>
                        <Touch style={styles.unlockBtn} onPress={confirmUnlock} disabled={unlock.busy} hitSlop={0}>
                          {unlock.busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.unlockBtnTxt}>Reactivar</Text>}
                        </Touch>
                      </View>
                    </>
                  )}
                </View>
              )}
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { backgroundColor: colors.primary, overflow: 'hidden', borderBottomLeftRadius: 24, borderBottomRightRadius: 24, paddingTop: 48, paddingHorizontal: 20, paddingBottom: 20 },
  back: {
    flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', minHeight: touchMin, marginLeft: -6,
    paddingHorizontal: 6, paddingRight: 12, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.14)', marginBottom: 6,
  },
  backTxt: { color: '#fff', fontSize: 15, fontWeight: '600' },
  title: { color: '#fff', fontSize: 26, fontWeight: '800' },
  card: { borderRadius: 20, padding: 22, minHeight: 196, justifyContent: 'space-between', overflow: 'hidden' },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardName: { color: '#fff', fontSize: 16, fontWeight: '600' },
  cardBrand: { color: '#fff', fontSize: 16, fontWeight: 'bold', fontStyle: 'italic' },
  cardNumber: { color: '#fff', fontSize: 20, letterSpacing: 2, marginVertical: 24, fontVariant: ['tabular-nums'] },
  cardBottom: { flexDirection: 'row', justifyContent: 'space-between' },
  cardMetaLabel: { color: '#d7e0ea', fontSize: 11 },
  cardMetaValue: { color: '#fff', fontSize: 13, marginTop: 2, fontWeight: '500' },
  unlockBox: { backgroundColor: '#fff', borderRadius: 16, padding: 16, marginTop: 10 },
  unlockTitle: { fontSize: 15, fontWeight: '800', color: colors.text },
  unlockSub: { fontSize: 12, color: colors.muted, marginTop: 4, lineHeight: 17 },
  unlockInput: { backgroundColor: '#f8fafc', borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 12, fontSize: 22, letterSpacing: 8, textAlign: 'center', color: colors.text, marginTop: 10 },
  unlockBtn: { flex: 1, minHeight: touchMin, borderRadius: 12, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  unlockGhost: { backgroundColor: colors.softTint },
  unlockBtnTxt: { color: '#fff', fontWeight: '800', fontSize: 14 },
  frozenBadge: {
    position: 'absolute', top: 14, right: 14, backgroundColor: 'rgba(255,255,255,0.9)',
    borderRadius: 20, paddingHorizontal: 10, paddingVertical: 4, flexDirection: 'row', alignItems: 'center',
  },
  frozenTxt: { color: colors.slate, fontSize: 12, fontWeight: 'bold' },
  controls: {
    flexDirection: 'row', justifyContent: 'space-around', backgroundColor: '#fff',
    borderRadius: 14, paddingVertical: 12, marginTop: -2, ...shadow,
  },
  ctrl: { alignItems: 'center', justifyContent: 'center', flex: 1, minHeight: touchMin + 4 },
  ctrlTxt: { fontSize: 12, color: colors.text, marginTop: 4 },
  // Computadora: tarjetas en rejilla centrada en vez de estiradas a lo ancho.
  gridDesk: {
    padding: 24, paddingBottom: 56, maxWidth: 820, width: '100%', alignSelf: 'center',
    flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 20,
  },
  cardCol: { width: '47%', minWidth: 320 },
});
