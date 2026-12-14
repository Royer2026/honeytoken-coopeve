import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { colors } from '../theme';
import Touch from './Touch';
import Icon from './Icon';

// Preguntas de seguridad, como en la banca en línea: sirven para confirmar que
// es usted cuando cambia sus datos (en lugar de la contraseña).
export const QUESTIONS = [
  '¿Nombre de su madre?',
  '¿Nombre de su padre?',
  '¿Nombre de su abuela materna?',
  '¿Nombre de su abuela paterna?',
  '¿Nombre de su abuelo materno?',
  '¿Nombre de su primera mascota?',
  '¿Ciudad donde nació?',
  '¿Nombre de su escuela primaria?',
];

export const emptyQA = () => [{ question: QUESTIONS[0], answer: '' }, { question: QUESTIONS[2], answer: '' }];

export function qaProblem(items) {
  if (items.some((it) => it.answer.trim().length < 2)) return 'Responda las dos preguntas de seguridad.';
  if (items[0].question === items[1].question) return 'Elija dos preguntas distintas.';
  return null;
}

// Editor de las 2 preguntas: cada una se elige de la lista y se responde.
export function QuestionEditor({ value, onChange }) {
  const [open, setOpen] = useState(null);
  const set = (i, patch) => onChange(value.map((it, j) => (j === i ? { ...it, ...patch } : it)));
  return (
    <View>
      {value.map((it, i) => (
        <View key={i} style={{ marginTop: i ? 14 : 4 }}>
          <Touch style={styles.picker} onPress={() => setOpen(open === i ? null : i)} hitSlop={0}
            accessibilityLabel={`Pregunta ${i + 1}: ${it.question}. Cambiar pregunta`}>
            <Text style={styles.pickerTxt}>{it.question}</Text>
            <Icon name={open === i ? 'chevronLeft' : 'chevronRight'} size={18} color={colors.muted}
              style={{ transform: [{ rotate: '90deg' }] }} />
          </Touch>
          {open === i && (
            <View style={styles.list}>
              {QUESTIONS.filter((q) => q !== value[1 - i].question).map((q) => (
                <Touch key={q} style={[styles.opt, q === it.question && styles.optOn]} hitSlop={0}
                  onPress={() => { set(i, { question: q }); setOpen(null); }}>
                  <Text style={[styles.optTxt, q === it.question && { color: colors.primary, fontWeight: '700' }]}>{q}</Text>
                </Touch>
              ))}
            </View>
          )}
          <TextInput style={styles.input} value={it.answer} onChangeText={(t) => set(i, { answer: t })}
            placeholder="Su respuesta" placeholderTextColor={colors.placeholder} autoCapitalize="words"
            maxLength={60} accessibilityLabel={`Respuesta a ${it.question}`} />
        </View>
      ))}
      <Text style={styles.hint}>No distingue mayúsculas ni tildes. Guárdelas bien: se piden para confirmar cambios en su cuenta.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  picker: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#f0fdf4', borderRadius: 12, borderWidth: 1, borderColor: '#bbf7d0', paddingHorizontal: 14, minHeight: 46 },
  pickerTxt: { flex: 1, fontSize: 14, fontWeight: '700', color: colors.text },
  list: { backgroundColor: '#fff', borderRadius: 12, borderWidth: 1, borderColor: colors.border, marginTop: 6, overflow: 'hidden' },
  opt: { paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.border },
  optOn: { backgroundColor: '#f0fdf4' },
  optTxt: { fontSize: 14, color: colors.text },
  input: { backgroundColor: '#f8fafc', borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 14, fontSize: 15, color: colors.text, marginTop: 6 },
  hint: { fontSize: 12, color: colors.muted, marginTop: 8, lineHeight: 17 },
});
