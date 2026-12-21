import { domainOf } from '../../ha/domains';
import { cardGridSize, tileTitle, type LCard } from '../../ha/lovelace';
import type { HassEntity } from '../../ha/types';
import { COLOR_MODES } from '../../lib/color';
import { useHa } from '../../store';
import { Icon } from '../Icon';
import { cx, FieldLabel, Segmented } from '../ui';

/* eslint-disable @typescript-eslint/no-explicit-any */

interface FeatureDef {
  type: string;
  label: string;
  icon: string;
  extra?: Record<string, unknown>;
}

/** Controles ("features" de HA) que tienen sentido para la entidad. */
function featuresFor(e: HassEntity | undefined, entityId: string): FeatureDef[] {
  const d = domainOf(entityId);
  const a = e?.attributes ?? {};
  const modes: string[] = a.supported_color_modes ?? [];
  switch (d) {
    case 'light': {
      const out: FeatureDef[] = [{ type: 'toggle', label: 'Interruptor', icon: 'mdi:toggle-switch-outline' }];
      if (modes.some((m) => m !== 'onoff')) out.push({ type: 'light-brightness', label: 'Brillo', icon: 'mdi:brightness-6' });
      if (modes.includes('color_temp')) out.push({ type: 'light-color-temp', label: 'Temperatura de color', icon: 'mdi:thermometer' });
      if (modes.includes('color_temp') || modes.some((m) => COLOR_MODES.includes(m))) out.push({ type: 'light-color-favorites', label: 'Colores favoritos', icon: 'mdi:palette' });
      return out;
    }
    case 'switch':
    case 'input_boolean':
    case 'automation':
    case 'siren':
      return [{ type: 'toggle', label: 'Interruptor', icon: 'mdi:toggle-switch-outline' }];
    case 'fan':
      return [
        { type: 'toggle', label: 'Interruptor', icon: 'mdi:toggle-switch-outline' },
        { type: 'fan-speed', label: 'Velocidad', icon: 'mdi:fan' },
      ];
    case 'cover':
      return [
        { type: 'cover-open-close', label: 'Abrir / cerrar', icon: 'mdi:arrow-up-down' },
        { type: 'cover-position', label: 'Posición', icon: 'mdi:ray-vertex' },
      ];
    case 'vacuum':
      return [{ type: 'vacuum-commands', label: 'Comandos', icon: 'mdi:robot-vacuum', extra: { commands: ['start_pause', 'stop', 'return_home'] } }];
    case 'climate':
      return [
        { type: 'target-temperature', label: 'Temperatura', icon: 'mdi:thermometer' },
        { type: 'climate-hvac-modes', label: 'Modos', icon: 'mdi:thermostat', extra: { hvac_modes: a.hvac_modes ?? [] } },
        ...(a.fan_modes?.length ? [{ type: 'climate-fan-modes', label: 'Ventilador', icon: 'mdi:fan' }] : []),
        ...(a.swing_modes?.length ? [{ type: 'climate-swing-modes', label: 'Oscilación', icon: 'mdi:arrow-oscillating' }] : []),
      ];
    case 'media_player':
      return [{ type: 'media-player-volume-slider', label: 'Volumen', icon: 'mdi:volume-high' }];
    case 'scene':
    case 'script':
    case 'button':
    case 'input_button':
      return [{ type: 'button', label: 'Botón', icon: 'mdi:gesture-tap-button' }];
    default:
      return [];
  }
}

/** Controles dentro de la tarjeta y tamaño, como en el editor de tile de Home Assistant. */
export function TileOptionsEditor({ card, onChange }: { card: LCard; onChange: (patch: Record<string, unknown>) => void }) {
  const entity = useHa((s) => (card.entity ? s.entities[card.entity] : undefined));
  const available = card.entity ? featuresFor(entity, card.entity) : [];
  const current: any[] = Array.isArray(card.features) ? card.features : [];
  const size = cardGridSize(card);
  const columns = size.columns === 'full' ? 12 : size.columns;

  const withRows = (features: any[], extra: Record<string, unknown> = {}) => {
    const go = { ...(card.grid_options ?? {}), ...extra } as Record<string, unknown>;
    // Si el alto estaba fijado, se ajusta para que entren los controles.
    if (typeof go.rows === 'number') go.rows = (card.vertical ? 2 : 1) + features.length + (tileTitle(card) ? 1 : 0);
    return { features: features.length ? features : undefined, grid_options: Object.keys(go).length ? go : undefined };
  };

  const toggle = (f: FeatureDef) => {
    const has = current.some((x) => x?.type === f.type);
    const next = has ? current.filter((x) => x?.type !== f.type) : [...current, { type: f.type, ...(f.extra ?? {}) }];
    // Mismo orden que la lista de disponibles; los que no conocemos quedan al final.
    const order = (t: string) => {
      const i = available.findIndex((a) => a.type === t);
      return i < 0 ? 99 : i;
    };
    next.sort((x, y) => order(x?.type) - order(y?.type));
    onChange(withRows(next));
  };

  return (
    <div className="space-y-5">
      {available.length > 0 && (
        <div>
          <FieldLabel help="Se muestran dentro de la tarjeta, como en Home Assistant.">Controles en la tarjeta</FieldLabel>
          <div className="flex flex-wrap gap-2">
            {available.map((f) => {
              const on = current.some((x) => x?.type === f.type);
              return (
                <button
                  key={f.type}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(f)}
                  className={cx('flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition', on ? 'border-accent bg-accent/12 text-fg' : 'border-line text-muted hover:text-fg')}
                >
                  <Icon name={on ? 'mdi:check' : f.icon} size={16} />
                  {f.label}
                </button>
              );
            })}
          </div>
        </div>
      )}
      <div>
        <FieldLabel help="Ancho dentro de la sección (de 12 columnas).">Tamaño</FieldLabel>
        <Segmented
          value={String(columns <= 3 ? 3 : columns <= 6 ? 6 : 12)}
          onChange={(v) => onChange({ grid_options: { ...(card.grid_options ?? {}), columns: Number(v) === 12 ? 'full' : Number(v) } })}
          options={[
            { value: '3', label: 'Solo ícono', icon: 'mdi:square-small' },
            { value: '6', label: 'Mitad', icon: 'mdi:view-grid-outline' },
            { value: '12', label: 'Ancho completo', icon: 'mdi:view-agenda-outline' },
          ]}
        />
      </div>
    </div>
  );
}
