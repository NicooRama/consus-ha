/**
 * Dashboards (Lovelace) de Home Assistant.
 * Trabajamos directamente sobre el formato de HA, así lo que se crea acá también se ve en Home Assistant
 * y viceversa. Las tarjetas que no sabemos editar se conservan intactas.
 */
import { slugify } from '../lib/format';
import { colorName, isRgb, type Rgb } from '../lib/color';
import { domainOf, entityName, HOME_DOMAINS, type TapOverride } from './domains';
import type { Area, Device, EntityRegistryEntry, HassEntities } from './types';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Raw = Record<string, any>;

export interface Dashboard {
  id: string;
  url_path: string;
  title: string;
  icon?: string | null;
  show_in_sidebar: boolean;
  require_admin: boolean;
  mode: 'storage' | 'yaml';
}

export interface DashboardInput {
  title: string;
  icon?: string | null;
  show_in_sidebar: boolean;
  require_admin: boolean;
}

export type LCard = Raw & { type: string };

export interface LSection {
  type?: string;
  title?: string;
  cards?: LCard[];
  [key: string]: unknown;
}

export interface LView {
  title?: string;
  path?: string;
  icon?: string;
  type?: string;
  cards?: LCard[];
  sections?: LSection[];
  max_columns?: number;
  [key: string]: unknown;
}

export interface LovelaceConfig {
  title?: string;
  views: LView[];
  [key: string]: unknown;
}

/** Clave de ruta: el dashboard principal de HA no tiene url_path. */
export const DEFAULT_KEY = 'lovelace';
export const keyToUrlPath = (key: string): string | null => (key === DEFAULT_KEY ? null : key);

/** HA exige que url_path tenga un guion. */
export function urlPathFor(title: string, taken: string[]): string {
  let base = slugify(title).replace(/_/g, '-') || 'panel';
  if (!base.includes('-')) base = `panel-${base}`;
  let path = base;
  for (let i = 2; taken.includes(path); i++) path = `${base}-${i}`;
  return path;
}

/** Secciones de una vista. Las vistas "clásicas" (masonry) se tratan como una sola sección implícita. */
export function viewSections(view: LView): { sections: LSection[]; implicit: boolean } {
  if (view.sections) return { sections: view.sections, implicit: false };
  return { sections: [{ cards: view.cards ?? [] }], implicit: true };
}

export function withSections(view: LView, sections: LSection[], implicit: boolean): LView {
  if (implicit) return { ...view, cards: sections[0]?.cards ?? [] };
  return { ...view, sections };
}

/** Tarjetas chicas (ocupan media columna en una sección). */
export const isSmallCard = (c: LCard) => ['tile', 'button', 'entity', 'light'].includes(c.type);

export function cardEntityIds(card: LCard): string[] {
  const ids: string[] = [];
  if (typeof card.entity === 'string') ids.push(card.entity);
  for (const e of card.entities ?? []) {
    if (typeof e === 'string') ids.push(e);
    else if (e && typeof e.entity === 'string') ids.push(e.entity);
  }
  return ids;
}

export function newView(title: string, taken: string[]): LView {
  let path = slugify(title).replace(/_/g, '-') || 'vista';
  for (let i = 2; taken.includes(path); i++) path = `${slugify(title).replace(/_/g, '-') || 'vista'}-${i}`;
  return { title, path, type: 'sections', max_columns: 4, sections: [] };
}

export function newSection(title?: string): LSection {
  return { type: 'grid', cards: title ? [{ type: 'heading', heading: title }] : [] };
}

/** Panel inicial: una sección por habitación con sus dispositivos. */
export function generateFromAreas(
  title: string,
  ctx: { entities: HassEntities; registry: Record<string, EntityRegistryEntry>; devices: Record<string, Device>; areas: Area[] },
): LovelaceConfig {
  const areaOf = (id: string) => {
    const r = ctx.registry[id];
    return r?.area_id ?? (r?.device_id ? ctx.devices[r.device_id]?.area_id : null) ?? null;
  };
  const visible = Object.values(ctx.entities).filter((e) => {
    const r = ctx.registry[e.entity_id];
    return HOME_DOMAINS.has(domainOf(e.entity_id)) && !r?.hidden_by && !r?.disabled_by && !r?.entity_category;
  });
  const byName = (a: string, b: string) => entityName(ctx.entities[a], ctx.registry[a]).localeCompare(entityName(ctx.entities[b], ctx.registry[b]), 'es');
  const sections: LSection[] = ctx.areas
    .map((area) => {
      const ids = visible.filter((e) => areaOf(e.entity_id) === area.area_id).map((e) => e.entity_id).sort(byName);
      if (!ids.length) return null;
      return {
        type: 'grid',
        cards: [{ type: 'heading', heading: area.name, ...(area.icon ? { icon: area.icon } : {}) }, ...ids.map((id) => ({ type: 'tile', entity: id }))],
      } as LSection;
    })
    .filter((s): s is LSection => !!s);
  return { title, views: [{ title: 'Inicio', path: 'inicio', icon: 'mdi:home', type: 'sections', max_columns: 4, sections }] };
}

export const emptyConfig = (title: string): LovelaceConfig => ({ title, views: [{ title: 'Inicio', path: 'inicio', type: 'sections', max_columns: 4, sections: [newSection()] }] });

// ---------------------------------------------------------------------------
// Catálogo de tarjetas editables desde la app
// ---------------------------------------------------------------------------

export interface CardKind {
  type: string;
  title: string;
  hint: string;
  icon: string;
}

export const CARD_KINDS: CardKind[] = [
  { type: 'tile', title: 'Dispositivos', hint: 'Una tarjeta por dispositivo, como en Inicio.', icon: 'mdi:view-grid-outline' },
  { type: 'entities', title: 'Lista', hint: 'Varias entidades en una lista con interruptores.', icon: 'mdi:format-list-bulleted' },
  { type: 'glance', title: 'Vistazo', hint: 'Íconos y estados en una grilla compacta.', icon: 'mdi:eye-outline' },
  { type: 'heading', title: 'Título', hint: 'Un encabezado para ordenar la sección.', icon: 'mdi:format-header-1' },
  { type: 'markdown', title: 'Texto', hint: 'Notas o información, con plantillas.', icon: 'mdi:text' },
  { type: 'history-graph', title: 'Gráfico', hint: 'Historial de uno o más sensores.', icon: 'mdi:chart-line' },
  { type: 'gauge', title: 'Indicador', hint: 'Un valor con su escala, tipo velocímetro.', icon: 'mdi:gauge' },
];

export const EDITABLE_CARD_TYPES = new Set(CARD_KINDS.map((k) => k.type));

export function cardLabel(card: LCard): string {
  return CARD_KINDS.find((k) => k.type === card.type)?.title ?? card.type.replace(/^custom:/, '');
}

// ---------------------------------------------------------------------------
// Acción al tocar (tap_action, mismo formato que Home Assistant)
// ---------------------------------------------------------------------------

/** Cómo se edita el tap_action desde la app. 'custom' = otro configurado en HA (se conserva tal cual). */
export type TapKind = 'default' | 'toggle' | 'color' | 'scene' | 'custom';

const tapService = (t: Raw): string => String(t.perform_action ?? t.service ?? '');

export function tapKind(card: LCard): TapKind {
  const t = card.tap_action;
  if (!t || typeof t !== 'object') return 'default';
  if (t.action === 'more-info') return 'default';
  if (t.action === 'toggle') return 'toggle';
  if (t.action === 'perform-action' || t.action === 'call-service') {
    const svc = tapService(t);
    if (svc === 'light.turn_on' && isRgb(t.data?.rgb_color ?? t.service_data?.rgb_color)) return 'color';
    if (svc === 'scene.turn_on') return 'scene';
  }
  return 'custom';
}

export const colorTap = (entityId: string, rgb: Rgb, brightnessPct?: number | null): Raw => ({
  action: 'perform-action',
  perform_action: 'light.turn_on',
  target: { entity_id: entityId },
  data: { rgb_color: rgb, ...(brightnessPct ? { brightness_pct: brightnessPct } : {}) },
});

export const sceneTap = (sceneId: string): Raw => ({
  action: 'perform-action',
  perform_action: 'scene.turn_on',
  target: { entity_id: sceneId },
});

/** Traduce el tap_action de la tarjeta a lo que hace la app. undefined = acción principal por defecto. */
export function tapActionOf(card: LCard): TapOverride | undefined {
  const t = card.tap_action;
  if (!t || typeof t !== 'object') return undefined;
  switch (t.action) {
    case 'more-info':
      return 'more-info';
    case 'none':
      return 'none';
    case 'toggle':
      return card.entity ? { domain: 'homeassistant', service: 'toggle', target: card.entity, label: 'Encender/apagar' } : undefined;
    case 'perform-action':
    case 'call-service': {
      const [domain, service] = tapService(t).split('.');
      if (!domain || !service) return undefined;
      const data: Raw = { ...(t.service_data ?? {}), ...(t.data ?? {}) };
      const target = t.target?.entity_id ?? data.entity_id ?? null;
      delete data.entity_id;
      const rgb = data.rgb_color;
      const label =
        domain === 'light' && service === 'turn_on' && isRgb(rgb)
          ? `Poner en ${(colorName(rgb) ?? 'color').toLowerCase()}`
          : domain === 'scene' && service === 'turn_on'
            ? 'Activar la escena'
            : `Ejecutar ${domain}.${service}`;
      return { domain, service, data, target, label };
    }
    default:
      // navigate, url, assist…: no aplican a la app; se usa la acción principal.
      return undefined;
  }
}

// ---------------------------------------------------------------------------
// Grilla de la vista "sections" (mismas reglas que Home Assistant)
// ---------------------------------------------------------------------------

/** Cada sección tiene una grilla de 12 columnas por columna de la vista; las filas miden 56px con 8px de separación. */
export const GRID_COLUMNS = 12;
export const ROW_HEIGHT = 56;
export const ROW_GAP = 8;

export interface GridSize {
  /** Columnas de la grilla de la sección (de 12 por columna de vista), o 'full'. */
  columns: number | 'full';
  /** Filas de 56px, o 'auto' (alto según el contenido). */
  rows: number | 'auto';
  /** Columna donde empieza (1 = la primera), o undefined para que se acomode sola. Propio de esta app: HA lo ignora. */
  start?: number;
}

const featuresInline = (card: LCard) => card.features_position === 'inline';

/**
 * Título dentro de una tarjeta de dispositivo (tile). HA no tiene esta opción: se guarda en grid_options,
 * que HA acepta con cualquier contenido, para no romper su editor visual. Allá simplemente no se ve.
 */
export const tileTitle = (card: LCard): string => String((card.grid_options as Raw | undefined)?.title ?? '').trim();
export function withTileTitle(card: LCard, title: string): LCard {
  const go: Raw = { ...((card.grid_options as Raw | undefined) ?? {}) };
  const had = !!tileTitle(card);
  if (title) go.title = title;
  else delete go.title;
  // Si el alto estaba fijado, se suma/resta la fila del título.
  if (typeof go.rows === 'number' && had !== !!title) go.rows = Math.max(1, go.rows + (title ? 1 : -1));
  return { ...card, grid_options: Object.keys(go).length ? go : undefined };
}

/** Tamaño por defecto de cada tipo de tarjeta, igual que getGridOptions() en el frontend de HA. */
function defaultGridSize(card: LCard): GridSize {
  switch (card.type) {
    case 'tile': {
      const features = Array.isArray(card.features) ? card.features.length : 0;
      const base = card.vertical ? 2 : 1;
      return { columns: 6, rows: base + (featuresInline(card) ? 0 : features) + (tileTitle(card) ? 1 : 0) };
    }
    case 'button':
      return { columns: 6, rows: 2 };
    case 'entity':
    case 'sensor':
      return { columns: 6, rows: 2 };
    case 'gauge':
      return { columns: 6, rows: 4 };
    case 'light':
      return { columns: 6, rows: 4 };
    default:
      return { columns: 'full', rows: 'auto' };
  }
}

/** Tamaño efectivo de una tarjeta: grid_options, o layout_options (formato viejo de 4 columnas), o el default. */
export function cardGridSize(card: LCard): GridSize {
  const size = defaultGridSize(card);
  const go = card.grid_options as Raw | undefined;
  const lo = card.layout_options as Raw | undefined;
  if (go) {
    if (go.columns === 'full' || typeof go.columns === 'number') size.columns = go.columns;
    if (go.rows === 'auto' || typeof go.rows === 'number') size.rows = go.rows;
    if (typeof go.column_start === 'number' && go.column_start >= 1) size.start = go.column_start;
  } else if (lo) {
    if (lo.grid_columns === 'full') size.columns = 'full';
    else if (typeof lo.grid_columns === 'number') size.columns = lo.grid_columns * 3;
    if (lo.grid_rows === 'auto' || typeof lo.grid_rows === 'number') size.rows = lo.grid_rows;
  }
  return size;
}

/** Cambia el tamaño/posición de una tarjeta en grid_options (y saca el formato viejo layout_options). */
export function withGridSize(card: LCard, patch: Partial<GridSize>): LCard {
  const cur = cardGridSize(card);
  const next = { ...cur, ...patch };
  const go: Raw = { ...((card.grid_options as Raw | undefined) ?? {}), columns: next.columns, rows: next.rows };
  if (next.start) go.column_start = next.start;
  else delete go.column_start;
  const { layout_options: _drop, ...rest } = card;
  void _drop;
  return { ...rest, grid_options: go } as LCard;
}

/** Alto en px de una tarjeta de N filas. */
export const rowsHeight = (rows: number) => rows * ROW_HEIGHT + (rows - 1) * ROW_GAP;

/** Columnas que usa una vista "sections": siempre max_columns (HA, en cambio, la achica si hay pocas secciones). */
export function sectionsColumnLimit(view: LView, sections: LSection[], editing = false): number {
  // Siempre todas las columnas (a diferencia de HA, que achica y centra la vista si hay pocas secciones):
  // así el panel queda alineado a la izquierda como el resto de las pantallas.
  void sections;
  void editing;
  return Math.max(1, Number(view.max_columns ?? 4));
}

/** Ancho máximo de la vista: N columnas de 500px con 32px de separación (igual que HA). */
export const sectionsMaxWidth = (columns: number) => columns * 500 + (columns - 1) * 32;

/** Agrega una tarjeta al final de una vista (en su última sección, o en una nueva si no tiene). */
export function addCardToView(view: LView, card: LCard): LView {
  if (view.sections) {
    const sections = view.sections.length ? [...view.sections] : [newSection()];
    const last = sections[sections.length - 1];
    sections[sections.length - 1] = { ...last, cards: [...(last.cards ?? []), card] };
    return { ...view, sections };
  }
  return { ...view, cards: [...(view.cards ?? []), card] };
}
