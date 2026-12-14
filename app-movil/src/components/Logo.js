import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

// Logo de Coopeve: emblema verde con un anillo "C" blanco abierto y un rombo
// dorado (el "ahorro" que la cooperativa protege). Dibujado con vistas, sin
// imágenes, para que se vea nítido en cualquier tamaño.
export function LogoMark({ size = 76, light = false, hat = true }) {
  const ring = size * 0.56;
  const stroke = Math.max(3, size * 0.11);
  const gem = size * 0.17;
  return (
    // Contenedor sin recorte: el emblema recorta su brillo, pero el gorrito
    // navideño puede sobresalir por arriba.
    <View style={{ width: size, height: size }} accessibilityElementsHidden importantForAccessibility="no">
      <View
        style={[styles.mark, {
          width: size, height: size, borderRadius: size * 0.3,
          backgroundColor: light ? '#ffffff' : '#0e7a3a',
        }]}
      >
        {/* brillo diagonal */}
        <View style={[styles.shine, {
          width: size * 1.1, height: size * 0.7, borderRadius: size,
          top: -size * 0.35, left: -size * 0.3,
          backgroundColor: light ? 'rgba(14,122,58,0.07)' : 'rgba(255,255,255,0.14)',
        }]} />
        <View style={[styles.shine, {
          width: size * 0.9, height: size * 0.9, borderRadius: size,
          bottom: -size * 0.5, right: -size * 0.4,
          backgroundColor: light ? 'rgba(14,122,58,0.06)' : 'rgba(0,0,0,0.14)',
        }]} />
        {/* anillo "C" abierto a la derecha */}
        <View style={{
          width: ring, height: ring, borderRadius: ring / 2, borderWidth: stroke,
          borderColor: light ? '#0e7a3a' : '#ffffff', borderRightColor: 'transparent',
          transform: [{ rotate: '-45deg' }],
        }} />
        {/* rombo dorado en la abertura */}
        <View style={{
          position: 'absolute', width: gem, height: gem, borderRadius: gem * 0.18,
          backgroundColor: '#f5c542', right: size * 0.2, top: size * 0.5 - gem / 2,
          transform: [{ rotate: '45deg' }],
          borderWidth: Math.max(1, size * 0.02), borderColor: light ? '#ffffff' : '#0e7a3a',
        }} />
      </View>
      {hat && <ChristmasHat size={size} />}
    </View>
  );
}

// Gorrito de Navidad apoyado en la esquina superior del emblema. Dibujado con
// vistas (sin imágenes) para que se vea nítido en cualquier tamaño.
function ChristmasHat({ size }) {
  const S = (n) => size * n;
  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute', top: -S(0.30), left: S(0.12),
        width: S(0.62), height: S(0.56),
        transform: [{ rotate: '-16deg' }],
      }}
    >
      {/* cono rojo del gorro (punta hacia arriba) */}
      <View style={{
        position: 'absolute', bottom: S(0.07), left: S(0.08),
        width: 0, height: 0,
        borderLeftWidth: S(0.20), borderRightWidth: S(0.20), borderBottomWidth: S(0.40),
        borderLeftColor: 'transparent', borderRightColor: 'transparent', borderBottomColor: '#d42a2a',
      }} />
      {/* banda blanca de la base */}
      <View style={{
        position: 'absolute', bottom: 0, left: 0,
        width: S(0.56), height: S(0.15), borderRadius: S(0.075),
        backgroundColor: '#ffffff',
        borderWidth: Math.max(1, S(0.012)), borderColor: '#e6edf0',
      }} />
      {/* pompón blanco en la punta */}
      <View style={{
        position: 'absolute', top: 0, left: S(0.19),
        width: S(0.18), height: S(0.18), borderRadius: S(0.09),
        backgroundColor: '#ffffff',
        borderWidth: Math.max(1, S(0.012)), borderColor: '#e6edf0',
      }} />
    </View>
  );
}

// Logo completo: emblema + nombre.
export default function Logo({ size = 76, subtitle, dark = false }) {
  return (
    <View style={{ alignItems: 'center' }} accessible accessibilityLabel="Coopeve">
      <View style={[styles.halo, { padding: size * 0.08, borderRadius: size * 0.38 }]}>
        <LogoMark size={size} light />
      </View>
      <Text style={[styles.word, { fontSize: size * 0.42, color: dark ? '#0e7a3a' : '#fff' }]}>
        coop<Text style={{ color: dark ? '#b8860b' : '#f5c542' }}>eve</Text>
      </Text>
      {!!subtitle && <Text style={[styles.sub, { color: dark ? '#475569' : '#e3f5ea' }]}>{subtitle}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  mark: {
    alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
    shadowColor: '#022c14', shadowOpacity: 0.3, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 8,
  },
  shine: { position: 'absolute' },
  halo: { backgroundColor: 'rgba(255,255,255,0.16)', marginBottom: 12 },
  word: { fontWeight: '900', letterSpacing: -0.5 },
  sub: { fontSize: 13, fontWeight: '600', letterSpacing: 2.5, marginTop: 2, textTransform: 'uppercase' },
});
