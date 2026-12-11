import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, Text, View } from 'react-native';
import { colors, touchMin } from '../theme';
import Touch from './Touch';
import Icon from './Icon';
import { _setDialogListener } from '../notify';

const NATIVE = Platform.OS !== 'web';

// Dibuja los avisos (notify / ask) y los toasts de la app, con animación.
// Los avisos se muestran de a uno, en orden.
export default function DialogHost() {
  const [queue, setQueue] = useState([]);
  const [toastItem, setToastItem] = useState(null);
  const fade = useRef(new Animated.Value(0)).current;
  const toastV = useRef(new Animated.Value(0)).current;
  const toastTimer = useRef(null);

  useEffect(() => {
    _setDialogListener((item) => {
      if (item.kind === 'toast') {
        clearTimeout(toastTimer.current);
        setToastItem(item);
        toastV.setValue(0);
        Animated.spring(toastV, { toValue: 1, friction: 7, useNativeDriver: NATIVE }).start();
        toastTimer.current = setTimeout(() => {
          Animated.timing(toastV, { toValue: 0, duration: 220, useNativeDriver: NATIVE }).start(() => setToastItem(null));
        }, 2400);
      } else {
        setQueue((q) => [...q, item]);
      }
    });
    return () => _setDialogListener(null);
  }, []);

  const current = queue[0];
  useEffect(() => {
    if (!current) return;
    fade.setValue(0);
    Animated.timing(fade, { toValue: 1, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: NATIVE }).start();
  }, [current]);

  const press = (btn) => {
    Animated.timing(fade, { toValue: 0, duration: 150, useNativeDriver: NATIVE }).start(() => {
      setQueue((q) => q.slice(1));
      if (btn && btn.onPress) btn.onPress();
    });
  };

  const scale = fade.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] });
  const toastY = toastV.interpolate({ inputRange: [0, 1], outputRange: [-30, 0] });

  return (
    <>
      {current && (
        <Animated.View style={[styles.backdrop, { opacity: fade }]} accessibilityViewIsModal>
          <Animated.View style={[styles.box, { transform: [{ scale }] }]} accessibilityRole="alert">
            <View style={styles.badge}><Icon name="shieldCheck" size={22} color={colors.primary} /></View>
            <Text style={styles.title}>{current.title}</Text>
            {!!current.message && <Text style={styles.msg}>{current.message}</Text>}
            <View style={[styles.btnRow, (current.buttons || []).length > 2 && { flexDirection: 'column' }]}>
              {(current.buttons || [{ text: 'Aceptar' }]).map((b, i, arr) => {
                const primary = i === arr.length - 1 && b.style !== 'cancel';
                const danger = b.style === 'destructive';
                return (
                  <Touch
                    key={b.text}
                    onPress={() => press(b)}
                    style={[styles.btn, primary ? styles.btnPrimary : styles.btnGhost, danger && styles.btnDanger]}
                    hitSlop={0}
                  >
                    <Text style={[styles.btnTxt, primary ? { color: '#fff' } : { color: colors.primary }, danger && { color: '#fff' }]}>
                      {b.text}
                    </Text>
                  </Touch>
                );
              })}
            </View>
          </Animated.View>
        </Animated.View>
      )}
      {toastItem && (
        <Animated.View pointerEvents="none" style={[styles.toast, { opacity: toastV, transform: [{ translateY: toastY }] }]} accessibilityLiveRegion="polite">
          <View style={styles.toastIcon}><Icon name={toastItem.icon} size={14} color="#fff" /></View>
          <Text style={styles.toastTxt}>{toastItem.message}</Text>
        </Animated.View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(15,23,42,0.55)',
    alignItems: 'center', justifyContent: 'center', padding: 28, zIndex: 100, elevation: 100,
  },
  box: {
    width: '100%', maxWidth: 360, backgroundColor: '#fff', borderRadius: 22, padding: 22, alignItems: 'center',
    shadowColor: '#0f172a', shadowOpacity: 0.25, shadowRadius: 24, shadowOffset: { width: 0, height: 10 }, elevation: 20,
  },
  badge: {
    width: 48, height: 48, borderRadius: 24, backgroundColor: colors.softTint,
    alignItems: 'center', justifyContent: 'center', marginBottom: 10,
  },
  title: { fontSize: 17, fontWeight: '800', color: colors.text, textAlign: 'center' },
  msg: { fontSize: 14, color: colors.muted, textAlign: 'center', marginTop: 8, lineHeight: 20 },
  btnRow: { flexDirection: 'row', gap: 10, marginTop: 20, alignSelf: 'stretch' },
  btn: { flex: 1, minHeight: touchMin + 2, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  btnPrimary: { backgroundColor: colors.primary },
  btnGhost: { backgroundColor: colors.softTint },
  btnDanger: { backgroundColor: colors.red },
  btnTxt: { fontSize: 15, fontWeight: '700' },
  toast: {
    position: 'absolute', top: 48, alignSelf: 'center', zIndex: 101, elevation: 101,
    flexDirection: 'row', alignItems: 'center', backgroundColor: '#0f172a',
    paddingHorizontal: 16, paddingVertical: 11, borderRadius: 24, maxWidth: '90%',
  },
  toastIcon: {
    width: 22, height: 22, borderRadius: 11, backgroundColor: colors.accent,
    alignItems: 'center', justifyContent: 'center', marginRight: 10,
  },
  toastTxt: { color: '#fff', fontSize: 13, fontWeight: '600', flexShrink: 1 },
});
