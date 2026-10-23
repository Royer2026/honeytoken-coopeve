import { Platform, Alert } from 'react-native';

// Aviso multiplataforma: en web usa window.alert (porque Alert.alert de
// react-native no muestra nada en navegador); en movil usa Alert.alert.
export function notify(title, message, onOk) {
  if (Platform.OS === 'web') {
    // eslint-disable-next-line no-alert
    window.alert(`${title}\n\n${message}`);
    if (onOk) onOk();
  } else {
    Alert.alert(title, message, onOk ? [{ text: 'OK', onPress: onOk }] : undefined);
  }
}
