import React, { useRef, useState } from 'react';
import { Pressable, Text } from 'react-native';

// Texto que abre el "modo jurado" al tocarlo 5 veces seguidas (como las
// "opciones de desarrollador" de Android). Un atacante normal no lo nota.
export default function SecretTap({ onUnlock, style, children, taps = 5 }) {
  const count = useRef(0);
  const timer = useRef(null);
  const [hint, setHint] = useState('');

  const onPress = () => {
    count.current += 1;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => { count.current = 0; setHint(''); }, 2000);
    const left = taps - count.current;
    if (left <= 0) {
      count.current = 0;
      setHint('');
      onUnlock();
    } else if (count.current >= 3) {
      setHint(`  ·  ${left} toque${left === 1 ? '' : 's'} más`);
    }
  };

  return (
    <Pressable onPress={onPress} accessible={false}>
      <Text style={style}>{children}{hint}</Text>
    </Pressable>
  );
}
