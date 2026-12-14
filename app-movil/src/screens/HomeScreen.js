import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View, ScrollView, RefreshControl } from 'react-native';
import { colors, shadow, shadowSoft, touchMin } from '../theme';
import Touch from '../components/Touch';
import Icon from '../components/Icon';
import { FadeIn, Snowfall } from '../components/Motion';
import { Blobs, Lights, CountUp } from '../components/Decor';
import { isChristmas, xmas, seasonGreeting } from '../season';
import { formatMoney, greeting } from '../utils';
import MovementRow from '../components/MovementRow';
import { enrichAll } from '../bankData';
import { ask, notify } from '../notify';
import { markSeen, unreadAdvisor } from '../chat';

const QUICK = [
  { id: 'transfer', icon: 'transfer', label: 'Transferir', bg: '#dcfce7', fg: '#15803d' },
  { id: 'pagomovil', icon: 'phone', label: 'Pago Móvil', bg: '#e0f2fe', fg: '#0369a1' },
  { id: 'pay', icon: 'receipt', label: 'Pagar', bg: '#fef3c7', fg: '#b45309' },
  { id: 'more', icon: 'menu', label: 'Más', bg: '#f1f5f9', fg: '#334155' },
];

const ACC_ICON = { acc_ahorro: 'piggy', acc_corriente: 'bank', acc_aportes: 'coop', acc_navidad: 'gift' };
const DEBT_ICON = { debt_tc: 'card', debt_personal: 'loan', debt_auto: 'car', debt_hipoteca: 'house' };
// Color de acento por tipo de cuenta (fondo del icono / franja lateral).
const ACC_TINT = {
  acc_ahorro: { bg: '#dcfce7', bar: '#16a34a' },
  acc_corriente: { bg: '#e0f2fe', bar: '#0284c7' },
  acc_aportes: { bg: '#fef3c7', bar: '#b45309' },
  acc_navidad: { bg: '#fee2e2', bar: '#b91c1c' },
};

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
// Avisos de la campana: una vez leidos, el punto rojo desaparece y queda
// recordado (en memoria en el telefono y en localStorage en la web).
const _bellSeen = {};
function bellKey(profile) {
  return 'coopeve_avisos_' + (profile.email || profile.firstName || 'cliente');
}
function wasBellSeen(profile) {
  const k = bellKey(profile);
  if (_bellSeen[k]) return true;
  try {
    return typeof window !== 'undefined' && window.localStorage?.getItem(k) === '1';
  } catch (e) {
    return false;
  }
}
function markBellSeen(profile) {
  const k = bellKey(profile);
  _bellSeen[k] = true;
  try {
    if (typeof window !== 'undefined') window.localStorage?.setItem(k, '1');
  } catch (e) { /* sin almacenamiento */ }
}

// Avisos de seguridad de la cuenta (vienen del servidor): se recuerda el último leído.
function noticeKey(profile) { return 'coopeve_avisos_id_' + (profile.email || 'cliente'); }
function seenNoticeId(profile) {
  const k = noticeKey(profile);
  if (_bellSeen[k]) return _bellSeen[k];
  try { return Number(window.localStorage?.getItem(k)) || 0; } catch (e) { return 0; }
}
function markNoticesSeen(profile, id) {
  const k = noticeKey(profile);
  _bellSeen[k] = id;
  try { window.localStorage?.setItem(k, String(id)); } catch (e) { /* sin almacenamiento */ }
}

function shortDate(iso) {
  if (!iso) return '';
  const [, m, d] = iso.split('-');
  return `${Number(d)} ${MESES[Number(m) - 1]}`;
}

export default function HomeScreen({ profile, navigate }) {
  const [showBalance, setShowBalance] = useState(true);
  const [accIndex, setAccIndex] = useState(0); // cuenta visible en el carrusel
  const [cardW, setCardW] = useState(0);        // ancho de cada tarjeta (para el paginado)
  const [bellSeen, setBellSeen] = useState(() => wasBellSeen(profile));
  // Respuestas de un asesor en el chat de soporte que aún no se leyeron.
  const [chatUnread, setChatUnread] = useState([]);
  useEffect(() => {
    let alive = true;
    const check = () => unreadAdvisor(profile).then((m) => { if (alive) setChatUnread(m); });
    check();
    const id = setInterval(check, 20000);
    return () => { alive = false; clearInterval(id); };
  }, []);
  const notices = profile.notices || [];
  const [noticeSeen, setNoticeSeen] = useState(() => seenNoticeId(profile));
  const newNotices = notices.filter((n) => n.id > noticeSeen);
  const usesNotices = !!profile.session; // cuentas reales: avisos del servidor
  const hasNews = (usesNotices ? newNotices.length > 0 : !bellSeen) || chatUnread.length > 0;
  const christmas = isChristmas();

  // Deslizar hacia abajo para actualizar (simulado: los datos ya estan al dia).
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = () => {
    setRefreshing(true);
    setTimeout(() => setRefreshing(false), 1200);
  };
  const debts = profile.debts || [];
  const totalDebt = debts.reduce((s, d) => s + d.balance, 0);
  const recent = enrichAll(profile).slice(0, 4);

  // Resumen del mes a partir de los movimientos.
  const income = profile.movements.filter((m) => m.amount > 0).reduce((s, m) => s + m.amount, 0);
  const expense = profile.movements.filter((m) => m.amount < 0).reduce((s, m) => s + Math.abs(m.amount), 0);

  const hidden = 'B/. •••••••';

  const onQuick = (id) => navigate(id);


  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={{ paddingBottom: 56 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#fff" colors={[colors.primary]} />}
    >
      {/* Encabezado */}
      <View style={styles.header}>
        <Blobs variant="header" />
        {christmas && <Snowfall count={18} />}
        {christmas && <Lights style={styles.headerLights} />}
        <View style={styles.topRow}>
          <View>
            <Text style={styles.hello}>{greeting()},</Text>
            <Text style={styles.name}>{profile.firstName}</Text>
            {christmas && (
              <View style={styles.seasonChip}>
                <Text style={styles.seasonChipTxt}>{'❄\uFE0E'}  {seasonGreeting()}</Text>
              </View>
            )}
          </View>
          <Touch
            style={styles.bell}
            onPress={() => {
              if (chatUnread.length) {
                const last = chatUnread[chatUnread.length - 1].text;
                ask('Notificaciones',
                  `Un asesor de Coopeve le respondió en el chat:\n\n“${last.length > 140 ? last.slice(0, 140) + '…' : last}”`,
                  [{ text: 'Cerrar', style: 'cancel' }, { text: 'Abrir chat', onPress: () => navigate('chat') }]);
                markSeen(profile, chatUnread[chatUnread.length - 1].id);
                setChatUnread([]);
              } else if (usesNotices) {
                const list = (newNotices.length ? newNotices : notices).slice(0, 4);
                notify(
                  newNotices.length ? `Notificaciones (${newNotices.length} nuevas)` : 'Notificaciones',
                  list.length
                    ? list.map((n) => `• ${n.title} · ${n.ts}\n${n.text}`).join('\n\n')
                      + '\n\nTambién se los enviamos a su correo registrado.'
                    : 'No tiene avisos nuevos. Le avisaremos aquí y en su correo registrado.',
                );
                if (notices.length) { markNoticesSeen(profile, notices[0].id); setNoticeSeen(notices[0].id); }
              } else {
                notify(
                  'Notificaciones',
                  bellSeen
                    ? 'No tiene avisos nuevos. Le avisaremos aquí y en su correo registrado.'
                    : 'Tiene 2 avisos nuevos de seguridad. Revise su correo registrado.',
                );
              }
              markBellSeen(profile);
              setBellSeen(true);
            }}
            accessibilityLabel={hasNews ? 'Notificaciones, hay avisos nuevos' : 'Notificaciones, sin avisos nuevos'}
          >
            <Icon name="bell" size={18} color="#fff" />
            {hasNews && <View style={styles.bellDot} />}
          </Touch>
        </View>

        {/* Carrusel de cuentas: se deslizan una por una */}
        <View onLayout={(e) => setCardW(e.nativeEvent.layout.width)}>
          <ScrollView
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            scrollEventThrottle={16}
            onScroll={(e) => {
              if (cardW <= 0) return;
              const idx = Math.round(e.nativeEvent.contentOffset.x / cardW);
              setAccIndex((prev) => (idx !== prev ? idx : prev));
            }}
            accessibilityLabel="Tus cuentas, desliza para ver cada una"
          >
            {profile.accounts.map((acc, i) => (
              <FadeIn key={acc.id} delay={40} style={[styles.mainCard, styles.mainShadow, { width: cardW || '100%' }]}>
                <Blobs variant="card" />
                <View style={styles.mainTop}>
                  <View style={styles.mainChip}><Text style={styles.mainChipTxt}>{acc.type}</Text></View>
                  <Touch
                    style={styles.eyeBtn}
                    onPress={() => setShowBalance((v) => !v)}
                    accessibilityLabel={showBalance ? 'Ocultar saldos' : 'Mostrar saldos'}
                  >
                    <Icon name={showBalance ? 'eye' : 'eyeOff'} size={18} color="#fff" />
                  </Touch>
                </View>
                <Text style={styles.mainCurrency}>Saldo disponible</Text>
                {showBalance
                  ? (i === accIndex
                      ? <CountUp style={styles.mainBalance} value={acc.balance} format={(n) => formatMoney(n, acc.currency)} />
                      : <Text style={styles.mainBalance}>{formatMoney(acc.balance, acc.currency)}</Text>)
                  : <Text style={styles.mainBalance}>{hidden}</Text>}
                <View style={styles.mainBottom}>
                  <Text style={styles.mainNumber}>{acc.number}</Text>
                  <Text style={styles.mainBrand}>COOPEVE</Text>
                </View>
              </FadeIn>
            ))}
          </ScrollView>
          {profile.accounts.length > 1 && (
            <View style={styles.dots} accessibilityLabel={`Cuenta ${accIndex + 1} de ${profile.accounts.length}`}>
              {profile.accounts.map((acc, i) => (
                <View key={acc.id} style={[styles.dot, i === accIndex && styles.dotOn]} />
              ))}
            </View>
          )}
        </View>
      </View>

      {/* Accesos rapidos */}
      <FadeIn delay={80} style={styles.quickRow}>
        {QUICK.map((q) => (
          <Touch key={q.id} style={styles.quickItem} onPress={() => onQuick(q.id)} accessibilityLabel={q.label} hitSlop={0}>
            <View style={[styles.quickIconBox, { backgroundColor: q.bg }]}><Icon name={q.icon} size={22} color={q.fg} /></View>
            <Text style={styles.quickLabel}>{q.label}</Text>
          </Touch>
        ))}
      </FadeIn>

      {/* Resumen del mes: ingresos vs gastos con barra de proporcion */}
      <FadeIn delay={160} style={[styles.summaryBox, shadowSoft]}>
        <View style={styles.summaryHead}>
          <Text style={styles.summaryTitle}>Resumen del mes</Text>
          <Text style={styles.summaryNet}>
            Neto {formatMoney(income - expense)}
          </Text>
        </View>
        <View style={styles.summaryRow}>
          <View style={styles.summaryCard}>
            <View style={[styles.summaryIcon, { backgroundColor: colors.greenSoft }]}><Icon name="arrowUp" size={16} color={colors.green} /></View>
            <View>
              <Text style={styles.summaryLabel}>Ingresos</Text>
              <Text style={[styles.summaryValue, { color: colors.green }]}>{formatMoney(income)}</Text>
            </View>
          </View>
          <View style={styles.summaryCard}>
            <View style={[styles.summaryIcon, { backgroundColor: colors.redSoft }]}><Icon name="arrowDown" size={16} color={colors.red} /></View>
            <View>
              <Text style={styles.summaryLabel}>Gastos</Text>
              <Text style={[styles.summaryValue, { color: colors.red }]}>{formatMoney(expense)}</Text>
            </View>
          </View>
        </View>
        <View
          style={styles.ratioTrack}
          accessible
          accessibilityLabel={`Gastaste el ${Math.round((expense / Math.max(income, 1)) * 100)} por ciento de tus ingresos`}
        >
          <View style={[styles.ratioFill, { flex: Math.max(income - expense, 0) }]} />
          <View style={[styles.ratioSpent, { flex: expense }]} />
        </View>
        <Text style={styles.ratioTxt}>
          Has usado el {Math.round((expense / Math.max(income, 1)) * 100)}% de tus ingresos este mes
        </Text>
      </FadeIn>

      {/* Banner de temporada (solo en diciembre / inicio de enero) */}
      {christmas && (
        <FadeIn delay={240}>
          <Touch
            style={styles.xmas}
            pressedStyle={{ opacity: 0.9, transform: [{ scale: 0.98 }] }}
            onPress={() => navigate('promo', { kind: 'xmas' })}
            accessibilityLabel={`${seasonGreeting()}. Compras navideñas a 3 meses sin intereses.`}
            hitSlop={0}
          >
            <Snowfall count={8} />
            <View style={{ flex: 1 }}>
              <Text style={styles.xmasTitle}>¡{seasonGreeting()}, {profile.firstName}!</Text>
              <Text style={styles.xmasSub}>Compras navideñas a 3 meses sin intereses con tu tarjeta Coopeve.</Text>
            </View>
            <View style={{ alignItems: 'center', marginLeft: 10 }}>
              <Text style={styles.xmasStar}>{'★\uFE0E'}</Text>
              <Text style={styles.bannerCta}>Ver más ›</Text>
            </View>
          </Touch>
        </FadeIn>
      )}

      {/* Banner promocional */}
      <FadeIn delay={christmas ? 300 : 240}>
      <Touch
        style={styles.promo}
        onPress={() => navigate('promo', { kind: 'oro' })}
        accessibilityLabel="Tarjeta Coopeve Oro. Sin anualidad el primer año."
        hitSlop={0}
      >
        <View style={{ flex: 1 }}>
          <Text style={styles.promoTitle}>Tarjeta Coopeve Oro</Text>
          <Text style={styles.promoSub}>Sin anualidad el primer año. Pide la tuya hoy.</Text>
        </View>
        <Icon name="chevronRight" size={26} color={colors.gold} style={{ marginLeft: 8 }} />
      </Touch>
      </FadeIn>

      {/* Otras cuentas */}
      <Text style={styles.sectionTitle}>Mis cuentas</Text>
      {profile.accounts.map((acc, i) => (
        <FadeIn key={acc.id} delay={320 + i * 70}>
        <Touch style={[styles.accCard, shadowSoft]} onPress={() => navigate('account', { accountId: acc.id })}
          pressedStyle={{ opacity: 0.85, transform: [{ scale: 0.98 }] }} hitSlop={0}
          accessibilityLabel={`${acc.type} ${acc.number}. Ver movimientos de la cuenta`}>
          <View style={[styles.accBar, { backgroundColor: (ACC_TINT[acc.id] || ACC_TINT.acc_ahorro).bar }]} />
          <View style={[styles.accIconBox, { backgroundColor: (ACC_TINT[acc.id] || ACC_TINT.acc_ahorro).bg }]}>
            <Icon name={ACC_ICON[acc.id] || 'card'} size={20} color={(ACC_TINT[acc.id] || ACC_TINT.acc_ahorro).bar} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.accType}>{acc.type}</Text>
            <Text style={styles.accNumber}>{acc.number}</Text>
          </View>
          <Text style={[styles.accBalance, acc.balance < 0 && styles.neg]}>{showBalance ? formatMoney(acc.balance, acc.currency) : hidden}</Text>
          <Icon name="chevronRight" size={20} color="#94a3b8" style={{ marginLeft: 6 }} />
        </Touch>
        </FadeIn>
      ))}

      {/* Préstamos y tarjetas: saldos adeudados (en negativo) */}
      {debts.length > 0 && (
        <>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Préstamos y tarjetas</Text>
            <Text style={[styles.debtTotal, styles.neg]}>{showBalance ? formatMoney(totalDebt) : hidden}</Text>
          </View>
          {debts.map((d, i) => (
            <FadeIn key={d.id} delay={420 + i * 70}>
            <Touch style={[styles.accCard, shadowSoft]} onPress={() => navigate('debt', { debtId: d.id })}
              pressedStyle={{ opacity: 0.85, transform: [{ scale: 0.98 }] }} hitSlop={0}
              accessibilityLabel={`${d.type}. Saldo adeudado ${formatMoney(d.balance)}. Ver detalle`}>
              <View style={[styles.accBar, { backgroundColor: '#dc2626' }]} />
              <View style={[styles.accIconBox, { backgroundColor: '#fee2e2' }]}>
                <Icon name={DEBT_ICON[d.id] || 'loan'} size={20} color="#dc2626" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.accType}>{d.type}</Text>
                <Text style={styles.accNumber}>
                  {d.kind === 'credit'
                    ? `Disponible ${showBalance ? formatMoney(d.available) : '•••'}`
                    : `Cuota ${showBalance ? formatMoney(d.monthly_payment) : '•••'} · vence ${shortDate(d.next_due)}`}
                </Text>
              </View>
              <Text style={[styles.accBalance, styles.neg]}>{showBalance ? formatMoney(d.balance, d.currency) : hidden}</Text>
              <Icon name="chevronRight" size={20} color="#94a3b8" style={{ marginLeft: 6 }} />
            </Touch>
            </FadeIn>
          ))}
        </>
      )}

      {/* Movimientos recientes */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Movimientos recientes</Text>
        <Touch onPress={() => navigate('movements')} accessibilityRole="link" style={styles.seeAllBtn}>
          <Text style={styles.seeAll}>Ver todos</Text>
        </Touch>
      </View>
      <View style={[styles.movBox, shadowSoft]}>
        {recent.map((m, i) => (
          <MovementRow key={m.id} m={m} last={i === recent.length - 1}
            onPress={() => navigate('movement', { movement: m })} />
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  header: {
    backgroundColor: colors.primary, paddingTop: 54, paddingHorizontal: 20, paddingBottom: 70,
    borderBottomLeftRadius: 28, borderBottomRightRadius: 28, overflow: 'hidden',
  },
  seasonChip: {
    alignSelf: 'flex-start', marginTop: 6, backgroundColor: 'rgba(255,255,255,0.16)',
    borderRadius: 12, paddingHorizontal: 10, paddingVertical: 3,
  },
  seasonChipTxt: { color: '#fff', fontSize: 12, fontWeight: '600' },
  xmas: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: xmas.red, overflow: 'hidden',
    marginHorizontal: 16, marginTop: 16, borderRadius: 16, padding: 18,
  },
  xmasTitle: { color: '#fff', fontSize: 16, fontWeight: 'bold' },
  xmasSub: { color: '#fee2e2', fontSize: 12, marginTop: 4, lineHeight: 17 },
  xmasStar: { color: xmas.gold, fontSize: 30 },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 18 },
  hello: { color: colors.onPrimarySoft, fontSize: 15 },
  name: { color: '#fff', fontSize: 24, fontWeight: 'bold' },
  bell: {
    width: touchMin, height: touchMin, borderRadius: touchMin / 2, backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center', justifyContent: 'center',
  },
  bellDot: {
    position: 'absolute', top: 10, right: 11, width: 9, height: 9, borderRadius: 5,
    backgroundColor: '#ef4444', borderWidth: 1.5, borderColor: colors.primary,
  },
  headerLights: { position: 'absolute', top: 0, left: 0, right: 0 },
  mainCard: { backgroundColor: '#064e25', borderRadius: 22, padding: 20, overflow: 'hidden' },
  mainShadow: {
    shadowColor: '#022c14', shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.35,
    shadowRadius: 18, elevation: 10,
  },
  mainTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  mainChip: { backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4 },
  mainChipTxt: { color: '#fff', fontSize: 12, fontWeight: '600' },
  mainBottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 14 },
  mainBrand: { color: '#fde68a', fontSize: 12, fontWeight: '800', letterSpacing: 2 },
  eyeBtn: {
    width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  mainNumber: { color: '#d1fae5', fontSize: 13, letterSpacing: 1.5 },
  mainBalance: { color: '#fff', fontSize: 34, fontWeight: '800', marginTop: 2, letterSpacing: -0.5 },
  mainCurrency: { color: '#bbf7d0', fontSize: 13, marginTop: 16 },
  dots: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, marginTop: 12 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.35)' },
  dotOn: { width: 18, backgroundColor: '#fff' },
  quickRow: {
    flexDirection: 'row', justifyContent: 'space-around',
    marginTop: -40, marginHorizontal: 16, backgroundColor: '#fff',
    borderRadius: 18, paddingVertical: 16, ...shadow,
  },
  quickItem: { alignItems: 'center', flex: 1 },
  quickIconBox: {
    width: 52, height: 52, borderRadius: 16, backgroundColor: colors.softTint,
    alignItems: 'center', justifyContent: 'center', marginBottom: 6,
  },
  quickLabel: { fontSize: 12, color: colors.text, fontWeight: '600' },
  summaryBox: { backgroundColor: '#fff', borderRadius: 18, marginHorizontal: 16, marginTop: 18, padding: 16 },
  summaryHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  summaryTitle: { fontSize: 15, fontWeight: '800', color: colors.text },
  summaryNet: { fontSize: 12, fontWeight: '700', color: colors.primary, backgroundColor: colors.softTint, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10, overflow: 'hidden' },
  summaryRow: { flexDirection: 'row', gap: 12 },
  summaryCard: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  summaryIcon: {
    width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', marginRight: 10,
  },
  ratioTrack: { flexDirection: 'row', height: 8, borderRadius: 4, overflow: 'hidden', marginTop: 14, backgroundColor: colors.border },
  ratioFill: { backgroundColor: '#22c55e' },
  ratioSpent: { backgroundColor: '#ef4444' },
  ratioTxt: { fontSize: 12, color: colors.muted, marginTop: 8 },
  summaryLabel: { fontSize: 12, color: colors.muted },
  summaryValue: { fontSize: 15, fontWeight: 'bold', marginTop: 2 },
  promo: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: colors.slate,
    marginHorizontal: 16, marginTop: 16, borderRadius: 16, padding: 18,
  },
  promoTitle: { color: colors.gold, fontSize: 15, fontWeight: 'bold' },
  promoSub: { color: '#cbd5e1', fontSize: 12, marginTop: 3 },
  sectionTitle: { fontSize: 17, fontWeight: '800', color: colors.text, marginLeft: 20, marginTop: 24, marginBottom: 10 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingRight: 20 },
  seeAllBtn: { marginTop: 24, marginBottom: 10, paddingVertical: 4 },
  seeAll: { color: colors.primary, fontSize: 13, fontWeight: '600' },
  accCard: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', overflow: 'hidden',
    marginHorizontal: 16, padding: 14, paddingLeft: 18, borderRadius: 16, marginBottom: 10,
  },
  accBar: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 5 },
  accIconBox: {
    width: 42, height: 42, borderRadius: 12, backgroundColor: colors.softTint,
    alignItems: 'center', justifyContent: 'center', marginRight: 12,
  },
  accType: { fontSize: 14, fontWeight: '600', color: colors.text },
  accNumber: { fontSize: 12, color: colors.muted, marginTop: 2 },
  accBalance: { fontSize: 15, fontWeight: 'bold', color: colors.text },
  neg: { color: '#dc2626' },
  debtTotal: { fontSize: 15, fontWeight: '800', marginTop: 24, marginBottom: 10 },
  movBox: { backgroundColor: '#fff', marginHorizontal: 16, borderRadius: 14, overflow: 'hidden' },
  bannerCta: { color: '#fde68a', fontSize: 11, fontWeight: '800', marginTop: 2 },
  movRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14 },
  movDivider: { borderBottomWidth: 1, borderBottomColor: colors.border },
  movIcon: {
    width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', marginRight: 12,
  },
  movDesc: { fontSize: 14, color: colors.text },
  movDate: { fontSize: 12, color: colors.muted, marginTop: 2 },
  movAmount: { fontSize: 14, fontWeight: '600' },
});
