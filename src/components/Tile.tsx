import { memo, useState, type CSSProperties } from 'react';
import { domainOf, entityIcon, entityName, isActive, isUnavailable, primaryAction, tileColor, type TapOverride } from '../ha/domains';
import type { EntityRegistryEntry, HassEntity } from '../ha/types';
import { isRgb, rgbToHex } from '../lib/color';
import { formatState } from '../lib/format';
import { runService, useHa } from '../store';
import { Icon } from './Icon';
import { cx, Spinner, useLongPress } from './ui';

/** Dominios sin estado propio: "unknown" es normal (nunca se usaron), no se muestran apagados. */
const STATELESS = new Set(['scene', 'button', 'input_button']);

interface TileProps {
  entity: HassEntity;
  reg?: EntityRegistryEntry;
  /** Para la vista previa del asistente de creación: no interactiva. */
  preview?: boolean;
  /** Overrides de tarjetas de dashboards. */
  name?: string;
  icon?: string;
  /** Acción al tocar configurada en la tarjeta (tap_action). Sin definir = acción principal. */
  tap?: TapOverride;
}

/**
 * Tarjeta de entidad.
 * - Tocar: acción principal (encender, abrir, activar…) o abrir el detalle si no tiene.
 * - Mantener presionado / clic derecho / botón ⋯: abrir el detalle.
 */
export const Tile = memo(function Tile({ entity, reg, preview, name: nameOverride, icon: iconOverride, tap }: TileProps) {
  const openEntity = useHa((s) => s.openEntity);
  const [busy, setBusy] = useState(false);
  const id = entity.entity_id;
  const domain = domainOf(id);
  const active = isActive(entity);
  const action = tap === undefined ? primaryAction(entity) : typeof tap === 'object' ? tap : null;
  const tapColor = typeof tap === 'object' && isRgb(tap.data?.rgb_color) ? rgbToHex(tap.data.rgb_color) : null;
  const open = () => !preview && openEntity(id);
  const longPress = useLongPress(open);

  const onClick = async () => {
    if (preview || longPress.consumed()) return;
    if (!action) return tap === 'none' ? undefined : open();
    setBusy(true);
    await runService(action.domain, action.service, action.target === undefined ? id : action.target, action.data);
    setBusy(false);
  };

  const level =
    domain === 'light' && active && entity.attributes.brightness != null
      ? entity.attributes.brightness / 255
      : domain === 'cover' && entity.attributes.current_position != null && entity.state !== 'closed'
        ? entity.attributes.current_position / 100
        : domain === 'fan' && active && entity.attributes.percentage != null
          ? entity.attributes.percentage / 100
          : domain === 'media_player' && active && entity.attributes.volume_level != null
            ? entity.attributes.volume_level
            : null;

  const isMeasurement = domain === 'sensor';
  const name = nameOverride || entityName(entity, reg);
  const state = formatState(entity);

  return (
    <div
      className="tile group relative h-[116px] rounded-[22px]"
      data-active={active}
      data-unavailable={isUnavailable(entity) && !preview && !(entity.state === 'unknown' && STATELESS.has(domain))}
      style={{ '--tile': tileColor(entity) } as CSSProperties}
    >
      <button
        type="button"
        className="tile-main absolute inset-0 flex flex-col justify-between rounded-[22px] p-3.5 text-left select-none"
        onClick={() => void onClick()}
        onContextMenu={(e) => {
          e.preventDefault();
          open();
        }}
        {...longPress.handlers}
        aria-label={`${name}: ${state}${action ? `. Tocar para ${action.label.toLowerCase()}` : ''}`}
        tabIndex={preview ? -1 : 0}
      >
        <span className="tile-icon relative grid h-10 w-10 place-items-center rounded-2xl">
          {busy ? <Spinner size={20} /> : <Icon name={iconOverride || entityIcon(entity, reg)} size={22} />}
          {tapColor && (
            <span
              className="absolute -bottom-1 -right-1 h-3.5 w-3.5 rounded-full border-2 border-surface"
              style={{ background: tapColor }}
              title={action?.label}
            />
          )}
        </span>
        <span className="block min-w-0">
          <span className={cx('block truncate', isMeasurement ? 'text-xs text-muted' : 'text-[15px] font-medium leading-tight')}>{name}</span>
          <span className={cx('block truncate tabular-nums', isMeasurement ? 'text-xl font-semibold leading-tight' : 'mt-0.5 text-[13px] text-muted')}>
            {state}
          </span>
        </span>
      </button>
      {!preview && (
        <button
          type="button"
          onClick={open}
          aria-label={`Detalles de ${name}`}
          className="absolute right-2 top-2 grid h-9 w-9 place-items-center rounded-full text-faint opacity-70 transition hover:bg-surface-3 hover:text-fg hover:opacity-100 focus-visible:opacity-100 md:opacity-0 md:group-hover:opacity-100"
        >
          <Icon name="mdi:dots-horizontal" size={20} />
        </button>
      )}
      {level != null && (
        <div className="pointer-events-none absolute inset-x-3.5 bottom-2 h-[3px] overflow-hidden rounded-full bg-[color-mix(in_srgb,var(--tile)_18%,transparent)]">
          <div className="h-full rounded-full bg-[var(--tile)] transition-all duration-500" style={{ width: `${Math.max(3, level * 100)}%` }} />
        </div>
      )}
    </div>
  );
});
