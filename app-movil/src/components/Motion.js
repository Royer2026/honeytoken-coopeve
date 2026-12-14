import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, AccessibilityInfo, Platform, StyleSheet, View } from 'react-native';

// Animaciones de la app con la API Animated de React Native (sin dependencias extra).
// En el telefono corren en el hilo nativo (useNativeDriver); en web no existe ese hilo.
const NATIVE = Platform.OS !== 'web';

// Tiempos compartidos (tokens de movimiento).
export const motion = {
  enter: 320,     // entrada de pantallas y tarjetas
  stagger: 70,    // separacion entre elementos de una lista
  press: 110,     // respuesta al tocar
  pop: 420,       // confirmaciones (comprobante)
};

// Respeta la opcion del sistema "Reducir movimiento".
export function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled?.()
      .then((v) => alive && setReduced(!!v))
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', (v) => setReduced(!!v));
    return () => { alive = false; sub?.remove?.(); };
  }, []);
  return reduced;
}

// Entrada suave: aparece y sube unos pixeles. `delay` permite escalonar listas.
export function FadeIn({ delay = 0, offset = 12, duration = motion.enter, style, children }) {
  const reduced = useReducedMotion();
  const v = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reduced) { v.setValue(1); return undefined; }
    const anim = Animated.timing(v, {
      toValue: 1,
      duration,
      delay,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: NATIVE,
    });
    anim.start();
    return () => anim.stop();
  }, [reduced]);

  const translateY = v.interpolate({ inputRange: [0, 1], outputRange: [offset, 0] });
  return (
    <Animated.View style={[style, { opacity: v, transform: [{ translateY }] }]}>
      {children}
    </Animated.View>
  );
}

// "Pop" para confirmaciones (ej. el check del comprobante).
export function PopIn({ delay = 120, style, children }) {
  const reduced = useReducedMotion();
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduced) { v.setValue(1); return; }
    Animated.spring(v, { toValue: 1, delay, friction: 5, tension: 120, useNativeDriver: NATIVE }).start();
  }, [reduced]);
  const scale = v.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] });
  return <Animated.View style={[style, { opacity: v, transform: [{ scale }] }]}>{children}</Animated.View>;
}

// ---------- Nieve (modo navideno) ----------
// Copos que caen detras del contenido; no reciben toques.
// Con "Reducir movimiento" activado se muestran quietos.
function Flake({ height, x, size, duration, delay, sway, reduced }) {
  const v = useRef(new Animated.Value(reduced ? Math.random() : 0)).current;

  useEffect(() => {
    if (reduced || !height) return undefined;
    v.setValue(0);
    const loop = Animated.loop(
      Animated.timing(v, { toValue: 1, duration, delay, easing: Easing.linear, useNativeDriver: NATIVE })
    );
    loop.start();
    return () => loop.stop();
  }, [height, reduced]);

  const translateY = v.interpolate({ inputRange: [0, 1], outputRange: [-size * 2, height + size] });
  const translateX = v.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: [0, sway, 0, -sway, 0] });
  const opacity = v.interpolate({ inputRange: [0, 0.1, 0.85, 1], outputRange: [0, 0.9, 0.9, 0] });

  return (
    <Animated.Text
      style={{
        position: 'absolute', left: x, top: 0, fontSize: size, color: '#ffffff',
        opacity: reduced ? 0.6 : opacity,
        transform: [{ translateY }, { translateX }],
      }}
    >
      {'❄︎'}
    </Animated.Text>
  );
}

export function Snowfall({ count = 16, style }) {
  // Decoracion navidena: la nieve cae siempre, aunque el sistema tenga
  // activado "Reducir movimiento" o el ahorro de energia.
  const reduced = false;
  const [box, setBox] = useState({ w: 0, h: 0 });
  // Parametros aleatorios fijos por copo (no cambian en cada render).
  const flakes = useRef(
    Array.from({ length: count }, (_, i) => ({
      key: i,
      xr: Math.random(),
      size: 8 + Math.random() * 8,
      duration: 6000 + Math.random() * 6000,
      delay: Math.random() * 5000,
      sway: 6 + Math.random() * 14,
    }))
  ).current;

  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, { overflow: 'hidden' }, style]}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        if (width !== box.w || height !== box.h) setBox({ w: width, h: height });
      }}
    >
      {box.h > 0 && flakes.map((f) => (
        <Flake
          key={f.key}
          height={box.h}
          x={f.xr * Math.max(box.w - 16, 0)}
          size={f.size}
          duration={f.duration}
          delay={f.delay}
          sway={f.sway}
          reduced={reduced}
        />
      ))}
    </View>
  );
}

// Transición entre pantallas: entra deslizándose desde la derecha (avanzar)
// o desde la izquierda (volver), con un fundido.
export function SlideIn({ direction = 1, style, children }) {
  const reduced = useReducedMotion();
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduced) { v.setValue(1); return undefined; }
    const anim = Animated.timing(v, { toValue: 1, duration: 280, easing: Easing.out(Easing.cubic), useNativeDriver: NATIVE });
    anim.start();
    return () => anim.stop();
  }, [reduced]);
  const translateX = v.interpolate({ inputRange: [0, 1], outputRange: [direction * 46, 0] });
  const opacity = v.interpolate({ inputRange: [0, 0.6, 1], outputRange: [0, 1, 1] });
  return <Animated.View style={[style, { opacity, transform: [{ translateX }] }]}>{children}</Animated.View>;
}
