import { useState } from 'react';
import { domainOf, entityIcon, entityName } from '../ha/domains';
import { errorMessage } from '../ha/realClient';
import { sceneBlockedReason, snapshot, type SceneState } from '../ha/scene';
import type { HassEntity } from '../ha/types';
import { COLOR_SWATCHES, hexToRgb, isRgb, rgbToHex, sameRgb, supportsColor, type Rgb } from '../lib/color';
import { useHa } from '../store';
import { EntityPicker } from './EntityPicker';
import { Icon } from './Icon';
import { Button, cx, FieldLabel, Segmented, Slider } from './ui';

type SceneEntities = Record<string, SceneState>;

const sceneBlocked = (e: HassEntity) => sceneBlockedReason(e.entity_id);

/** Editor de una escena: qué dispositivos incluye y cómo quedan. */
export function SceneEditor({ value, onChange }: { value: SceneEntities; onChange: (v: SceneEntities) => void }) {
  const entities = useHa((s) => s.entities);
  const registry = useHa((s) => s.registry);
  const client = useHa((s) => s.client);
  const toast = useHa((s) => s.toast);
  const [picking, setPicking] = useState(Object.keys(value).length === 0);
  const [testing, setTesting] = useState(false);
  const ids = Object.keys(value);

  const toggle = (id: string) => {
    if (value[id]) {
      const { [id]: _removed, ...rest } = value;
      onChange(rest);
    } else if (entities[id]) {
      onChange({ ...value, [id]: snapshot(entities[id]) });
    }
  };
  const update = (id: string, st: SceneState) => onChange({ ...value, [id]: st });

  const test = async () => {
    if (!client) return;
    setTesting(true);
    try {
      await client.callService('scene', 'apply', { entities: value });
      toast('Escena aplicada', 'success');
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="space-y-4">
      <FieldLabel help="Cada dispositivo arranca con su estado actual; ajustalo como quieras que quede.">Dispositivos y cómo quedan</FieldLabel>

      {ids.length > 0 && (
        <ul className="space-y-2">
          {ids.map((id) => (
            <SceneRow
              key={id}
              id={id}
              entity={entities[id]}
              name={entityName(entities[id], registry[id], id)}
              icon={entities[id] ? entityIcon(entities[id], registry[id]) : 'mdi:help-circle-outline'}
              value={value[id]}
              onChange={(st) => update(id, st)}
              onRemove={() => toggle(id)}
            />
          ))}
        </ul>
      )}

      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant={picking ? 'primary' : 'secondary'} icon="mdi:plus" onClick={() => setPicking(!picking)}>
          {picking ? 'Listo' : 'Agregar dispositivos'}
        </Button>
        {ids.length > 0 && (
          <Button type="button" size="sm" variant="ghost" icon="mdi:play" loading={testing} onClick={() => void test()}>
            Probar ahora
          </Button>
        )}
      </div>
      {picking && <EntityPicker selected={ids} onToggle={toggle} maxHeight="max-h-64" blockedReason={sceneBlocked} />}
    </div>
  );
}

function SceneRow({
  id,
  entity,
  name,
  icon,
  value,
  onChange,
  onRemove,
}: {
  id: string;
  entity: HassEntity | undefined;
  name: string;
  icon: string;
  value: SceneState;
  onChange: (st: SceneState) => void;
  onRemove: () => void;
}) {
  const d = domainOf(id);
  const isCover = d === 'cover';
  const on = isCover ? value.state === 'open' : value.state === 'on';
  const color = isRgb(value.rgb_color) ? rgbToHex(value.rgb_color) : null;

  return (
    <li className="rounded-2xl border border-line bg-surface-2 p-3">
      <div className="flex items-center gap-3">
        <span
          className={cx('grid h-9 w-9 shrink-0 place-items-center rounded-xl', on ? 'text-[#10131a]' : 'bg-surface-3 text-muted')}
          style={on ? { background: color ?? 'var(--accent)' } : undefined}
        >
          <Icon name={icon} size={20} />
        </span>
        <span className="min-w-0 flex-1 truncate text-sm font-medium">{name}</span>
        <Segmented
          value={value.state}
          options={isCover ? [{ value: 'open', label: 'Abierta' }, { value: 'closed', label: 'Cerrada' }] : [{ value: 'on', label: 'Encendido' }, { value: 'off', label: 'Apagado' }]}
          onChange={(state) => {
            if (isCover) onChange({ state, ...(value.current_position != null ? { current_position: state === 'open' ? 100 : 0 } : {}) });
            else onChange(state === 'on' && entity ? { ...snapshotOn(entity), state: 'on' } : { state });
          }}
          className="!p-0.5 [&>button]:!px-2.5 [&>button]:!py-1 [&>button]:!text-xs"
        />
        <button type="button" onClick={onRemove} className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-faint hover:bg-surface-3 hover:text-danger" aria-label={`Quitar ${name}`}>
          <Icon name="mdi:close" size={18} />
        </button>
      </div>
      {!entity && <p className="mt-2 text-xs text-amber-400">Esta entidad no existe en este momento.</p>}
      {entity && d === 'light' && on && <LightScene entity={entity} value={value} onChange={onChange} />}
      {entity && d === 'fan' && on && entity.attributes.percentage != null && (
        <div className="mt-3">
          <Slider label="Velocidad" value={Number(value.percentage ?? 100)} min={1} max={100} format={(v) => `${v}%`} onCommit={(v) => onChange({ ...value, percentage: v })} />
        </div>
      )}
      {entity && isCover && value.current_position != null && (
        <div className="mt-3">
          <Slider
            label="Posición"
            value={Number(value.current_position)}
            min={0}
            max={100}
            format={(v) => `${v}%`}
            onCommit={(v) => onChange({ state: v > 0 ? 'open' : 'closed', current_position: v })}
          />
        </div>
      )}
    </li>
  );
}

/** Al pasar a "Encendido", parte del estado actual si la luz ya está prendida. */
function snapshotOn(e: HassEntity): SceneState {
  const s = snapshot(e);
  return s.state === 'on' ? s : { state: 'on' };
}

function LightScene({ entity, value, onChange }: { entity: HassEntity; value: SceneState; onChange: (st: SceneState) => void }) {
  const a = entity.attributes;
  const modes: string[] = a.supported_color_modes ?? [];
  const dimmable = modes.some((m) => m !== 'onoff');
  const hasColor = supportsColor(a);
  const hasCt = modes.includes('color_temp');
  const minK = a.min_color_temp_kelvin ?? 2000;
  const maxK = a.max_color_temp_kelvin ?? 6500;
  const mode = isRgb(value.rgb_color) ? 'color' : value.color_temp_kelvin != null ? 'temp' : 'keep';
  const rgb: Rgb = isRgb(value.rgb_color) ? value.rgb_color : [255, 0, 0];

  const base = (): SceneState => {
    const { rgb_color: _r, color_temp_kelvin: _k, color_mode: _m, ...rest } = value;
    return rest as SceneState;
  };
  const setRgb = (c: Rgb) => onChange({ ...base(), color_mode: 'rgb', rgb_color: c });
  const setKelvin = (k: number) => onChange({ ...base(), color_mode: 'color_temp', color_temp_kelvin: k });

  const modeOptions = [
    { value: 'keep', label: 'Sin cambiar' },
    ...(hasColor ? [{ value: 'color', label: 'Color' }] : []),
    ...(hasCt ? [{ value: 'temp', label: 'Blanco' }] : []),
  ];

  return (
    <div className="mt-3 space-y-4 border-t border-line pt-3">
      {dimmable && (
        <Slider
          label="Brillo"
          value={Math.max(1, Math.round(Number(value.brightness ?? 255) / 2.55))}
          min={1}
          max={100}
          format={(v) => `${v}%`}
          fill={mode === 'color' ? rgbToHex(rgb) : undefined}
          onCommit={(v) => onChange({ ...value, brightness: Math.round(v * 2.55) })}
        />
      )}
      {modeOptions.length > 1 && (
        <Segmented
          value={mode}
          options={modeOptions}
          onChange={(m) => (m === 'keep' ? onChange(base()) : m === 'color' ? setRgb(rgb) : setKelvin(a.color_temp_kelvin ?? Math.round((minK + maxK) / 2)))}
        />
      )}
      {mode === 'color' && (
        <div className="flex flex-wrap items-center gap-2.5">
          {COLOR_SWATCHES.map((s) => (
            <button
              key={s.name}
              type="button"
              aria-label={s.name}
              title={s.name}
              onClick={() => setRgb(s.rgb)}
              className={cx('h-8 w-8 rounded-full ring-offset-2 ring-offset-surface-2 transition active:scale-90', sameRgb(s.rgb, rgb) && 'ring-2 ring-fg')}
              style={{ background: rgbToHex(s.rgb) }}
            />
          ))}
          <label className="relative grid h-8 w-8 cursor-pointer place-items-center rounded-full border border-dashed border-line text-muted hover:text-fg" title="Otro color">
            <Icon name="mdi:eyedropper-variant" size={16} />
            <input type="color" className="absolute inset-0 cursor-pointer opacity-0" value={rgbToHex(rgb)} onChange={(e) => setRgb(hexToRgb(e.target.value))} aria-label="Elegir otro color" />
          </label>
        </div>
      )}
      {mode === 'temp' && (
        <Slider
          label="Temperatura de color"
          value={Number(value.color_temp_kelvin)}
          min={minK}
          max={maxK}
          step={50}
          format={(v) => (v < 3300 ? `Cálida · ${v} K` : v > 5000 ? `Fría · ${v} K` : `Neutra · ${v} K`)}
          track="linear-gradient(to right, #ffa757, #ffe4c2, #f4f7ff, #bcd6ff)"
          onCommit={setKelvin}
        />
      )}
    </div>
  );
}
