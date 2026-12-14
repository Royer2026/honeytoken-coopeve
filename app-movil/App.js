import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View, StatusBar, Platform, BackHandler } from 'react-native';
import { colors, touchMin } from './src/theme';
import { useResponsive } from './src/useResponsive';
import Touch from './src/components/Touch';
import Icon from './src/components/Icon';
import Logo from './src/components/Logo';
import { SlideIn } from './src/components/Motion';
import DialogHost from './src/components/Dialog';
import { notify } from './src/notify';

import LoginScreen from './src/screens/LoginScreen';
import RegisterScreen from './src/screens/RegisterScreen';
import RecoverScreen from './src/screens/RecoverScreen';
import ForcePasswordScreen from './src/screens/ForcePasswordScreen';
import StaffPortalScreen from './src/screens/StaffPortalScreen';
import HomeScreen from './src/screens/HomeScreen';
import MovementsScreen from './src/screens/MovementsScreen';
import CardsScreen from './src/screens/CardsScreen';
import MoreScreen from './src/screens/MoreScreen';
import TransferScreen from './src/screens/TransferScreen';
import RestrictedScreen from './src/screens/RestrictedScreen';
import SettingsScreen from './src/screens/SettingsScreen';
import HoneyDemoScreen from './src/screens/HoneyDemoScreen';
import MovementDetailScreen from './src/screens/MovementDetailScreen';
import AccountScreen from './src/screens/AccountScreen';
import PagoMovilScreen from './src/screens/PagoMovilScreen';
import PayScreen from './src/screens/PayScreen';
import PromoScreen from './src/screens/PromoScreen';
import LimitsScreen from './src/screens/LimitsScreen';
import DebtScreen from './src/screens/DebtScreen';
import RecargarScreen from './src/screens/RecargarScreen';
import { applyTxLocal, applyDepositLocal } from './src/bankData';
import { postTx, postDeposit } from './src/api';
import ProfileScreen from './src/screens/ProfileScreen';
import HelpScreen from './src/screens/HelpScreen';
import ChatScreen from './src/screens/ChatScreen';
import { currentTrapPath } from './src/webTrap';
import { readPendingCobro, clearPendingCobro } from './src/cobro';
import { startPresence, setPresenceLogged } from './src/presence';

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
  const rsp = useResponsive();
  const [profile, setProfile] = useState(null);
  const [authScreen, setAuthScreen] = useState('login'); // 'login' | 'register' | 'recover' | 'staff'
  const [authNotice, setAuthNotice] = useState(null); // aviso en el login (p. ej. cuenta suspendida)
  // Cobro que llegó por enlace o QR: al iniciar sesión se abre Pago Móvil ya lleno.
  const [cobro, setCobro] = useState(() => readPendingCobro());
  // Historial de pantallas: la última es la visible. Permite "Volver" con el
  // botón de la pantalla, el gesto/botón atrás del teléfono y la flecha del navegador.
  const ROOT = [{ name: 'home' }];
  const [stack, setStack] = useState(ROOT);
  const [dir, setDir] = useState(1); // 1 = avanzar, -1 = volver (sentido de la animación)
  const stackRef = useRef(stack);
  stackRef.current = stack;

  const isTab = (name) => TABS.some((t) => t.id === name);
  const current = stack[stack.length - 1];

  const navigate = (name, params) => {
    setDir(1);
    if (isTab(name)) {
      setStack(name === 'home' ? ROOT : [...ROOT, { name }]);
    } else {
      setStack((st) => [...st, { name, params }]);
    }
  };
  // Devuelve true si pudo volver (había adónde).
  const back = () => {
    if (stackRef.current.length <= 1) return false;
    setDir(-1);
    setStack((st) => st.slice(0, -1));
    return true;
  };
  const goBack = () => {
    // En web se pasa por el historial del navegador para que todo quede en sincronía.
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.__coopeveGuard) window.history.back();
    else back();
  };

  // Pago: descuenta del saldo al instante y, si la cuenta está registrada, lo guarda
  // en el servidor (así el saldo sigue igual al volver a entrar).
  const profileRef = useRef(profile);
  profileRef.current = profile;
  const onTx = async (tx) => {
    const before = profileRef.current;
    setProfile(applyTxLocal(before, tx));
    if (!before.session) return true;
    try {
      const saved = await postTx(before.session, tx);
      if (saved) setProfile(saved);
      return true;
    } catch (e) {
      notify('Pago no guardado', `${e.message} El saldo puede no coincidir al volver a entrar.`);
      return false;
    }
  };
  // Recarga de saldo (simulación): suma al saldo y lo guarda en el servidor.
  const onDeposit = async (dep) => {
    const before = profileRef.current;
    setProfile(applyDepositLocal(before, dep));
    if (!before.session) return true;
    try {
      const saved = await postDeposit(before.session, dep);
      if (saved) setProfile(saved);
      return true;
    } catch (e) {
      notify('Recarga no guardada', `${e.message} El saldo puede no coincidir al volver a entrar.`);
      return false;
    }
  };

  useEffect(() => { startPresence(); }, []);
  useEffect(() => { setPresenceLogged(!!profile); }, [profile]);

  useEffect(() => {
    if (!profile || !cobro) return;
    setDir(1);
    setStack([...ROOT, { name: 'pagomovil', params: { prefill: cobro } }]);
    clearPendingCobro();
    setCobro(null);
  }, [profile]);

  const logout = (notice = null) => {
    setProfile(null);
    setAuthScreen('login');
    setStack(ROOT);
    setAuthNotice(typeof notice === 'string' ? notice : null);
  };
  // Un señuelo activado dentro de la app suspende la cuenta y la saca al login.
  const lockAccount = () => logout(
    'Su cuenta fue suspendida por seguridad tras detectar actividad no autorizada. '
    + 'Comuníquese con el soporte técnico de Coopeve para reactivarla.');

  // Botón "atrás" de Android.
  useEffect(() => {
    if (!profile || Platform.OS === 'web') return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', back);
    return () => sub.remove();
  }, [profile]);

  // Flecha "atrás" del navegador / gesto de volver en el celular (web).
  useEffect(() => {
    if (!profile || Platform.OS !== 'web' || typeof window === 'undefined') return undefined;
    window.history.pushState({ coopeve: true }, '');
    window.__coopeveGuard = true;
    const onPop = () => {
      if (back()) window.history.pushState({ coopeve: true }, '');
      else window.__coopeveGuard = false;
    };
    window.addEventListener('popstate', onPop);
    return () => { window.removeEventListener('popstate', onPop); window.__coopeveGuard = false; };
  }, [profile]);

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
        {authScreen === 'staff' ? (
          <StaffPortalScreen onBack={() => setAuthScreen('login')} />
        ) : authScreen === 'recover' ? (
          <RecoverScreen onGoLogin={() => setAuthScreen('login')} />
        ) : authScreen === 'register' ? (
          <RegisterScreen
            onRegistered={setProfile}
            onGoLogin={() => setAuthScreen('login')}
          />
        ) : (
          <LoginScreen
            cobro={cobro}
            notice={authNotice}
            onDismissNotice={() => setAuthNotice(null)}
            onLogin={setProfile}
            onGoRegister={() => { setAuthNotice(null); setAuthScreen('register'); }}
            onGoStaff={() => setAuthScreen('staff')}
            onGoRecover={() => setAuthScreen('recover')}
          />
        )}
      </WebFrame>
    );
  }

  // Cuenta recién reactivada: debe crear una contraseña nueva antes de usar la app.
  if (profile && profile.mustChangePassword) {
    return (
      <WebFrame bg={colors.primary}>
        <StatusBar barStyle="light-content" />
        <ForcePasswordScreen profile={profile} onDone={setProfile} onLogout={logout} />
      </WebFrame>
    );
  }

  const renderScreen = () => {
    const p = current.params || {};
    const common = { profile, goBack, navigate, onTx, onDeposit, onProfile: setProfile };
    // En las pestañas se muestra "Volver" solo si se llegó desde otra pantalla.
    const tabBack = stack.length > 1 ? goBack : undefined;
    switch (current.name) {
      case 'transfer': return <TransferScreen {...common} />;
      case 'settings': return <SettingsScreen {...common} />;
      case 'honeydemo': return <HoneyDemoScreen {...common} />;
      case 'movement': return <MovementDetailScreen {...common} movement={p.movement} />;
      case 'account': return <AccountScreen {...common} accountId={p.accountId} />;
      case 'debt': return <DebtScreen {...common} debtId={p.debtId} />;
      case 'pagomovil': return <PagoMovilScreen {...common} prefill={p.prefill} />;
      case 'pay': return <PayScreen {...common} />;
      case 'promo': return <PromoScreen {...common} kind={p.kind} />;
      case 'limits': return <LimitsScreen {...common} cardId={p.cardId} />;
      case 'recargar': return <RecargarScreen {...common} />;
      case 'profile': return <ProfileScreen {...common} />;
      case 'help': return <HelpScreen {...common} />;
      case 'chat': return <ChatScreen {...common} />;
      case 'movements': return <MovementsScreen {...common} onBack={tabBack} />;
      case 'cards': return <CardsScreen {...common} onBack={tabBack} />;
      case 'more': return <MoreScreen {...common} onBack={tabBack} onLogout={logout} onLocked={lockAccount} />;
      default: return <HomeScreen {...common} />;
    }
  };
  const showTabs = isTab(current.name);
  const activeTab = showTabs ? current.name : null;

  // Cada pantalla entra deslizándose (derecha al avanzar, izquierda al volver).
  const screenBody = (
    <SlideIn key={`${stack.length}-${current.name}`} direction={dir} style={{ flex: 1 }}>
      {renderScreen()}
    </SlideIn>
  );

  // --- Computadora: barra lateral de navegación a la izquierda y contenido amplio ---
  if (rsp.isDesktop) {
    return (
      <View style={styles.deskRoot}>
        <StatusBar barStyle="light-content" />
        <View style={styles.deskSidebar} accessibilityRole="tablist">
          <View style={styles.deskBrand}><Logo size={38} dark subtitle="Banca en Línea" /></View>
          <View style={styles.deskNav}>
            {TABS.map((t) => {
              const active = activeTab === t.id;
              return (
                <Touch
                  key={t.id}
                  style={[styles.deskNavItem, active && styles.deskNavItemActive]}
                  onPress={() => navigate(t.id)}
                  accessibilityRole="tab"
                  accessibilityLabel={t.label}
                  accessibilityState={{ selected: active }}
                  hitSlop={0}
                >
                  <Icon name={t.icon} color={active ? colors.primary : colors.muted} />
                  <Text style={[styles.deskNavTxt, active && styles.deskNavTxtActive]}>{t.label}</Text>
                </Touch>
              );
            })}
          </View>
          <Touch style={styles.deskLogout} onPress={() => logout()} accessibilityLabel="Cerrar sesión" hitSlop={0}>
            <Icon name="logout" color={colors.muted} size={18} />
            <Text style={styles.deskLogoutTxt}>Cerrar sesión</Text>
          </Touch>
        </View>
        <View style={styles.deskMain} onStartShouldSetResponderCapture={() => { markActive(); return false; }}>
          <View style={styles.deskContent}>{screenBody}</View>
        </View>
        <DialogHost />
      </View>
    );
  }

  // --- Teléfono y tablet: una sola columna con las pestañas abajo ---
  return (
    <WebFrame bg={colors.bg} maxWidth={rsp.isTablet ? 680 : 480}>
      <View style={{ flex: 1 }} onStartShouldSetResponderCapture={() => { markActive(); return false; }}>
      <StatusBar barStyle="light-content" />
      {screenBody}

      {/* Barra de navegacion inferior (oculta en pantallas superpuestas) */}
      {showTabs && (
        <View style={styles.tabBar} accessibilityRole="tablist">
          {TABS.map((t) => {
            const active = activeTab === t.id;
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

// En el navegador, cuando la ventana es más ancha que el contenido, la app se
// muestra en una columna centrada (no estirada de borde a borde). El ancho
// máximo lo decide quien la usa según el tamaño de pantalla (teléfono/tablet).
function WebFrame({ bg, children, maxWidth = 480 }) {
  if (Platform.OS !== 'web') {
    return <View style={{ flex: 1, backgroundColor: bg }}>{children}<DialogHost /></View>;
  }
  return (
    <View style={styles.webOuter}>
      <View style={[styles.webInner, { backgroundColor: bg, maxWidth }]}>{children}<DialogHost /></View>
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
    flex: 1, width: '100%', overflow: 'hidden',
    shadowColor: '#0f172a', shadowOpacity: 0.12, shadowRadius: 24, shadowOffset: { width: 0, height: 0 },
  },

  // --- Diseño de computadora: barra lateral + contenido centrado y amplio ---
  deskRoot: { flex: 1, flexDirection: 'row', backgroundColor: '#dfe9e3' },
  deskSidebar: {
    width: 240, backgroundColor: colors.card, paddingVertical: 20, paddingHorizontal: 14,
    borderRightWidth: 1, borderRightColor: colors.border,
  },
  deskBrand: { paddingHorizontal: 8, paddingBottom: 10, marginBottom: 14, borderBottomWidth: 1, borderBottomColor: colors.border, alignItems: 'flex-start' },
  deskNav: { gap: 4 },
  deskNavItem: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 12, borderRadius: 12 },
  deskNavItemActive: { backgroundColor: colors.softTint },
  deskNavTxt: { fontSize: 15, color: colors.muted, fontWeight: '600' },
  deskNavTxtActive: { color: colors.primary, fontWeight: '700' },
  deskLogout: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 'auto', paddingVertical: 12, paddingHorizontal: 12, borderRadius: 12 },
  deskLogoutTxt: { fontSize: 14, color: colors.muted, fontWeight: '600' },
  deskMain: { flex: 1, alignItems: 'center' },
  deskContent: {
    flex: 1, width: '100%', maxWidth: 860, backgroundColor: colors.bg, overflow: 'hidden',
    shadowColor: '#0f172a', shadowOpacity: 0.10, shadowRadius: 24, shadowOffset: { width: 0, height: 0 },
  },
});
