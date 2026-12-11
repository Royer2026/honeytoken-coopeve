import React, { useState, useMemo } from 'react';
import { StyleSheet, Text, View, ScrollView, TextInput, RefreshControl } from 'react-native';
import { colors, shadow, shadowSoft, touchMin } from '../theme';
import Touch from '../components/Touch';
import Icon from '../components/Icon';
import { Blobs } from '../components/Decor';
import { formatMoney, relativeDate, dateGroup } from '../utils';

const FILTERS = [
  { id: 'all', label: 'Todos' },
  { id: 'in', label: 'Ingresos' },
  { id: 'out', label: 'Gastos' },
];

const GROUP_ORDER = ['Hoy', 'Ayer', 'Esta semana', 'Este mes', 'Anteriores'];

export default function MovementsScreen({ profile }) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');

  // Deslizar hacia abajo para actualizar (simulado: los datos ya estan al dia).
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = () => {
    setRefreshing(true);
    setTimeout(() => setRefreshing(false), 1200);
  };

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = profile.movements.filter((m) => {
      if (filter === 'in' && m.amount <= 0) return false;
      if (filter === 'out' && m.amount >= 0) return false;
      if (q && !m.desc.toLowerCase().includes(q) && !(m.category || '').toLowerCase().includes(q)) return false;
      return true;
    });
    const map = {};
    filtered.forEach((m) => {
      const g = dateGroup(m.date);
      (map[g] = map[g] || []).push(m);
    });
    return GROUP_ORDER.filter((g) => map[g]).map((g) => ({ title: g, items: map[g] }));
  }, [profile.movements, query, filter]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={styles.header}>
        <Blobs variant="header" />
        <Text style={styles.title}>Movimientos</Text>
        <Text style={styles.sub}>{profile.accounts[0].type}</Text>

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

      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 56 }}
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
                <View key={m.id} style={[styles.row, i < group.items.length - 1 && styles.divider]}>
                  <View style={[styles.icon, { backgroundColor: m.amount < 0 ? colors.redSoft : colors.greenSoft }]}>
                    <Icon name={m.amount < 0 ? 'arrowDown' : 'arrowUp'} size={16} color={m.amount < 0 ? colors.red : colors.green} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.desc}>{m.desc}</Text>
                    <Text style={styles.meta}>{relativeDate(m.date)}  ·  {m.category}</Text>
                  </View>
                  <Text style={[styles.amount, { color: m.amount < 0 ? colors.red : colors.green }]}>
                    {formatMoney(m.amount, m.currency)}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { backgroundColor: colors.primary, overflow: 'hidden', borderBottomLeftRadius: 24, borderBottomRightRadius: 24, paddingTop: 54, paddingHorizontal: 20, paddingBottom: 18 },
  title: { color: '#fff', fontSize: 26, fontWeight: '800' },
  sub: { color: colors.onPrimarySoft, fontSize: 13, marginTop: 2 },
  searchBox: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff',
    borderRadius: 12, paddingHorizontal: 12, marginTop: 14, ...shadow,
  },
  searchInput: { flex: 1, paddingVertical: 12, fontSize: 15, color: colors.text, minHeight: touchMin },
  clearBtn: { width: touchMin, height: touchMin, alignItems: 'center', justifyContent: 'center', marginRight: -10 },
  filterRow: { flexDirection: 'row', paddingHorizontal: 16, paddingTop: 14, gap: 8 },
  chip: {
    paddingHorizontal: 18, minHeight: 38, justifyContent: 'center', borderRadius: 20,
    backgroundColor: colors.chip, borderWidth: 1, borderColor: colors.border,
  },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipTxt: { fontSize: 13, color: colors.muted, fontWeight: '500' },
  chipTxtOn: { color: '#fff' },
  box: { backgroundColor: '#fff', borderRadius: 14, paddingHorizontal: 16 },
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
