import React from 'react';
import { StyleSheet, Text, View, ScrollView } from 'react-native';
import { colors, shadow } from '../theme';

const cardColor = (i) => (i % 2 === 0 ? ['#0046b8', '#00338a'] : ['#1e293b', '#0f172a']);

export default function CardsScreen({ profile }) {
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={styles.header}>
        <Text style={styles.title}>Mis tarjetas</Text>
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        {profile.cards.map((c, i) => (
          <View key={c.id} style={[styles.card, { backgroundColor: cardColor(i)[0] }, shadow]}>
            <View style={styles.cardTop}>
              <Text style={styles.cardName}>{c.name}</Text>
              <Text style={styles.cardBrand}>{c.brand}</Text>
            </View>
            <Text style={styles.cardNumber}>{c.number}</Text>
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
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { backgroundColor: colors.primary, paddingTop: 54, paddingHorizontal: 20, paddingBottom: 20 },
  title: { color: '#fff', fontSize: 22, fontWeight: 'bold' },
  card: { borderRadius: 18, padding: 22, marginBottom: 18, minHeight: 190, justifyContent: 'space-between' },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardName: { color: '#fff', fontSize: 16, fontWeight: '600' },
  cardBrand: { color: '#fff', fontSize: 16, fontWeight: 'bold', fontStyle: 'italic' },
  cardNumber: { color: '#fff', fontSize: 20, letterSpacing: 2, marginVertical: 24 },
  cardBottom: { flexDirection: 'row', justifyContent: 'space-between' },
  cardMetaLabel: { color: '#cbd5e1', fontSize: 10 },
  cardMetaValue: { color: '#fff', fontSize: 13, marginTop: 2, fontWeight: '500' },
});
