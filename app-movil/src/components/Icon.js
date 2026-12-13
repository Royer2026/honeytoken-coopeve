import React from 'react';
import { Text, View } from 'react-native';
import { colors, iconSize } from '../theme';

// Todos los iconos de la app en un solo lugar (no hay librería de iconos instalada).
//
// Hay dos tipos:
//  - MONO: símbolos simples (flechas, check, cerrar...). Se pintan del color pedido.
//  - EMOJI: objetos (tarjeta, campana, candado...). Se muestran siempre como emoji
//    a color, que se ve igual en iPhone, Android y navegador. Antes se forzaban a
//    "modo texto" y algunos equipos los dibujaban como símbolos raros (✱).
//
// Para pasar a iconos vectoriales: `npx expo install @expo/vector-icons` y cambiar
// solo este archivo; las pantallas no cambian.
const MONO = {
  home: '⌂', list: '≡', menu: '☰', transfer: '⇄',
  arrowUp: '↑', arrowDown: '↓', arrowRight: '→',
  chevronRight: '›', chevronLeft: '‹', check: '✓', close: '✕',
  plus: '+', minus: '−', help: '?',
};

const EMOJI = {
  card: '💳', phone: '📲', receipt: '🧾', bell: '🔔', eye: '👁️', eyeOff: '👁️',
  piggy: '🐷', bank: '🏦', cash: '💵', search: '🔍', lock: '🔒', unlock: '🔓',
  fingerprint: '👆', snow: '❄️', settings: '⚙️', user: '👤', shield: '🛡️',
  shieldCheck: '🛡️', server: '🖥️', logout: '🚪', limits: '📊', gift: '🎁',
  star: '⭐', copy: '📋', share: '📤', download: '📄', qr: '🔳', contacts: '👥',
  info: 'ℹ️', flag: '🚩', bolt: '⚡', water: '💧', wifi: '🌐', mobile: '📱',
  tv: '📺', cart: '🛒', fuel: '⛽', health: '💊', salary: '💼', globe: '🌎',
  calendar: '📅', car: '🚗', house: '🏠', loan: '💰', location: '📍', chat: '💬', clock: '⏱️', sparkle: '✨',
};

// Por defecto los iconos son decorativos (van junto a un texto visible) y se
// ocultan al lector de pantalla. Si un icono va solo, el control que lo
// contiene debe llevar su propio accessibilityLabel.
export default function Icon({ name, size = iconSize.md, color = colors.text, style }) {
  const hidden = { accessible: false, importantForAccessibility: 'no', accessibilityElementsHidden: true };
  if (MONO[name]) {
    return (
      <Text {...hidden} style={[{ fontSize: size, color, lineHeight: Math.round(size * 1.25), textAlign: 'center', fontWeight: '700' }, style]}>
        {MONO[name] + '︎'}
      </Text>
    );
  }
  const glyph = EMOJI[name] || '•';
  const emoji = (
    <Text {...hidden} style={[{ fontSize: size * 0.92, lineHeight: Math.round(size * 1.25), textAlign: 'center' }, style]}>
      {glyph}
    </Text>
  );
  if (name !== 'eyeOff') return emoji;
  // "Ocultar": ojo tachado con una línea diagonal.
  return (
    <View {...hidden} style={{ alignItems: 'center', justifyContent: 'center' }}>
      {emoji}
      <View style={{
        position: 'absolute', width: size * 1.1, height: 2.5, borderRadius: 2,
        backgroundColor: color === '#fff' || color === '#ffffff' ? '#fff' : colors.red,
        transform: [{ rotate: '-40deg' }],
      }} />
    </View>
  );
}
