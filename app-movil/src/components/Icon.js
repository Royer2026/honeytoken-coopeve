import React from 'react';
import { Text } from 'react-native';
import { colors, iconSize } from '../theme';

// Todos los iconos de la app en un solo lugar.
// Hoy se dibujan con simbolos de texto (no hay libreria de iconos instalada).
// Para pasar a iconos vectoriales: instalar @expo/vector-icons y cambiar
// solo este archivo (render con <Ionicons name={...} />); las pantallas no cambian.
const GLYPHS = {
  home: '⌂',
  list: '≡',
  card: '💳',
  menu: '☰',
  transfer: '⇄',
  phone: '📲',
  receipt: '🧾',
  bell: '🔔',
  eye: '👁',
  eyeOff: '🙈',
  arrowUp: '↑',
  arrowDown: '↓',
  piggy: '🐷',
  bank: '🏦',
  cash: '💵',
  chevronRight: '›',
  chevronLeft: '‹',
  check: '✓',
  close: '✕',
  search: '⌕',
  lock: '🔒',
  unlock: '🔓',
  fingerprint: '☝',
  snow: '❄',
  settings: '⚙',
  user: '👤',
  shield: '🛡',
  help: '?',
  server: '⚙',
  logout: '⎋',
};

// U+FE0E (selector de texto) pide la version monocroma (texto) del simbolo en vez del emoji a color.
// Por defecto los iconos son decorativos (van junto a un texto visible) y se
// ocultan al lector de pantalla. Si un icono va solo, el control que lo
// contiene debe llevar su propio accessibilityLabel.
export default function Icon({ name, size = iconSize.md, color = colors.text, style }) {
  return (
    <Text
      accessible={false}
      importantForAccessibility="no"
      accessibilityElementsHidden
      style={[{ fontSize: size, color, lineHeight: Math.round(size * 1.25), textAlign: 'center' }, style]}
    >
      {(GLYPHS[name] || '•') + '︎'}
    </Text>
  );
}
