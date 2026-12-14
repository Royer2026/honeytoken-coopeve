import { Platform } from 'react-native';
import * as Contacts from 'expo-contacts/legacy';

// Elegir un contacto del teléfono para Pago Móvil. Pide permiso primero.
// Devuelve { name, phone } con un celular panameño de 8 dígitos, o null.
function clean(raw) {
  let d = String(raw || '').replace(/\D/g, '');
  if (d.length === 11 && d.startsWith('507')) d = d.slice(3);
  return /^6\d{7}$/.test(d) ? d : null;
}

export async function pickContact() {
  if (Platform.OS === 'web') {
    const nav = typeof navigator !== 'undefined' ? navigator : {};
    if (!nav.contacts || !nav.contacts.select) {
      return { error: 'Este navegador no permite elegir contactos. Escriba el número o use la app de Coopeve en Android.' };
    }
    const [c] = await nav.contacts.select(['name', 'tel'], { multiple: false });
    if (!c) return null;
    const phone = (c.tel || []).map(clean).find(Boolean);
    if (!phone) return { error: 'Ese contacto no tiene un celular de Panamá (8 dígitos que empiecen con 6).' };
    return { name: (c.name || [])[0] || `+507 ${phone}`, phone };
  }
  if (!(await Contacts.isAvailableAsync())) return { error: 'Este dispositivo no tiene agenda de contactos.' };
  const { status } = await Contacts.requestPermissionsAsync();
  if (status !== 'granted') {
    return { error: 'Sin permiso para ver sus contactos. Puede activarlo en Ajustes del teléfono → Apps → Coopeve → Permisos.' };
  }
  const c = await Contacts.presentContactPickerAsync();
  if (!c) return null;
  const phone = (c.phoneNumbers || []).map((p) => clean(p.number || p.digits)).find(Boolean);
  if (!phone) return { error: 'Ese contacto no tiene un celular de Panamá (8 dígitos que empiecen con 6).' };
  return { name: c.name || `+507 ${phone}`, phone };
}
