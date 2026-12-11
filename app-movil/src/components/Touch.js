import React from 'react';
import { Pressable } from 'react-native';

// Boton tactil comun de la app.
// - Usa Pressable (recomendado en RN moderno) con respuesta visual al tocar.
// - Se anuncia como "boton" a los lectores de pantalla.
// - Amplia el area tactil por defecto para controles pequenos.
const DEFAULT_SLOP = { top: 8, bottom: 8, left: 8, right: 8 };
// Al presionar: se atenua y se encoge un poco (transform no mueve el resto del layout).
const PRESSED = { opacity: 0.75, transform: [{ scale: 0.97 }] };

export default function Touch({
  style,
  pressedStyle,
  children,
  disabled,
  hitSlop = DEFAULT_SLOP,
  accessibilityRole = 'button',
  accessibilityState,
  ...rest
}) {
  return (
    <Pressable
      accessibilityRole={accessibilityRole}
      accessibilityState={{ disabled: !!disabled, ...accessibilityState }}
      disabled={disabled}
      hitSlop={hitSlop}
      style={({ pressed }) => [style, pressed && !disabled && (pressedStyle || PRESSED)]}
      {...rest}
    >
      {children}
    </Pressable>
  );
}
