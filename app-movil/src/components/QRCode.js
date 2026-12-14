import React, { useMemo } from 'react';
import { View } from 'react-native';
import QR from 'qrcode/lib/core/qrcode';

// Código QR real (se puede escanear con la cámara de cualquier teléfono).
// Se dibuja con filas de cuadritos de tamaño entero para que no queden rayas
// entre módulos, con margen blanco alrededor como pide el estándar.
export default function QRCode({ value, size = 210, color = '#0f172a' }) {
  const rows = useMemo(() => {
    const m = QR.create(value, { errorCorrectionLevel: 'M' }).modules;
    const n = m.size;
    return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => !!m.data[r * n + c]));
  }, [value]);
  const n = rows.length;
  const quiet = 2;
  const cell = Math.max(2, Math.floor(size / (n + quiet * 2)));
  const pad = cell * quiet;
  return (
    <View style={{ padding: pad, backgroundColor: '#fff' }} accessibilityRole="image" accessibilityLabel="Código QR de cobro">
      {rows.map((row, r) => (
        <View key={r} style={{ flexDirection: 'row' }}>
          {row.map((on, c) => (
            <View key={c} style={{ width: cell, height: cell, backgroundColor: on ? color : '#fff' }} />
          ))}
        </View>
      ))}
    </View>
  );
}
