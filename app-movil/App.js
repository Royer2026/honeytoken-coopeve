import React, { useState } from 'react';
import { StyleSheet, Text, View, TouchableOpacity, StatusBar } from 'react-native';
import { colors } from './src/theme';

import LoginScreen from './src/screens/LoginScreen';
import RegisterScreen from './src/screens/RegisterScreen';
import HomeScreen from './src/screens/HomeScreen';
import MovementsScreen from './src/screens/MovementsScreen';
import CardsScreen from './src/screens/CardsScreen';
import MoreScreen from './src/screens/MoreScreen';
import TransferScreen from './src/screens/TransferScreen';

const TABS = [
  { id: 'home', label: 'Inicio', icon: '🏠' },
  { id: 'movements', label: 'Movimientos', icon: '📋' },
  { id: 'cards', label: 'Tarjetas', icon: '💳' },
  { id: 'more', label: 'Mas', icon: '☰' },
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

  if (!profile) {
    return (
      <>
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
      </>
    );
  }

  const renderScreen = () => {
    if (overlay === 'transfer') return <TransferScreen profile={profile} goBack={goBack} />;
    switch (tab) {
      case 'movements': return <MovementsScreen profile={profile} />;
      case 'cards': return <CardsScreen profile={profile} />;
      case 'more': return <MoreScreen profile={profile} onLogout={logout} />;
      default: return <HomeScreen profile={profile} navigate={navigate} />;
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <StatusBar barStyle="light-content" />
      <View style={{ flex: 1 }}>{renderScreen()}</View>

      {/* Barra de navegacion inferior (oculta en pantallas superpuestas) */}
      {!overlay && (
        <View style={styles.tabBar}>
          {TABS.map((t) => {
            const active = tab === t.id;
            return (
              <TouchableOpacity key={t.id} style={styles.tabItem} onPress={() => navigate(t.id)}>
                <Text style={[styles.tabIcon, active && { opacity: 1 }]}>{t.icon}</Text>
                <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>{t.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  tabBar: {
    flexDirection: 'row', backgroundColor: '#fff', borderTopWidth: 1,
    borderTopColor: colors.border, paddingBottom: 22, paddingTop: 10,
  },
  tabItem: { flex: 1, alignItems: 'center' },
  tabIcon: { fontSize: 20, opacity: 0.45 },
  tabLabel: { fontSize: 11, color: colors.muted, marginTop: 3 },
  tabLabelActive: { color: colors.primary, fontWeight: '600' },
});
