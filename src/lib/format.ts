import { domainOf, isOpening, isPresence } from '../ha/domains';
import type { HassEntity } from '../ha/types';

export function slugify(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

const nf = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 1 });
const rtf = new Intl.RelativeTimeFormat('es', { numeric: 'auto' });

export function formatNumber(v: number, digits = 1): string {
  return digits === 1 ? nf.format(v) : new Intl.NumberFormat('es-AR', { maximumFractionDigits: digits }).format(v);
}

export function timeAgo(iso: string | number): string {
  const diff = (new Date(iso).getTime() - Date.now()) / 1000;
  const abs = Math.abs(diff);
  if (abs < 45) return 'recién';
  if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour');
  return rtf.format(Math.round(diff / 86400), 'day');
}

export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
}

export function parseDuration(text: string | undefined): number {
  if (!text) return 0;
  const parts = text.split(':').map(Number);
  while (parts.length < 3) parts.unshift(0);
  return parts[0] * 3600 + parts[1] * 60 + parts[2];
}

export const HVAC_LABELS: Record<string, string> = {
  off: 'Apagado',
  heat: 'Calor',
  cool: 'Frío',
  auto: 'Auto',
  heat_cool: 'Calor/frío',
  dry: 'Seco',
  fan_only: 'Ventilación',
  fan: 'Ventilación',
};

export const FAN_MODE_LABELS: Record<string, string> = {
  auto: 'Auto',
  quiet: 'Silencioso',
  silent: 'Silencioso',
  lowest: 'Mínima',
  low: 'Baja',
  min: 'Mínima',
  mid: 'Media',
  med: 'Media',
  middle: 'Media',
  medium: 'Media',
  high: 'Alta',
  highest: 'Máxima',
  max: 'Máxima',
  maximum: 'Máxima',
  turbo: 'Turbo',
  focus: 'Enfocado',
  diffuse: 'Difuso',
  on: 'Encendido',
  off: 'Apagado',
};

export const SWING_MODE_LABELS: Record<string, string> = {
  off: 'Fija',
  on: 'Oscilando',
  auto: 'Auto',
  both: 'En ambos sentidos',
  vertical: 'Vertical',
  horizontal: 'Horizontal',
  top: 'Arriba',
  high: 'Alta',
  middle: 'Media',
  medium: 'Media',
  low: 'Baja',
  bottom: 'Abajo',
  swing: 'Oscilando',
  static: 'Fija',
};

/** Etiqueta en castellano de un modo de ventilador/oscilación (los archivos usan nombres libres). */
export const modeLabel = (labels: Record<string, string>, v: string) => labels[v.toLowerCase()] ?? v.charAt(0).toUpperCase() + v.slice(1).replace(/_/g, ' ');

export const HVAC_ACTION_LABELS: Record<string, string> = {
  heating: 'Calentando',
  cooling: 'Enfriando',
  idle: 'En espera',
  off: 'Apagado',
  drying: 'Secando',
  fan: 'Ventilando',
};

export function numericState(e: HassEntity): number | null {
  const v = Number(e.state);
  return e.state !== '' && Number.isFinite(v) ? v : null;
}

/** Estado legible en español. */
export function formatState(e: HassEntity): string {
  const d = domainOf(e.entity_id);
  const a = e.attributes;
  if (e.state === 'unavailable') return 'No disponible';
  // Escenas y botones no tienen estado: "unknown" sólo significa que nunca se usaron.
  if (e.state === 'unknown' && d === 'scene') return 'Sin usar todavía';
  if (e.state === 'unknown' && (d === 'button' || d === 'input_button')) return 'Sin usar todavía';
  if (e.state === 'unknown') return 'Desconocido';
  switch (d) {
    case 'light':
      if (e.state !== 'on') return 'Apagada';
      return a.brightness != null ? `${Math.round(a.brightness / 2.55)}%` : 'Encendida';
    case 'fan':
      if (e.state !== 'on') return 'Apagado';
      return a.percentage != null ? `${a.percentage}%` : 'Encendido';
    case 'switch':
    case 'input_boolean':
    case 'automation':
      return e.state === 'on' ? 'Encendido' : 'Apagado';
    case 'climate': {
      const mode = HVAC_LABELS[e.state] ?? e.state;
      if (e.state === 'off') return a.current_temperature != null ? `Apagado · ${formatNumber(a.current_temperature)}°` : 'Apagado';
      return a.temperature != null ? `${mode} · ${formatNumber(a.temperature)}°` : mode;
    }
    case 'cover': {
      const labels: Record<string, string> = { open: 'Abierta', closed: 'Cerrada', opening: 'Abriendo…', closing: 'Cerrando…' };
      const pos = a.current_position;
      if (e.state === 'open' && pos != null && pos < 100) return `Abierta ${pos}%`;
      return labels[e.state] ?? e.state;
    }
    case 'lock': {
      const labels: Record<string, string> = { locked: 'Cerrada', unlocked: 'Abierta', locking: 'Cerrando…', unlocking: 'Abriendo…', jammed: 'Trabada', open: 'Abierta' };
      return labels[e.state] ?? e.state;
    }
    case 'binary_sensor': {
      const on = e.state === 'on';
      if (isOpening(e)) return on ? 'Abierta' : 'Cerrada';
      if (isPresence(e)) return on ? 'Movimiento' : 'Sin movimiento';
      if (a.device_class === 'moisture') return on ? 'Fuga detectada' : 'Seco';
      if (a.device_class === 'smoke') return on ? '¡Humo!' : 'Sin humo';
      if (a.device_class === 'connectivity') return on ? 'Conectado' : 'Desconectado';
      if (a.device_class === 'problem') return on ? 'Problema' : 'OK';
      return on ? 'Activo' : 'Inactivo';
    }
    case 'sensor': {
      if (a.device_class === 'timestamp') return timeAgo(e.state);
      const n = numericState(e);
      const unit = a.unit_of_measurement ? (String(a.unit_of_measurement).startsWith('°') || a.unit_of_measurement === '%' ? a.unit_of_measurement : ` ${a.unit_of_measurement}`) : '';
      return n != null ? `${formatNumber(n)}${unit}` : e.state;
    }
    case 'media_player': {
      const labels: Record<string, string> = { playing: 'Reproduciendo', paused: 'En pausa', idle: 'Inactivo', off: 'Apagado', on: 'Encendido', standby: 'En espera', buffering: 'Cargando…' };
      if ((e.state === 'playing' || e.state === 'paused') && a.media_title) return `${e.state === 'paused' ? '⏸ ' : ''}${a.media_title}`;
      return labels[e.state] ?? e.state;
    }
    case 'scene':
      return 'Escena';
    case 'script':
      return e.state === 'on' ? 'Ejecutando…' : 'Script';
    case 'input_button':
    case 'button':
      return e.state && e.state !== 'unknown' ? `Usado ${timeAgo(e.state)}` : 'Nunca usado';
    case 'timer': {
      if (e.state === 'idle') return a.duration ? `Listo · ${a.duration}` : 'Inactivo';
      if (e.state === 'paused') return `En pausa · ${a.remaining ?? ''}`;
      if (a.finishes_at) return `Quedan ${formatDuration((new Date(a.finishes_at).getTime() - Date.now()) / 1000)}`;
      return 'En marcha';
    }
    case 'counter':
      return e.state;
    case 'input_number':
    case 'number': {
      const n = numericState(e);
      return n != null ? `${formatNumber(n, 2)}${a.unit_of_measurement ? ` ${a.unit_of_measurement}` : ''}` : e.state;
    }
    case 'input_text':
      return e.state || '(vacío)';
    case 'vacuum': {
      const labels: Record<string, string> = { cleaning: 'Limpiando', docked: 'En la base', returning: 'Volviendo', idle: 'Inactiva', paused: 'En pausa', error: 'Error' };
      return labels[e.state] ?? e.state;
    }
    case 'person':
    case 'device_tracker':
      return e.state === 'home' ? 'En casa' : e.state === 'not_home' ? 'Fuera' : e.state;
    case 'sun':
      return e.state === 'above_horizon' ? 'De día' : 'De noche';
  }
  return e.state;
}
