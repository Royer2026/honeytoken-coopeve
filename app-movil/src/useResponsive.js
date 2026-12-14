import { useWindowDimensions, Platform } from 'react-native';

// Tamaño de pantalla para adaptar la app a teléfono, tablet y computadora.
// En el teléfono (app nativa) siempre es "phone". En el navegador depende del
// ancho de la ventana, así que se reacomoda sola al cambiar el tamaño.
export function useResponsive() {
  const { width, height } = useWindowDimensions();
  const web = Platform.OS === 'web';
  const isDesktop = web && width >= 1000;
  const isTablet = web && width >= 700 && width < 1000;
  const isPhone = !isDesktop && !isTablet;
  return { width, height, isDesktop, isTablet, isPhone, web };
}
