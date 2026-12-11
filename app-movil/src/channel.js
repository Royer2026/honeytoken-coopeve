import { Platform } from 'react-native';

// Canal de origen: por donde llego la persona a la app.
// Comparte el link con una etiqueta distinta en cada lugar, por ejemplo:
//   https://coopeve-web.onrender.com/?c=qr        (QR del taller)
//   https://coopeve-web.onrender.com/?c=whatsapp  (grupo de WhatsApp)
// Si se activa el honeytoken, la alerta dice de que canal vino -> sabes por donde se filtro.
const KEY = 'coopeve_c';

function read() {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return 'app-movil';
  try {
    const fromUrl = new URLSearchParams(window.location.search).get('c');
    if (fromUrl) {
      const clean = fromUrl.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40);
      window.localStorage.setItem(KEY, clean);
      return clean;
    }
    return window.localStorage.getItem(KEY) || 'web-directo';
  } catch (e) {
    return 'web';
  }
}

export const CHANNEL = read();
