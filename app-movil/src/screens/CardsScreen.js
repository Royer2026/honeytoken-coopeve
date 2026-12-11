import React, { useState } from 'react';
import { StyleSheet, Text, View, ScrollView, TouchableOpacity } from 'react-native';
import { colors, shadow } from '../theme';
import { notify } from '../notify';

const cardColor = (i) => (i % 2 === 0 ? colors.primaryDark : colors.slate);

export default function CardsScreen({ profile }) {
  // Estado por tarjeta: congelada y numero revelado.
  const [frozen, setFrozen] = useState({});
  const [revealed, setRevealed] = useState({});

  const toggleFreeze = (id) => {
    setFrozen((s) => {
      const next = { ...s, [id]: !s[id] };
      notify('Coopeve', next[id]
        ? 'Tarjeta congelada. No se podran realizar consumos hasta reactivarla.'
        : 'Tarjeta reactivada correctamente.');
      return next;
    });
  };
  const toggleReveal = (id) => setRevealed((s) => ({ ...s, [id]: !s[id] }));

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={styles.header}>
        <Text style={styles.title}>Mis tarjetas</Text>
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        {profile.cards.map((c, i) => {
          const isFrozen = frozen[c.id];
          const isRevealed = revealed[c.id];
          const number = isRevealed ? c.number : '•••• •••• •••• ' + c.number.slice(-4);
          return (
            <View key={c.id} style={{ marginBottom: 18 }}>
              <View style={[styles.card, { backgroundColor: cardColor(i) }, shadow, isFrozen && { opacity: 0.55 }]}>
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
                    <Text style={styles.cardMetaLabel}>Tipo</Text>
                    <Text style={styles.cardMetaValue}>{c.type}</Text>
                  </View>
                </View>
                {isFrozen && (
                  <View style={styles.frozenBadge}><Text style={styles.frozenTxt}>❄  Congelada</Text></View>
                )}
              </View>

              {/* Controles de la tarjeta */}
              <View style={styles.controls}>
                <TouchableOpacity style={styles.ctrl} onPress={() => toggleReveal(c.id)}>
                  <Text style={styles.ctrlIcon}>{isRevealed ? '🙈' : '👁'}</Text>
                  <Text style={styles.ctrlTxt}>{isRevealed ? 'Ocultar' : 'Ver numero'}</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.ctrl} onPress={() => toggleFreeze(c.id)}>
                  <Text style={styles.ctrlIcon}>{isFrozen ? '🔓' : '❄'}</Text>
                  <Text style={styles.ctrlTxt}>{isFrozen ? 'Reactivar' : 'Congelar'}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.ctrl}
                  onPress={() => notify('Coopeve', 'Configuracion de limites: funcion no disponible en esta version.')}
                >
                  <Text style={styles.ctrlIcon}>⚙️</Text>
                  <Text style={styles.ctrlTxt}>Limites</Text>
                </TouchableOpacity>
              </View>
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { backgroundColor: colors.primary, paddingTop: 54, paddingHorizontal: 20, paddingBottom: 20 },
  title: { color: '#fff', fontSize: 22, fontWeight: 'bold' },
  card: { borderRadius: 18, padding: 22, minHeight: 190, justifyContent: 'space-between' },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardName: { color: '#fff', fontSize: 16, fontWeight: '600' },
  cardBrand: { color: '#fff', fontSize: 16, fontWeight: 'bold', fontStyle: 'italic' },
  cardNumber: { color: '#fff', fontSize: 20, letterSpacing: 2, marginVertical: 24 },
  cardBottom: { flexDirection: 'row', justifyContent: 'space-between' },
  cardMetaLabel: { color: '#cbd5e1', fontSize: 10 },
  cardMetaValue: { color: '#fff', fontSize: 13, marginTop: 2, fontWeight: '500' },
  frozenBadge: {
    position: 'absolute', top: 14, right: 14, backgroundColor: 'rgba(255,255,255,0.9)',
    borderRadius: 20, paddingHorizontal: 10, paddingVertical: 4,
  },
  frozenTxt: { color: colors.slate, fontSize: 12, fontWeight: 'bold' },
  controls: {
    flexDirection: 'row', justifyContent: 'space-around', backgroundColor: '#fff',
    borderRadius: 14, paddingVertical: 12, marginTop: -2, ...shadow,
  },
  ctrl: { alignItems: 'center', flex: 1 },
  ctrlIcon: { fontSize: 18, marginBottom: 4 },
  ctrlTxt: { fontSize: 12, color: colors.text },
});
