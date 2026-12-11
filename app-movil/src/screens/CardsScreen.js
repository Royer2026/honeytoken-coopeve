import React, { useState } from 'react';
import { StyleSheet, Text, View, ScrollView } from 'react-native';
import { colors, shadow, touchMin } from '../theme';
import Touch from '../components/Touch';
import Icon from '../components/Icon';
import { Blobs } from '../components/Decor';
import { toast } from '../notify';
import { fullCardNumber, cardCvv } from '../bankData';

const cardColor = (i) => (i % 2 === 0 ? colors.primaryDark : colors.slate);

export default function CardsScreen({ profile, navigate, onBack }) {
  // Estado por tarjeta: congelada y numero revelado.
  const [frozen, setFrozen] = useState({});
  const [revealed, setRevealed] = useState({});

  const toggleFreeze = (id) => {
    const willFreeze = !frozen[id];
    setFrozen((s) => ({ ...s, [id]: willFreeze }));
    toast(willFreeze ? 'Tarjeta congelada: no se aceptarán consumos.' : 'Tarjeta reactivada correctamente.', willFreeze ? 'snow' : 'check');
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
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 56 }}>
        {profile.cards.map((c, i) => {
          const isFrozen = frozen[c.id];
          const isRevealed = revealed[c.id];
          const number = isRevealed ? fullCardNumber(c) : '•••• •••• •••• ' + c.number.slice(-4);
          return (
            <View key={c.id} style={{ marginBottom: 18 }}>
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
});
