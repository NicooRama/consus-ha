import { domainOf, entityName } from '../../ha/domains';
import { colorTap, sceneTap, tapKind, type LCard, type TapKind } from '../../ha/lovelace';
import { COLOR_SWATCHES, hexToRgb, hsToRgb, isRgb, rgbToHex, sameRgb, supportsColor, type Rgb } from '../../lib/color';
import { useHa } from '../../store';
import { EntityPicker } from '../EntityPicker';
import { Icon } from '../Icon';
import { cx, FieldLabel, Segmented, Slider, Switch } from '../ui';

/* eslint-disable @typescript-eslint/no-explicit-any */

/** El tap_action elegido está completo (p. ej. la escena ya fue elegida). */
export function tapValid(card: LCard): boolean {
  return tapKind(card) !== 'scene' || !!card.tap_action?.target?.entity_id;
}

/** Ajusta el tap_action cuando cambia la entidad de la tarjeta (el color apunta a la propia luz). */
export function retargetTap(card: LCard, entityId: string): Record<string, unknown> | undefined {
  if (tapKind(card) !== 'color') return card.tap_action;
  if (domainOf(entityId) !== 'light') return undefined;
  return { ...card.tap_action, target: { entity_id: entityId } };
}

/** Editor de "Qué pasa al tocar la tarjeta" para tarjetas de entidad. */
export function TapActionEditor({ card, onChange }: { card: LCard; onChange: (tap: Record<string, unknown> | undefined) => void }) {
  const entity = useHa((s) => (card.entity ? s.entities[card.entity] : undefined));
  const entities = useHa((s) => s.entities);
  const kind = tapKind(card);
  const isLight = domainOf(card.entity ?? '') === 'light';
  const tap = card.tap_action as any;

  const currentRgb = (): Rgb => {
    const a = entity?.attributes;
    if (isRgb(a?.rgb_color)) return a.rgb_color;
    if (Array.isArray(a?.hs_color)) return hsToRgb(a.hs_color[0], a.hs_color[1]);
    return [255, 0, 0];
  };

  const pick = (k: TapKind) => {
    if (k === kind) return;
    if (k === 'default') onChange(undefined);
    else if (k === 'toggle') onChange({ action: 'toggle' });
    else if (k === 'color') onChange(colorTap(card.entity, currentRgb()));
    else if (k === 'scene') onChange(sceneTap(''));
  };

  const options: Array<{ value: TapKind; label: string; icon?: string }> = [
    { value: 'default', label: 'Abrir el detalle', icon: 'mdi:tune-variant' },
    { value: 'toggle', label: 'Encender/apagar', icon: 'mdi:power' },
    ...(isLight ? [{ value: 'color' as const, label: 'Poner un color', icon: 'mdi:palette' }] : []),
    { value: 'scene', label: 'Activar una escena', icon: 'mdi:palette-swatch-variant' },
    ...(kind === 'custom' ? [{ value: 'custom' as const, label: 'Personalizada', icon: 'mdi:code-braces' }] : []),
  ];

  const rgb: Rgb = isRgb(tap?.data?.rgb_color) ? tap.data.rgb_color : [255, 0, 0];
  const brightness: number | undefined = tap?.data?.brightness_pct;
  const setColor = (next: Rgb, pct: number | null | undefined = brightness) => onChange(colorTap(card.entity, next, pct));
  const sceneId: string = tap?.target?.entity_id ?? '';
  const scene = sceneId ? entities[sceneId] : undefined;

  return (
    <div>
      <FieldLabel help="Lo que hace la tarjeta al tocarla. Mantener presionado siempre abre el detalle.">Al tocar</FieldLabel>
      <Segmented value={kind} options={options} onChange={pick} className="flex-wrap" />

      <div className="mt-3">
        {kind === 'default' && (
          <p className="text-sm text-muted">Como en Home Assistant: abre los controles completos. Tocar el ícono de la tarjeta enciende o apaga.</p>
        )}

        {kind === 'toggle' && <p className="text-sm text-muted">Toda la tarjeta enciende o apaga {entity ? entityName(entity) : 'el dispositivo'}.</p>}

        {kind === 'color' && (
          <div className="space-y-4 rounded-2xl bg-surface-2 p-4">
            {entity && !supportsColor(entity.attributes) && (
              <p className="flex items-start gap-2 text-sm text-amber-400">
                <Icon name="mdi:alert-outline" size={18} className="mt-px shrink-0" />
                {entityName(entity)} no informa soporte de color; puede que solo se encienda.
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2.5">
              {COLOR_SWATCHES.map((s) => (
                <button
                  key={s.name}
                  type="button"
                  aria-label={s.name}
                  title={s.name}
                  onClick={() => setColor(s.rgb)}
                  className={cx('h-9 w-9 rounded-full ring-offset-2 ring-offset-surface-2 transition active:scale-90', sameRgb(s.rgb, rgb) && 'ring-2 ring-fg')}
                  style={{ background: rgbToHex(s.rgb) }}
                />
              ))}
              <label className="relative grid h-9 w-9 cursor-pointer place-items-center rounded-full border border-dashed border-line text-muted hover:text-fg" title="Otro color">
                <Icon name="mdi:eyedropper-variant" size={18} />
                <input type="color" className="absolute inset-0 cursor-pointer opacity-0" value={rgbToHex(rgb)} onChange={(e) => setColor(hexToRgb(e.target.value))} aria-label="Elegir otro color" />
              </label>
            </div>
            <label className="flex cursor-pointer items-center justify-between gap-4">
              <span>
                <span className="block text-sm font-medium">Fijar el brillo</span>
                <span className="block text-xs text-muted">Si no, se mantiene el brillo que tenga.</span>
              </span>
              <Switch checked={brightness != null} onChange={(c) => setColor(rgb, c ? 100 : null)} label="Fijar el brillo" />
            </label>
            {brightness != null && (
              <Slider label="Brillo" value={brightness} min={1} max={100} format={(v) => `${v}%`} fill={rgbToHex(rgb)} onCommit={(v) => setColor(rgb, v)} />
            )}
          </div>
        )}

        {kind === 'scene' && (
          <div className="space-y-2">
            <EntityPicker domains={['scene']} multiple={false} selected={sceneId ? [sceneId] : []} onToggle={(id) => onChange(sceneTap(id))} maxHeight="max-h-48" />
            <p className="text-xs text-muted">
              {scene ? <>Al tocar se activa <b className="text-fg">{entityName(scene)}</b>.</> : 'Elegí la escena.'} Las escenas nuevas se crean desde <b>Crear → Escena</b>.
            </p>
          </div>
        )}

        {kind === 'custom' && (
          <div className="space-y-2">
            <p className="text-sm text-muted">Configurada desde Home Assistant. Se conserva tal cual mientras no elijas otra opción.</p>
            <pre className="max-h-40 overflow-auto rounded-2xl bg-surface-2 p-3 font-mono text-xs">{JSON.stringify(tap, null, 2)}</pre>
          </div>
        )}
      </div>
    </div>
  );
}
