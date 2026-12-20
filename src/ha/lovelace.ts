/**
 * Dashboards (Lovelace) de Home Assistant.
 * Trabajamos directamente sobre el formato de HA, así lo que se crea acá también se ve en Home Assistant
 * y viceversa. Las tarjetas que no sabemos editar se conservan intactas.
 */
import { slugify } from '../lib/format';
import { domainOf, entityName, HOME_DOMAINS } from './domains';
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
