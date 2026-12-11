import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, touchMin } from '../theme';
import Touch from './Touch';
import Icon from './Icon';
import { Blobs } from './Decor';

// Encabezado verde con botón "Volver" (y opcionalmente "Inicio").
export default function ScreenHeader({ title, sub, onBack, onHome, backLabel = 'Volver', bg, children, right }) {
  return (
    <View style={[styles.header, bg && { backgroundColor: bg }]}>
      <Blobs variant="header" />
      {(onBack || onHome) && (
        <View style={styles.navRow}>
          {onBack ? (
            <Touch onPress={onBack} style={styles.back} accessibilityLabel={backLabel} pressedStyle={{ opacity: 0.6 }}>
              <Icon name="chevronLeft" size={24} color="#fff" style={{ marginRight: 2, marginTop: -2 }} />
              <Text style={styles.backTxt}>{backLabel}</Text>
            </Touch>
          ) : <View />}
          {onHome && (
            <Touch onPress={onHome} style={styles.homeBtn} accessibilityLabel="Ir a Inicio" pressedStyle={{ opacity: 0.6 }}>
              <Icon name="home" size={18} color="#fff" />
            </Touch>
          )}
        </View>
      )}
      <View style={styles.titleRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title} accessibilityRole="header">{title}</Text>
          {!!sub && <Text style={styles.sub}>{sub}</Text>}
        </View>
        {right}
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    backgroundColor: colors.primary, paddingTop: 48, paddingHorizontal: 20, paddingBottom: 20,
    overflow: 'hidden', borderBottomLeftRadius: 24, borderBottomRightRadius: 24,
  },
  navRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4, marginLeft: -6 },
  back: {
    flexDirection: 'row', alignItems: 'center', minHeight: touchMin, paddingHorizontal: 6, paddingRight: 12,
    borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.14)',
  },
  backTxt: { color: '#fff', fontSize: 15, fontWeight: '600' },
  homeBtn: {
    width: touchMin, height: touchMin, borderRadius: touchMin / 2, backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center', justifyContent: 'center',
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', marginTop: 6 },
  title: { color: '#fff', fontSize: 26, fontWeight: '800' },
  sub: { color: colors.onPrimarySoft, fontSize: 13, marginTop: 2 },
});
