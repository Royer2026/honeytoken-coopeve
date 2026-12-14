import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, Text, View } from 'react-native';
import { useReducedMotion } from './Motion';
const NATIVE = Platform.OS !== 'web';

// ---------- Formas decorativas ----------
// Circulos translucidos que dan profundidad a encabezados y tarjetas
// (efecto tipo "degradado" sin librerias extra). No reciben toques.
const PRESETS = {
  header: [
    { size: 260, top: -120, right: -80, color: 'rgba(255,255,255,0.08)' },
    { size: 180, top: 40, right: 60, color: 'rgba(255,255,255,0.05)' },
    { size: 220, bottom: -140, left: -70, color: 'rgba(0,0,0,0.10)' },
  ],
  card: [
    { size: 200, top: -90, right: -60, color: 'rgba(255,255,255,0.10)' },
    { size: 140, bottom: -70, right: 50, color: 'rgba(255,255,255,0.06)' },
    { size: 120, bottom: -60, left: -40, color: 'rgba(0,0,0,0.12)' },
  ],
  login: [
    { size: 340, top: -140, left: -120, color: 'rgba(255,255,255,0.07)' },
    { size: 260, top: 120, right: -140, color: 'rgba(255,255,255,0.05)' },
    { size: 300, bottom: -120, left: -60, color: 'rgba(0,0,0,0.12)' },
  ],
};

export function Blobs({ variant = 'header' }) {
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={StyleSheet.absoluteFill}>
      {PRESETS[variant].map((b, i) => {
        const { size, color, ...pos } = b;
        return (
          <View key={i} style={{ position: 'absolute', width: size, height: size, borderRadius: size / 2, backgroundColor: color, ...pos }} />
        );
      })}
    </View>
  );
}

// ---------- Luces navidenas ----------
// Una guirnalda de foquitos de colores que parpadean en secuencia.
const BULB_COLORS = ['#ef4444', '#facc15', '#22c55e', '#38bdf8', '#f97316'];

function Bulb({ color, index, reduced }) {
  const v = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (reduced) return undefined;
    const loop = Animated.loop(Animated.sequence([
      Animated.delay((index % 5) * 180),
      Animated.timing(v, { toValue: 0.35, duration: 500, easing: Easing.inOut(Easing.quad), useNativeDriver: NATIVE }),
      Animated.timing(v, { toValue: 1, duration: 500, easing: Easing.inOut(Easing.quad), useNativeDriver: NATIVE }),
      Animated.delay((4 - (index % 5)) * 180),
    ]));
    loop.start();
    return () => loop.stop();
  }, [reduced]);

  // Los foquitos alternan altura para simular el cable colgando.
  const drop = index % 2 === 0 ? 4 : 10;
  return (
    <View style={{ alignItems: 'center', marginTop: drop }}>
      <View style={styles.socket} />
      <Animated.View style={[styles.bulb, { backgroundColor: color, opacity: v, shadowColor: color }]} />
    </View>
  );
}

export function Lights({ count = 14, style }) {
  // Decoracion navidena: los foquitos siempre parpadean, aunque el sistema
  // tenga activado "Reducir movimiento" o el ahorro de energia.
  const reduced = false;
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={[styles.lights, style]}>
      <View style={styles.wire} />
      {Array.from({ length: count }, (_, i) => (
        <Bulb key={i} index={i} color={BULB_COLORS[i % BULB_COLORS.length]} reduced={reduced} />
      ))}
    </View>
  );
}

// ---------- Numero animado ----------
// Cuenta desde 0 hasta el valor (ej. el saldo) al aparecer.
export function CountUp({ value, format = (n) => String(n), duration = 900, style, ...rest }) {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(reduced ? value : 0);
  useEffect(() => {
    if (reduced) { setShown(value); return undefined; }
    const v = new Animated.Value(0);
    const id = v.addListener(({ value: n }) => setShown(n));
    const anim = Animated.timing(v, { toValue: value, duration, easing: Easing.out(Easing.cubic), useNativeDriver: false });
    anim.start(() => setShown(value));
    return () => { anim.stop(); v.removeListener(id); };
  }, [value, reduced]);
  return <Text style={style} {...rest}>{format(shown)}</Text>;
}

const styles = StyleSheet.create({
  lights: {
    flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 10, height: 30,
  },
  wire: {
    position: 'absolute', left: 0, right: 0, top: 7, height: 2, borderRadius: 1,
    backgroundColor: 'rgba(15,23,42,0.35)',
  },
  socket: { width: 4, height: 4, backgroundColor: '#334155', borderRadius: 1 },
  bulb: {
    width: 9, height: 13, borderRadius: 6,
    shadowOpacity: 0.9, shadowRadius: 6, shadowOffset: { width: 0, height: 0 }, elevation: 3,
  },
});
