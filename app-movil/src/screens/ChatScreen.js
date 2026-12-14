import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors, touchMin } from '../theme';
import Touch from '../components/Touch';
import Icon from '../components/Icon';
import ScreenHeader from '../components/ScreenHeader';
import { chatFetch, chatSend } from '../api';
import { chatId, markSeen } from '../chat';
import { notify } from '../notify';

// Asistente virtual: responde preguntas comunes. Si no sabe, o si el cliente lo
// pide, pasa la conversación a un asesor humano que contesta desde el panel.
const TOPICS = [
  { chip: 'Transferencias', keys: ['transfer', 'codigo', 'otp', 'enviar dinero'],
    a: 'Para transferir vaya a Inicio → Transferir. Al confirmar le enviamos un código de 6 dígitos a su correo registrado; vence en 5 minutos. Si no le llega, revise spam o pulse "Reenviar código".' },
  { chip: 'Tarjeta perdida', keys: ['tarjeta', 'perdi', 'robo', 'robaron', 'congelar', 'bloquear'],
    a: 'Vaya a Tarjetas y toque "Congelar": nadie podrá usarla. Para reactivarla le pediremos un código enviado a su correo. Si ve consumos que no reconoce, escriba "asesor" y lo atendemos.' },
  { chip: 'Pago Móvil', keys: ['pago movil', 'celular', 'yappy', 'qr', 'cobro', 'limite'],
    a: 'Con Pago Móvil envía hasta B/.500 por transacción y B/.500 acumulados al día a cualquier celular de Panamá, sin comisión. En "Cobrar" puede compartir su código QR o un enlace para que le paguen.' },
  { chip: 'Pago automático', keys: ['automatic', 'servicio', 'luz', 'agua', 'internet', 'factura'],
    a: 'En Pagar servicios active el interruptor "Pago automático" del servicio. Guardamos su número de contrato y pagamos la factura el día de vencimiento. Puede quitarlo cuando quiera.' },
  { chip: 'Préstamos', keys: ['prestamo', 'credito', 'cuota', 'deuda', 'hipoteca'],
    a: 'En Inicio, sección "Mis deudas", toque un préstamo para ver su saldo, la próxima cuota y pagarla desde su cuenta.' },
  { chip: 'Sucursales y horario', keys: ['sucursal', 'horario', 'direccion', 'oficina', 'telefono', 'llamar'],
    a: 'Atendemos de lunes a viernes de 8:00 a 16:00 (David y Santiago también sábados de 8:00 a 12:00). La línea 24/7 es *2667. En Ayuda → Sucursales verá la lista completa.' },
  { chip: 'Olvidé mi clave', keys: ['clave', 'contrasena', 'password', 'olvide', 'acceso'],
    a: 'En la pantalla de inicio de sesión toque "Olvidé mi clave": responda sus preguntas de seguridad y le enviaremos un código a su correo para crear una nueva. Si no recuerda las respuestas, vaya a una sucursal con su cédula. Nunca le pediremos su contraseña por chat.' },
];

const norm = (t) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const WANTS_HUMAN = ['asesor', 'humano', 'persona', 'agente', 'ejecutivo', 'reclamo', 'fraude'];
const now = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

export default function ChatScreen({ profile, goBack, navigate }) {
  const conv = chatId(profile);
  const [msgs, setMsgs] = useState([
    { key: 'hola', sender: 'bot', text: `¡Hola, ${profile.firstName}! Soy Coopi, el asistente virtual de Coopeve. ¿En qué le ayudo? Elija un tema o escriba su pregunta.`, ts: now() },
  ]);
  const [text, setText] = useState('');
  const [human, setHuman] = useState(false);
  const [sending, setSending] = useState(false);
  const lastId = useRef(0);
  const joined = useRef(false);
  const scroller = useRef(null);

  const push = (m) => setMsgs((list) => [...list, { key: `${Date.now()}-${Math.random()}`, ts: now(), ...m }]);

  // Trae los mensajes del servidor (respuestas del asesor) y los agrega.
  const sync = async () => {
    try {
      const nuevos = await chatFetch(conv, lastId.current);
      if (!nuevos.length) return;
      lastId.current = nuevos[nuevos.length - 1].id;
      const asesor = nuevos.filter((m) => m.sender === 'asesor');
      if (asesor.length) markSeen(profile, asesor[asesor.length - 1].id);
      setMsgs((list) => {
        const extra = [];
        nuevos.forEach((m) => {
          if (m.sender === 'asesor' && !joined.current) {
            joined.current = true;
            extra.push({ key: `join-${m.id}`, sender: 'sistema', text: 'Un asesor de Coopeve se unió al chat.' });
          }
          if (!list.some((x) => x.serverId === m.id)) {
            extra.push({ key: `s-${m.id}`, serverId: m.id, sender: m.sender, text: m.text, ts: m.ts });
          }
        });
        return [...list, ...extra];
      });
      setHuman(true);
    } catch (e) { /* sin conexión: se reintenta en el siguiente ciclo */ }
  };

  useEffect(() => {
    sync();
    const id = setInterval(sync, 4000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const t = setTimeout(() => scroller.current?.scrollToEnd({ animated: true }), 60);
    return () => clearTimeout(t);
  }, [msgs.length]);

  const toServer = async (body) => {
    setSending(true);
    try {
      const m = await chatSend(conv, profile.fullName, body);
      lastId.current = Math.max(lastId.current, m.id);
      setMsgs((list) => (list.some((x) => x.serverId === m.id) ? list
        : [...list, { key: `s-${m.id}`, serverId: m.id, sender: 'cliente', text: m.text, ts: m.ts }]));
      return true;
    } catch (e) {
      notify('Chat', e.message);
      return false;
    } finally {
      setSending(false);
    }
  };

  const callHuman = async (motivo) => {
    if (human) return;
    push({ sender: 'sistema', text: 'Le estamos comunicando con un asesor. Le responderá aquí mismo; si sale del chat, le avisaremos en la campana de Inicio.' });
    const ok = await toServer(motivo || 'Quiero hablar con un asesor.');
    if (ok) setHuman(true);
  };

  const answer = (q) => {
    const n = norm(q);
    if (WANTS_HUMAN.some((k) => n.includes(k))) { callHuman(q); return; }
    const t = TOPICS.find((x) => x.keys.some((k) => n.includes(k)));
    setTimeout(() => push(t
      ? { sender: 'bot', text: t.a + '\n\n¿Le ayudo con algo más?' }
      : { sender: 'bot', text: 'No estoy seguro de haber entendido. Puede elegir un tema de abajo o tocar "Hablar con un asesor" y una persona le atenderá.' }), 500);
  };

  const send = async () => {
    const q = text.trim();
    if (!q || sending) return;
    setText('');
    if (human) { await toServer(q); return; }
    push({ sender: 'cliente', text: q });
    answer(q);
  };

  const pickTopic = (t) => {
    push({ sender: 'cliente', text: t.chip });
    setTimeout(() => push({ sender: 'bot', text: t.a + '\n\n¿Le ayudo con algo más?' }), 400);
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScreenHeader title="Chat de ayuda" sub={human ? 'Atención con asesor' : 'Asistente virtual · responde al instante'}
        onBack={goBack} onHome={() => navigate('home')} />
      <ScrollView ref={scroller} contentContainerStyle={{ padding: 16, paddingBottom: 12, gap: 10 }}>
        {msgs.map((m) => (m.sender === 'sistema' ? (
          <Text key={m.key} style={styles.system}>{m.text}</Text>
        ) : (
          <View key={m.key} style={[styles.row, m.sender === 'cliente' && { justifyContent: 'flex-end' }]}>
            {m.sender !== 'cliente' && (
              <View style={[styles.avatar, m.sender === 'asesor' && { backgroundColor: '#0369a1' }]}>
                <Icon name={m.sender === 'asesor' ? 'user' : 'chat'} size={15} color="#fff" />
              </View>
            )}
            <View style={[styles.bubble, m.sender === 'cliente' ? styles.mine : styles.theirs]}>
              {m.sender === 'asesor' && <Text style={styles.who}>Asesor Coopeve</Text>}
              <Text style={[styles.txt, m.sender === 'cliente' && { color: '#fff' }]}>{m.text}</Text>
              <Text style={[styles.time, m.sender === 'cliente' && { color: 'rgba(255,255,255,0.75)' }]}>{m.ts}</Text>
            </View>
          </View>
        )))}
        {human && !joined.current && (
          <View style={styles.waiting}><ActivityIndicator size="small" color={colors.primary} /><Text style={styles.waitTxt}>Esperando a un asesor…</Text></View>
        )}
      </ScrollView>

      {!human && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, flexShrink: 0 }}
          contentContainerStyle={{ paddingHorizontal: 12, paddingVertical: 8, gap: 8 }} keyboardShouldPersistTaps="handled">
          <Touch style={[styles.chip, styles.chipHuman]} onPress={() => callHuman()} hitSlop={0}>
            <Icon name="user" size={14} color="#fff" style={{ marginRight: 6 }} />
            <Text style={[styles.chipTxt, { color: '#fff' }]}>Hablar con un asesor</Text>
          </Touch>
          {TOPICS.map((t) => (
            <Touch key={t.chip} style={styles.chip} onPress={() => pickTopic(t)} hitSlop={0}>
              <Text style={styles.chipTxt}>{t.chip}</Text>
            </Touch>
          ))}
        </ScrollView>
      )}

      <View style={styles.inputRow}>
        <TextInput style={styles.input} value={text} onChangeText={setText} placeholder="Escriba su mensaje"
          placeholderTextColor={colors.placeholder} maxLength={500} onSubmitEditing={send} returnKeyType="send"
          accessibilityLabel="Mensaje" />
        <Touch style={styles.sendBtn} onPress={send} disabled={sending} accessibilityLabel="Enviar mensaje" hitSlop={0}>
          {sending ? <ActivityIndicator color="#fff" /> : <Icon name="arrowRight" size={20} color="#fff" />}
        </Touch>
      </View>
      <Text style={styles.safe}>Nunca le pediremos su contraseña ni códigos por este chat.</Text>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  avatar: { width: 30, height: 30, borderRadius: 15, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  bubble: { maxWidth: '78%', borderRadius: 16, paddingHorizontal: 13, paddingVertical: 9 },
  theirs: { backgroundColor: '#fff', borderBottomLeftRadius: 4 },
  mine: { backgroundColor: colors.primary, borderBottomRightRadius: 4 },
  who: { fontSize: 11, fontWeight: '800', color: '#0369a1', marginBottom: 2 },
  txt: { fontSize: 14, color: colors.text, lineHeight: 20 },
  time: { fontSize: 10, color: colors.muted, marginTop: 3, alignSelf: 'flex-end' },
  system: { alignSelf: 'center', textAlign: 'center', fontSize: 12, color: colors.muted, backgroundColor: '#e2e8f0', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6, maxWidth: '90%' },
  waiting: { flexDirection: 'row', alignItems: 'center', alignSelf: 'center', gap: 8, marginTop: 4 },
  waitTxt: { fontSize: 12, color: colors.muted },
  chip: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 18, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 14, minHeight: 36 },
  chipHuman: { backgroundColor: '#0369a1', borderColor: '#0369a1' },
  chipTxt: { fontSize: 13, fontWeight: '700', color: colors.primary },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingTop: 6, backgroundColor: colors.bg },
  input: { flex: 1, backgroundColor: '#fff', borderRadius: 22, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 16, paddingVertical: 11, fontSize: 15, color: colors.text },
  sendBtn: { width: touchMin + 2, height: touchMin + 2, borderRadius: 24, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  safe: { fontSize: 11, color: colors.muted, textAlign: 'center', paddingVertical: 8 },
});
