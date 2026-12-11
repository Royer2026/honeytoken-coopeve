// Avisos de la app con diseño propio (en vez de window.alert, que en web
// muestra "coopeve-web.onrender.com dice" y el navegador permite bloquear).
// El componente <DialogHost /> (components/Dialog.js) los dibuja.
//
//   notify(titulo, mensaje, alAceptar?)              -> aviso con botón "Aceptar"
//   ask(titulo, mensaje, [{ text, style, onPress }])  -> varios botones
//   toast(mensaje)                                    -> aviso breve que se va solo

let listener = null;
const pending = [];

export function _setDialogListener(fn) {
  listener = fn;
  while (fn && pending.length) fn(pending.shift());
}

function emit(item) {
  if (listener) listener(item);
  else pending.push(item);
}

export function notify(title, message, onOk) {
  emit({ kind: 'dialog', title, message, buttons: [{ text: 'Aceptar', onPress: onOk }] });
}

export function ask(title, message, buttons) {
  emit({ kind: 'dialog', title, message, buttons });
}

export function toast(message, icon = 'check') {
  emit({ kind: 'toast', message, icon });
}
