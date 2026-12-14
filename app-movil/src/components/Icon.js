import React from 'react';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { colors, iconSize } from '../theme';

// Todos los iconos de la app en un solo lugar. Son iconos vectoriales de línea
// (Ionicons y Material Community, de @expo/vector-icons), como los de las apps
// de bancos: se ven nítidos en cualquier tamaño y toman el color que se pida.
// Las pantallas usan nombres propios ("card", "piggy"...), así que para cambiar
// un icono basta con editar esta tabla.
const ION = {
  home: 'home-outline', list: 'list-outline', menu: 'grid-outline', transfer: 'swap-horizontal-outline',
  arrowUp: 'arrow-up', arrowDown: 'arrow-down', arrowRight: 'arrow-forward',
  chevronRight: 'chevron-forward', chevronLeft: 'chevron-back', check: 'checkmark', close: 'close',
  plus: 'add', minus: 'remove', help: 'help-circle-outline', info: 'information-circle-outline',
  card: 'card-outline', phone: 'phone-portrait-outline', receipt: 'receipt-outline',
  bell: 'notifications-outline', eye: 'eye-outline', eyeOff: 'eye-off-outline',
  cash: 'cash-outline', search: 'search-outline', lock: 'lock-closed-outline', unlock: 'lock-open-outline',
  fingerprint: 'finger-print-outline', snow: 'snow-outline', settings: 'settings-outline',
  user: 'person-outline', shield: 'shield-outline', shieldCheck: 'shield-checkmark-outline',
  server: 'server-outline', logout: 'log-out-outline', limits: 'stats-chart-outline', gift: 'gift-outline',
  star: 'star-outline', copy: 'copy-outline', share: 'share-outline', download: 'download-outline',
  qr: 'qr-code-outline', contacts: 'people-outline', flag: 'flag-outline', bolt: 'flash-outline',
  water: 'water-outline', wifi: 'wifi-outline', mobile: 'phone-portrait-outline', tv: 'tv-outline',
  cart: 'cart-outline', salary: 'briefcase-outline', globe: 'globe-outline', calendar: 'calendar-outline',
  car: 'car-outline', house: 'home-outline', location: 'location-outline',
  chat: 'chatbubble-ellipses-outline', clock: 'time-outline', sparkle: 'sparkles-outline', call: 'call-outline',
};

// Los que no tienen un buen equivalente en Ionicons.
const MCI = {
  piggy: 'piggy-bank-outline', bank: 'bank-outline', fuel: 'gas-station-outline',
  health: 'pill', loan: 'hand-coin-outline', coop: 'account-group-outline',
};

// Por defecto los iconos son decorativos (van junto a un texto visible) y se
// ocultan al lector de pantalla. Si un icono va solo, el control que lo
// contiene debe llevar su propio accessibilityLabel.
export default function Icon({ name, size = iconSize.md, color = colors.text, style }) {
  const hidden = { accessible: false, importantForAccessibility: 'no', accessibilityElementsHidden: true };
  if (MCI[name]) {
    return <MaterialCommunityIcons {...hidden} name={MCI[name]} size={size} color={color} style={style} />;
  }
  return <Ionicons {...hidden} name={ION[name] || 'ellipse-outline'} size={size} color={color} style={style} />;
}
