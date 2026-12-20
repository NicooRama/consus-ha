/** Escenas: estado deseado por entidad, en el formato de scenes.yaml de Home Assistant. */
import { COLOR_MODES, hsToRgb, isRgb } from '../lib/color';
import { domainOf } from './domains';
import type { HassEntity } from './types';

export type SceneState = Record<string, unknown> & { state: string };

/** Dominios que se pueden incluir en una escena desde la app. */
export const SCENE_DOMAINS = ['light', 'switch', 'fan', 'cover', 'input_boolean', 'media_player'];

/** Estado actual de la entidad como punto de partida para la escena (igual que hace el editor de HA). */
export function snapshot(e: HassEntity): SceneState {
  const d = domainOf(e.entity_id);
  const a = e.attributes;
  if (d === 'light') {
    if (e.state !== 'on') return { state: 'off' };
    const s: SceneState = { state: 'on' };
    if (a.brightness != null) s.brightness = a.brightness;
    if (COLOR_MODES.includes(a.color_mode)) {
      const rgb = isRgb(a.rgb_color) ? a.rgb_color : Array.isArray(a.hs_color) ? hsToRgb(a.hs_color[0], a.hs_color[1]) : null;
      if (rgb) Object.assign(s, { color_mode: 'rgb', rgb_color: rgb });
    } else if (a.color_mode === 'color_temp' && a.color_temp_kelvin != null) {
      Object.assign(s, { color_mode: 'color_temp', color_temp_kelvin: a.color_temp_kelvin });
    }
    return s;
  }
  if (d === 'cover') {
    const s: SceneState = { state: e.state === 'closed' || e.state === 'closing' ? 'closed' : 'open' };
    if (a.current_position != null) s.current_position = a.current_position;
    return s;
  }
  if (d === 'fan') {
    return e.state === 'on' && a.percentage != null ? { state: 'on', percentage: a.percentage } : { state: e.state === 'on' ? 'on' : 'off' };
  }
  if (d === 'media_player') return { state: e.state === 'off' ? 'off' : 'on' };
  return { state: e.state === 'on' ? 'on' : 'off' };
}
