import React, { useState, useMemo } from 'react';
import { StyleSheet, Text, View, ScrollView, TextInput, RefreshControl } from 'react-native';
import { colors, shadow, shadowSoft, touchMin } from '../theme';
import Touch from '../components/Touch';
import Icon from '../components/Icon';
import { Blobs } from '../components/Decor';
import { dateGroup } from '../utils';
import MovementRow from '../components/MovementRow';
import { enrichAll, shortAccount } from '../bankData';

const FILTERS = [
  { id: 'all', label: 'Todos' },
  { id: 'in', label: 'Ingresos' },
  { id: 'out', label: 'Gastos' },
];

const GROUP_ORDER = ['Hoy', 'Ayer', 'Esta semana', 'Este mes', 'Anteriores'];

export default function MovementsScreen({ profile, navigate, onBack }) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [accFilter, setAccFilter] = useState('all');
  const all = useMemo(() => enrichAll(profile), [profile]);

  // Deslizar hacia abajo para actualizar (simulado: los datos ya estan al dia).
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = () => {
    setRefreshing(true);
    setTimeout(() => setRefreshing(false), 1200);
  };

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = all.filter((m) => {
      if (accFilter !== 'all' && m.account.id !== accFilter) return false;
      if (filter === 'in' && m.amount <= 0) return false;
      if (filter === 'out' && m.amount >= 0) return false;
      if (q && ![m.desc, m.category, m.account.type].some((t) => (t || '').toLowerCase().includes(q))) return false;
      return true;
    });
    const map = {};
    filtered.forEach((m) => {
      const g = dateGroup(m.date);
      (map[g] = map[g] || []).push(m);
    });
    return GROUP_ORDER.filter((g) => map[g]).map((g) => ({ title: g, items: map[g] }));
  }, [all, query, filter, accFilter]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={styles.header}>
        <Blobs variant="header" />
        {onBack && (
          <Touch onPress={onBack} style={styles.back} accessibilityLabel="Volver" pressedStyle={{ opacity: 0.6 }}>
            <Icon name="chevronLeft" size={24} color="#fff" style={{ marginTop: -2 }} />
            <Text style={styles.backTxt}>Volver</Text>
          </Touch>
        )}
        <Text style={styles.title}>Movimientos</Text>
        <Text style={styles.sub}>Toque un movimiento para ver el detalle</Text>

        <View style={styles.searchBox}>
          <Icon name="search" size={18} color={colors.muted} style={{ marginRight: 8 }} />
          <TextInput
            style={styles.searchInput}
            placeholder="Buscar movimiento"
            placeholderTextColor={colors.placeholder}
            value={query}
            onChangeText={setQuery}
            accessibilityLabel="Buscar movimiento"
            returnKeyType="search"
          />
          {query.length > 0 && (
            <Touch onPress={() => setQuery('')} style={styles.clearBtn} accessibilityLabel="Borrar búsqueda" hitSlop={0}>
              <Icon name="close" size={14} color={colors.muted} />
            </Touch>
          )}
        </View>
      </View>

      <View style={styles.filterRow} accessibilityRole="radiogroup">
        {FILTERS.map((f) => (
          <Touch
            key={f.id}
            style={[styles.chip, filter === f.id && styles.chipOn]}
            onPress={() => setFilter(f.id)}
            accessibilityRole="radio"
            accessibilityState={{ checked: filter === f.id }}
            accessibilityLabel={`Filtrar: ${f.label}`}
            pressedStyle={{ opacity: 0.8 }}
            hitSlop={{ top: 4, bottom: 4 }}
          >
            <Text style={[styles.chipTxt, filter === f.id && styles.chipTxtOn]}>{f.label}</Text>
          </Touch>
        ))}
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.accScroll}
        contentContainerStyle={styles.accRow}>
        {[{ id: 'all', label: 'Todas las cuentas' }, ...profile.accounts.map((a) => ({ id: a.id, label: shortAccount(a) }))].map((a) => (
          <Touch key={a.id} onPress={() => setAccFilter(a.id)} hitSlop={{ top: 4, bottom: 4 }}
            style={[styles.accChip, accFilter === a.id && styles.accChipOn]} pressedStyle={{ opacity: 0.8 }}
            accessibilityState={{ selected: accFilter === a.id }} accessibilityLabel={`Cuenta: ${a.label}`}>
            <Text style={[styles.accChipTxt, accFilter === a.id && styles.accChipTxtOn]}>{a.label}</Text>
          </Touch>
        ))}
      </ScrollView>

      <ScrollView
        contentContainerStyle={{ padding: 16, paddingTop: 6, paddingBottom: 56 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[colors.primary]} tintColor={colors.primary} />}
      >
        {groups.length === 0 && (
          <Text style={styles.empty}>No se encontraron movimientos.</Text>
        )}
        {groups.map((group) => (
          <View key={group.title} style={{ marginBottom: 18 }}>
            <Text style={styles.groupTitle}>{group.title}</Text>
            <View style={[styles.box, shadowSoft]}>
              {group.items.map((m, i) => (
                <MovementRow key={m.id} m={m} last={i === group.items.length - 1}
                  onPress={() => navigate('movement', { movement: m })} />
              ))}
            </View>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { backgroundColor: colors.primary, overflow: 'hidden', borderBottomLeftRadius: 24, borderBottomRightRadius: 24, paddingTop: 48, paddingHorizontal: 20, paddingBottom: 18 },
  title: { color: '#fff', fontSize: 26, fontWeight: '800' },
  sub: { color: colors.onPrimarySoft, fontSize: 13, marginTop: 2 },
  searchBox: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff',
    borderRadius: 12, paddingHorizontal: 12, marginTop: 14, ...shadow,
  },
  searchInput: { flex: 1, paddingVertical: 12, fontSize: 15, color: colors.text, minHeight: touchMin },
  clearBtn: { width: touchMin, height: touchMin, alignItems: 'center', justifyContent: 'center', marginRight: -10 },
  filterRow: { flexDirection: 'row', paddingHorizontal: 16, paddingTop: 14, gap: 8, flexShrink: 0 },
  // Altura fija: en pantallas bajas el navegador aplastaba esta fila y los chips se veían cortados.
  accScroll: { flexGrow: 0, flexShrink: 0, minHeight: 54 },
  chip: {
    paddingHorizontal: 18, minHeight: 38, justifyContent: 'center', borderRadius: 20,
    backgroundColor: colors.chip, borderWidth: 1, borderColor: colors.border,
  },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipTxt: { fontSize: 13, color: colors.muted, fontWeight: '500' },
  chipTxtOn: { color: '#fff' },
  box: { backgroundColor: '#fff', borderRadius: 14, overflow: 'hidden' },
  back: {
    flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', minHeight: touchMin, marginLeft: -6,
    paddingHorizontal: 6, paddingRight: 12, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.14)', marginBottom: 6,
  },
  backTxt: { color: '#fff', fontSize: 15, fontWeight: '600' },
  accRow: { paddingHorizontal: 16, paddingVertical: 10, gap: 8, alignItems: 'center' },
  accChip: { paddingHorizontal: 14, minHeight: 34, justifyContent: 'center', borderRadius: 17, backgroundColor: '#fff', borderWidth: 1, borderColor: colors.border },
  accChipOn: { borderColor: colors.primary, backgroundColor: colors.softTint },
  accChipTxt: { fontSize: 12, color: colors.muted, fontWeight: '600' },
  accChipTxtOn: { color: colors.primary },
  groupTitle: { fontSize: 13, fontWeight: '600', color: colors.muted, marginBottom: 8, marginLeft: 4 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14 },
  divider: { borderBottomWidth: 1, borderBottomColor: colors.border },
  icon: {
    width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', marginRight: 12,
  },
  desc: { fontSize: 14, color: colors.text },
  meta: { fontSize: 12, color: colors.muted, marginTop: 2 },
  amount: { fontSize: 14, fontWeight: '600' },
  empty: { textAlign: 'center', color: colors.muted, marginTop: 40, fontSize: 14 },
});
