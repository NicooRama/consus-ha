/**
 * Íconos propios de la app ("consus:…"), dibujados en la grilla de 24×24 de Material Design Icons
 * para cosas que MDI no tiene. Home Assistant no los conoce: allá la entidad se ve sin ícono.
 */
export interface CustomIcon {
  path: string;
  /** Rellenar con la regla evenodd (para los huecos dentro de la insignia). */
  evenodd?: boolean;
}

// Cortina roller a medio bajar (barra, rieles y tela), recortada abajo a la derecha para una insignia,
// como hace MDI con sus variantes (-alert, -cog…).
const SHADE = 'M4 3H20V11.5H11V13.6C11.5 13.9 11.8 14.4 11.8 15C11.8 16 11 16.8 10 16.8S8.2 16 8.2 15C8.2 14.4 8.5 13.9 9 13.6V11.5H6V19H11V21H2V19H4Z';
// Insignia redonda abajo a la derecha.
const BADGE = 'M17.5 13A4.5 4.5 0 1 0 17.5 22A4.5 4.5 0 1 0 17.5 13Z';

export const CUSTOM_ICONS: Record<string, CustomIcon> = {
  // Parar la cortina: insignia con un cuadrado de stop.
  'consus:roller-shade-stop': { path: `${SHADE}${BADGE}M15.75 15.75H19.25V19.25H15.75Z`, evenodd: true },
  // Pausa: para controles que llaman así al stop.
  'consus:roller-shade-pause': { path: `${SHADE}${BADGE}M15.6 15.5H16.9V19.5H15.6ZM18.1 15.5H19.4V19.5H18.1Z`, evenodd: true },
  // Canal siguiente: insignia con una flecha.
  'consus:roller-shade-channel-next': { path: `${SHADE}${BADGE}M14.75 16.75H17.25V15L20.25 17.5L17.25 20V18.25H14.75Z`, evenodd: true },
  // Cambiar de canal: insignia con flechas de ida y vuelta.
  'consus:roller-shade-swap': {
    path: `${SHADE}${BADGE}M14.5 15.6H18.5V14.6L20.4 16.25L18.5 17.9V16.9H14.5ZM20.5 18.1V19.4H16.5V20.4L14.6 18.75L16.5 17.1V18.1Z`,
    evenodd: true,
  },
  // Cambiar de canal (de cortina) en el control: dos rollers con una flecha de ida y vuelta.
  'consus:roller-shade-channel': {
    path:
      'M2 2H11V3.75H10.25V7.5H10.75V8.75H2.25V7.5H2.75V3.75H2Z' +
      'M13 2H22V3.75H21.25V11H21.75V12.25H13.25V11H13.75V3.75H13Z' +
      'M2 18.5L6 15V17.25H18V15L22 18.5L18 22V19.75H6V22Z',
  },
};

export const isCustomIcon = (name: string) => name in CUSTOM_ICONS;
