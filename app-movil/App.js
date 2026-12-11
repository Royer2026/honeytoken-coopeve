import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View, StatusBar, Platform } from 'react-native';
import { colors, touchMin } from './src/theme';
import Touch from './src/components/Touch';
import Icon from './src/components/Icon';
import { FadeIn } from './src/components/Motion';
import { notify } from './src/notify';

import LoginScreen from './src/screens/LoginScreen';
import RegisterScreen from './src/screens/RegisterScreen';
import HomeScreen from './src/screens/HomeScreen';
import MovementsScreen from './src/screens/MovementsScreen';
import CardsScreen from './src/screens/CardsScreen';
import MoreScreen from './src/screens/MoreScreen';
import TransferScreen from './src/screens/TransferScreen';
import RestrictedScreen from './src/screens/RestrictedScreen';
import SettingsScreen from './src/screens/SettingsScreen';
import HoneyDemoScreen from './src/screens/HoneyDemoScreen';
import { currentTrapPath } from './src/webTrap';

// Ruta trampa visitada en la pagina web (ej. /admin); null en la app movil.
const TRAP_PATH = currentTrapPath();

// Cierre de sesion automatico por inactividad (como en la banca real).
const IDLE_MS = 5 * 60 * 1000;

const TABS = [
  { id: 'home', label: 'Inicio', icon: 'home' },
  { id: 'movements', label: 'Movimientos', icon: 'list' },
  { id: 'cards', label: 'Tarjetas', icon: 'card' },
  { id: 'more', label: 'Más', icon: 'menu' },
];

export default function App() {
  const [profile, setProfile] = useState(null);
  const [authScreen, setAuthScreen] = useState('login'); // 'login' | 'register'
  const [tab, setTab] = useState('home');
  const [overlay, setOverlay] = useState(null); // 'transfer' | null

  const navigate = (name) => {
    if (TABS.some((t) => t.id === name)) {
      setOverlay(null);
      setTab(name);
    } else {
      setOverlay(name);
    }
  };
  const goBack = () => setOverlay(null);

  const logout = () => {
    setProfile(null);
    setAuthScreen('login');
    setTab('home');
    setOverlay(null);
  };

  // --- Inactividad: cualquier toque, tecla o movimiento reinicia el reloj ---
  const lastActive = useRef(Date.now());
  const markActive = () => { lastActive.current = Date.now(); };
  useEffect(() => {
    if (!profile) return undefined;
    markActive();
    const id = setInterval(() => {
      if (Date.now() - lastActive.current > IDLE_MS) {
        logout();
        notify('Sesión cerrada', 'Por su seguridad, la sesión se cerró tras 5 minutos de inactividad.');
      }
    }, 15000);
    const events = ['keydown', 'mousemove', 'wheel', 'touchstart'];
    const web = Platform.OS === 'web' && typeof window !== 'undefined';
    if (web) events.forEach((ev) => window.addEventListener(ev, markActive, { passive: true }));
    return () => {
      clearInterval(id);
      if (web) events.forEach((ev) => window.removeEventListener(ev, markActive));
    };
  }, [profile]);

  // Ruta trampa: alerta + pantalla de acceso restringido (nunca el login).
  if (TRAP_PATH) {
    return (
      <WebFrame bg="#0f172a">
        <StatusBar barStyle="light-content" />
        <RestrictedScreen path={TRAP_PATH} />
      </WebFrame>
    );
  }

  if (!profile) {
    return (
      <WebFrame bg={colors.primary}>
        <StatusBar barStyle="light-content" />
        {authScreen === 'register' ? (
          <RegisterScreen
            onRegistered={setProfile}
            onGoLogin={() => setAuthScreen('login')}
          />
        ) : (
          <LoginScreen
            onLogin={setProfile}
            onGoRegister={() => setAuthScreen('register')}
          />
        )}
      </WebFrame>
    );
  }

  const renderScreen = () => {
    if (overlay === 'transfer') return <TransferScreen profile={profile} goBack={goBack} />;
    if (overlay === 'settings') return <SettingsScreen profile={profile} goBack={goBack} navigate={navigate} />;
    if (overlay === 'honeydemo') return <HoneyDemoScreen goBack={goBack} />;
    switch (tab) {
      case 'movements': return <MovementsScreen profile={profile} />;
      case 'cards': return <CardsScreen profile={profile} />;
      case 'more': return <MoreScreen profile={profile} onLogout={logout} navigate={navigate} />;
      default: return <HomeScreen profile={profile} navigate={navigate} />;
    }
  };

  return (
    <WebFrame bg={colors.bg}>
      <View style={{ flex: 1 }} onStartShouldSetResponderCapture={() => { markActive(); return false; }}>
      <StatusBar barStyle="light-content" />
      {/* Cada cambio de pestana entra con un fundido corto */}
      <FadeIn key={overlay || tab} style={{ flex: 1 }} offset={8} duration={240}>
        {renderScreen()}
      </FadeIn>

      {/* Barra de navegacion inferior (oculta en pantallas superpuestas) */}
      {!overlay && (
        <View style={styles.tabBar} accessibilityRole="tablist">
          {TABS.map((t) => {
            const active = tab === t.id;
            return (
              <Touch
                key={t.id}
                style={styles.tabItem}
                onPress={() => navigate(t.id)}
                accessibilityRole="tab"
                accessibilityLabel={t.label}
                accessibilityState={{ selected: active }}
                hitSlop={0}
              >
                <View style={[styles.tabPill, active && styles.tabPillActive]}>
                  <Icon name={t.icon} color={active ? colors.primary : colors.muted} />
                </View>
                <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>{t.label}</Text>
              </Touch>
            );
          })}
        </View>
      )}
      </View>
    </WebFrame>
  );
}

// En navegador de escritorio la app se muestra en una columna centrada del
// ancho de un telefono, en lugar de estirarse a toda la pantalla.
function WebFrame({ bg, children }) {
  if (Platform.OS !== 'web') {
    return <View style={{ flex: 1, backgroundColor: bg }}>{children}</View>;
  }
  return (
    <View style={styles.webOuter}>
      <View style={[styles.webInner, { backgroundColor: bg }]}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  tabBar: {
    flexDirection: 'row', backgroundColor: '#fff', paddingBottom: 22, paddingTop: 10,
    borderTopLeftRadius: 22, borderTopRightRadius: 22, marginTop: -22,
    shadowColor: '#0f172a', shadowOpacity: 0.10, shadowRadius: 16, shadowOffset: { width: 0, height: -4 }, elevation: 12,
  },
  tabItem: { flex: 1, alignItems: 'center', minHeight: touchMin + 4, justifyContent: 'center' },
  tabPill: { paddingHorizontal: 16, paddingVertical: 2, borderRadius: 14 },
  tabPillActive: { backgroundColor: colors.softTint },
  tabLabel: { fontSize: 12, color: colors.muted, marginTop: 3 },
  tabLabelActive: { color: colors.primary, fontWeight: '700' },
  webOuter: { flex: 1, backgroundColor: '#dfe9e3', alignItems: 'center' },
  webInner: {
    flex: 1, width: '100%', maxWidth: 480, overflow: 'hidden',
    shadowColor: '#0f172a', shadowOpacity: 0.12, shadowRadius: 24, shadowOffset: { width: 0, height: 0 },
  },
});
