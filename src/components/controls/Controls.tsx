import { useEffect, useRef, useState } from 'react';
import { domainOf, isActive, isUnavailable, tileColor } from '../../ha/domains';
import type { HassEntity } from '../../ha/types';
import { FAN_MODE_LABELS, formatDuration, formatNumber, formatState, HVAC_ACTION_LABELS, HVAC_LABELS, modeLabel, numericState, SWING_MODE_LABELS, timeAgo } from '../../lib/format';
import { navigate } from '../../lib/router';
import { runService, useHa } from '../../store';
import { Icon } from '../Icon';
import { IrRelearn } from '../IrRelearn';
import { History } from '../Sparkline';
import { Button, cx, Slider } from '../ui';

type Call = (service: string, data?: Record<string, unknown>, domain?: string) => Promise<boolean>;

/** Controles completos de una entidad según su dominio. */
export function Controls({ entity }: { entity: HassEntity }) {
  const id = entity.entity_id;
  const domain = domainOf(id);
  const call: Call = (service, data, d = domain) => runService(d, service, id, data);

  if (isUnavailable(entity) && !['sensor', 'binary_sensor'].includes(domain)) {
    return (
      <div className="flex items-center gap-3 rounded-2xl bg-surface-2 p-4 text-sm text-muted">
        <Icon name="mdi:lan-disconnect" size={22} />
        El dispositivo no está disponible ahora mismo. Revisá que esté encendido y conectado.
      </div>
    );
  }

  switch (domain) {
    case 'light':
      return <LightControls e={entity} call={call} />;
    case 'switch':
    case 'input_boolean':
      return <PowerToggle e={entity} call={call} />;
    case 'automation':
      return (
        <div className="space-y-3">
          <PowerToggle e={entity} call={call} />
          <p className="text-center text-sm text-muted">
            {entity.attributes.last_triggered ? `Se ejecutó ${timeAgo(entity.attributes.last_triggered)}` : 'Nunca se ejecutó'}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <Button icon="mdi:play" onClick={() => void call('trigger')}>Ejecutar ahora</Button>
            <Button
              icon="mdi:pencil-outline"
              disabled={!entity.attributes.id}
              title={entity.attributes.id ? undefined : 'Definida en YAML sin id'}
              onClick={() => {
                useHa.getState().closeEntity();
                navigate(`/automations/edit/${id}`);
              }}
            >
              Editar
            </Button>
          </div>
        </div>
      );
    case 'fan':
      return (
        <div className="space-y-5">
          <PowerToggle e={entity} call={call} />
          {entity.attributes.percentage != null && (
            <Slider label="Velocidad" value={entity.attributes.percentage ?? 0} step={entity.attributes.percentage_step ?? 1} format={(v) => `${Math.round(v)}%`} fill={tileColor(entity)} onCommit={(v) => call('set_percentage', { percentage: v })} />
          )}
        </div>
      );
    case 'climate':
      return <ClimateControls e={entity} call={call} />;
    case 'cover':
      return <CoverControls e={entity} call={call} />;
    case 'media_player':
      return <MediaControls e={entity} call={call} />;
    case 'lock':
      return <LockControls e={entity} call={call} />;
    case 'scene':
    case 'script':
      return (
        <ActionButton icon="mdi:play" label={domain === 'scene' ? 'Activar escena' : 'Ejecutar script'} onClick={() => call('turn_on')} hint={domain === 'scene' ? `Última vez: ${timeAgo(entity.state)}` : undefined} />
      );
    case 'input_button':
    case 'button':
      return <ActionButton icon="mdi:gesture-tap" label="Presionar" onClick={() => call('press')} hint={formatState(entity)} />;
    case 'vacuum':
      return (
        <div className="grid grid-cols-2 gap-2">
          <Button size="lg" variant="primary" icon="mdi:play" onClick={() => void call('start')}>Limpiar</Button>
          <Button size="lg" icon="mdi:home-import-outline" onClick={() => void call('return_to_base')}>A la base</Button>
        </div>
      );
    case 'sensor':
      return <SensorView e={entity} />;
    case 'binary_sensor':
      return <BigState e={entity} sub={`Desde ${timeAgo(entity.last_changed)}`} />;
    case 'input_number':
    case 'number':
      return <NumberControls e={entity} call={call} />;
    case 'input_select':
    case 'select':
      return (
        <div className="grid gap-2">
          {(entity.attributes.options as string[] | undefined)?.map((o) => (
            <button
              key={o}
              onClick={() => void call('select_option', { option: o })}
              className={cx('flex items-center justify-between rounded-2xl border px-4 py-3 text-left transition', entity.state === o ? 'border-accent bg-accent/12' : 'border-line bg-surface-2 hover:bg-surface-3')}
            >
              {o}
              {entity.state === o && <Icon name="mdi:check" size={20} className="text-accent" />}
            </button>
          ))}
        </div>
      );
    case 'input_text':
      return <TextControls e={entity} call={call} />;
    case 'input_datetime':
      return <DateTimeControls e={entity} call={call} />;
    case 'counter':
      return <CounterControls e={entity} call={call} />;
    case 'timer':
      return <TimerControls e={entity} call={call} />;
    default:
      return <BigState e={entity} sub={`Actualizado ${timeAgo(entity.last_updated)}`} />;
  }
}

// ---------- piezas comunes ----------
function BigState({ e, sub }: { e: HassEntity; sub?: string }) {
  return (
    <div className="rounded-2xl bg-surface-2 p-6 text-center">
      <div className="text-3xl font-semibold tracking-tight">{formatState(e)}</div>
      {sub && <div className="mt-1 text-sm text-muted">{sub}</div>}
    </div>
  );
}

function PowerToggle({ e, call }: { e: HassEntity; call: Call }) {
  const on = isActive(e);
  return (
    <button
      onClick={() => void call(on ? 'turn_off' : 'turn_on')}
      className={cx(
        'flex w-full items-center gap-4 rounded-3xl border p-4 text-left transition active:scale-[0.99]',
        on ? 'border-transparent bg-[color-mix(in_srgb,var(--tile)_18%,var(--surface-2))]' : 'border-line bg-surface-2',
      )}
      style={{ ['--tile' as string]: tileColor(e) }}
      role="switch"
      aria-checked={on}
    >
      <span className={cx('grid h-12 w-12 place-items-center rounded-2xl transition', on ? 'bg-[var(--tile)] text-[#10131a]' : 'bg-surface-3 text-muted')}>
        <Icon name="mdi:power" size={26} />
      </span>
      <span className="flex-1">
        <span className="block font-semibold">{on ? 'Encendido' : 'Apagado'}</span>
        <span className="block text-sm text-muted">Tocá para {on ? 'apagar' : 'encender'}</span>
      </span>
      <span className={cx('relative h-8 w-14 rounded-full transition', on ? 'bg-[var(--tile)]' : 'bg-surface-3')}>
        <span className={cx('absolute top-1 h-6 w-6 rounded-full bg-white shadow transition-all', on ? 'left-7' : 'left-1')} />
      </span>
    </button>
  );
}

function ActionButton({ icon, label, onClick, hint }: { icon: string; label: string; onClick: () => Promise<boolean>; hint?: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="text-center">
      <Button
        size="lg"
        variant="primary"
        icon={done ? 'mdi:check' : icon}
        className="w-full"
        onClick={async () => {
          if (await onClick()) {
            setDone(true);
            setTimeout(() => setDone(false), 1500);
          }
        }}
      >
        {done ? 'Listo' : label}
      </Button>
      {hint && <p className="mt-2 text-sm text-muted">{hint}</p>}
    </div>
  );
}

// ---------- luces ----------
const COLOR_PRESETS: Array<[number, number]> = [
  [0, 0], [30, 90], [45, 80], [60, 85], [120, 70], [175, 75], [210, 85], [265, 75], [300, 70], [335, 80],
];

function LightControls({ e, call }: { e: HassEntity; call: Call }) {
  const a = e.attributes;
  const on = e.state === 'on';
  const modes: string[] = a.supported_color_modes ?? [];
  const dimmable = modes.some((m) => m !== 'onoff');
  const hasCt = modes.includes('color_temp');
  const hasColor = modes.some((m) => ['hs', 'rgb', 'rgbw', 'rgbww', 'xy'].includes(m));
  const minK = a.min_color_temp_kelvin ?? 2000;
  const maxK = a.max_color_temp_kelvin ?? 6500;

  return (
    <div className="space-y-5">
      <PowerToggle e={e} call={call} />
      {dimmable && (
        <Slider
          label="Brillo"
          value={on ? Math.round((a.brightness ?? 255) / 2.55) : 0}
          min={1}
          max={100}
          format={(v) => (on ? `${v}%` : 'Apagada')}
          fill={tileColor(e)}
          onCommit={(v) => call('turn_on', { brightness_pct: v })}
        />
      )}
      {hasCt && (
        <Slider
          label="Temperatura de color"
          value={a.color_temp_kelvin ?? Math.round((minK + maxK) / 2)}
          min={minK}
          max={maxK}
          step={50}
          format={(v) => (v < 3300 ? `Cálida · ${v} K` : v > 5000 ? `Fría · ${v} K` : `Neutra · ${v} K`)}
          track="linear-gradient(to right, #ffa757, #ffe4c2, #f4f7ff, #bcd6ff)"
          onCommit={(v) => call('turn_on', { color_temp_kelvin: v })}
        />
      )}
      {hasColor && (
        <div>
          <p className="mb-2 text-sm text-muted">Color</p>
          <div className="grid grid-cols-5 gap-2.5 sm:grid-cols-10">
            {COLOR_PRESETS.map(([h, s]) => {
              const current = a.hs_color && Math.abs(a.hs_color[0] - h) < 8 && Math.abs(a.hs_color[1] - s) < 15 && a.color_mode === 'hs';
              return (
                <button
                  key={`${h}-${s}`}
                  aria-label={`Color tono ${h}`}
                  onClick={() => void call('turn_on', { hs_color: [h, s] })}
                  className={cx('aspect-square rounded-full ring-offset-2 ring-offset-surface transition active:scale-90', current && 'ring-2 ring-fg')}
                  style={{ background: s === 0 ? '#f4f1ea' : `hsl(${h} ${s}% 60%)` }}
                />
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

// ---------- clima ----------
const HVAC_ICONS: Record<string, string> = {
  off: 'mdi:power',
  heat: 'mdi:fire',
  cool: 'mdi:snowflake',
  auto: 'mdi:thermostat-auto',
  heat_cool: 'mdi:sun-snowflake-variant',
  dry: 'mdi:water-percent',
  fan_only: 'mdi:fan',
  fan: 'mdi:fan',
};

function ClimateControls({ e, call }: { e: HassEntity; call: Call }) {
  const a = e.attributes;
  const step: number = a.target_temp_step ?? (a.temperature_unit === '°F' ? 1 : 0.5);
  const [target, setTarget] = useState<number | null>(a.temperature ?? null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const pending = useRef(false);

  useEffect(() => {
    if (!pending.current) setTarget(a.temperature ?? null);
  }, [a.temperature]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const nudge = (dir: 1 | -1) => {
    if (target == null) return;
    const next = Math.min(a.max_temp ?? 35, Math.max(a.min_temp ?? 5, Math.round((target + dir * step) / step) * step));
    setTarget(next);
    pending.current = true;
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      await call('set_temperature', { temperature: next });
      pending.current = false;
    }, 700);
  };

  const color = tileColor(e);
  const modes: string[] = a.hvac_modes ?? [];
  return (
    <div className="space-y-5">
      <div className="rounded-3xl bg-surface-2 p-5">
        <div className="flex items-center justify-between">
          <button onClick={() => nudge(-1)} disabled={e.state === 'off'} className="grid h-14 w-14 place-items-center rounded-2xl bg-surface-3 transition hover:brightness-110 active:scale-90 disabled:opacity-40" aria-label="Bajar temperatura">
            <Icon name="mdi:minus" size={28} />
          </button>
          <div className="text-center">
            <div className="text-xs uppercase tracking-wide text-muted">Objetivo</div>
            <div className="text-5xl font-semibold tabular-nums tracking-tight" style={{ color: e.state === 'off' ? undefined : color }}>
              {target != null ? formatNumber(target) : '—'}
              <span className="text-2xl align-top">°</span>
            </div>
            <div className="mt-1 text-sm text-muted">
              Actual {a.current_temperature != null ? `${formatNumber(a.current_temperature)}°` : '—'}
              {a.hvac_action && ` · ${HVAC_ACTION_LABELS[a.hvac_action] ?? a.hvac_action}`}
            </div>
          </div>
          <button onClick={() => nudge(1)} disabled={e.state === 'off'} className="grid h-14 w-14 place-items-center rounded-2xl bg-surface-3 transition hover:brightness-110 active:scale-90 disabled:opacity-40" aria-label="Subir temperatura">
            <Icon name="mdi:plus" size={28} />
          </button>
        </div>
      </div>
      {modes.length > 0 && (
        <div className="flex flex-wrap gap-2 [&>*]:min-w-20 [&>*]:flex-1">
          {modes.map((m) => (
            <button
              key={m}
              onClick={() => void call('set_hvac_mode', { hvac_mode: m })}
              className={cx('flex flex-col items-center gap-1 rounded-2xl border py-3 text-xs font-medium transition', e.state === m ? 'border-accent bg-accent/12 text-fg' : 'border-line bg-surface-2 text-muted hover:text-fg')}
            >
              <Icon name={HVAC_ICONS[m] ?? 'mdi:thermostat'} size={22} />
              {HVAC_LABELS[m] ?? m}
            </button>
          ))}
        </div>
      )}
      {(a.fan_modes?.length ?? 0) > 0 && (
        <ModeChips label="Ventilador" icon="mdi:fan" options={a.fan_modes} value={a.fan_mode} labels={FAN_MODE_LABELS} disabled={e.state === 'off'} onPick={(m) => void call('set_fan_mode', { fan_mode: m })} />
      )}
      {(a.swing_modes?.length ?? 0) > 0 && (
        <ModeChips label="Oscilación" icon="mdi:arrow-oscillating" options={a.swing_modes} value={a.swing_mode} labels={SWING_MODE_LABELS} disabled={e.state === 'off'} onPick={(m) => void call('set_swing_mode', { swing_mode: m })} />
      )}
      {a.ir_remote_off && (
        <div className="flex items-center gap-3 rounded-2xl border border-amber-400/30 bg-amber-400/10 p-3 text-sm">
          <Icon name="mdi:alert-outline" size={20} className="shrink-0 text-amber-400" />
          <p className="flex-1">El Broadlink está apagado en Home Assistant y no manda nada.</p>
          <Button size="sm" onClick={() => void runService('remote', 'turn_on', a.ir_remote)}>Encenderlo</Button>
        </div>
      )}
      {a.ir_remote && (
        <p className="flex items-center gap-2 text-xs text-faint">
          <Icon name="mdi:remote" size={16} />
          Por infrarrojo{a.ir_manufacturer ? ` · ${a.ir_manufacturer}` : ''}. El aire no informa su estado: si lo cambiás con el control remoto, la app no se entera.
        </p>
      )}
      {a.ir_device && <IrRelearn key={e.entity_id} e={e} />}
    </div>
  );
}

function ModeChips({ label, icon, options, value, labels, disabled, onPick }: { label: string; icon: string; options: string[]; value?: string; labels: Record<string, string>; disabled?: boolean; onPick: (m: string) => void }) {
  return (
    <div>
      <p className="mb-2 flex items-center gap-1.5 text-sm text-muted">
        <Icon name={icon} size={16} /> {label}
      </p>
      <div className="flex flex-wrap gap-2">
        {options.map((m) => (
          <button
            key={m}
            disabled={disabled}
            onClick={() => onPick(m)}
            className={cx('rounded-full border px-3.5 py-1.5 text-sm transition disabled:opacity-40', value === m ? 'border-accent bg-accent/12 text-fg' : 'border-line bg-surface-2 text-muted hover:text-fg')}
          >
            {modeLabel(labels, m)}
          </button>
        ))}
      </div>
    </div>
  );
}

// ---------- persianas ----------
function CoverControls({ e, call }: { e: HassEntity; call: Call }) {
  const pos = e.attributes.current_position;
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-3 gap-2">
        <Button size="lg" icon="mdi:arrow-up" onClick={() => void call('open_cover')} disabled={e.state === 'open' && (pos == null || pos === 100)}>Abrir</Button>
        <Button size="lg" icon="mdi:stop" onClick={() => void call('stop_cover')}>Detener</Button>
        <Button size="lg" icon="mdi:arrow-down" onClick={() => void call('close_cover')} disabled={e.state === 'closed'}>Cerrar</Button>
      </div>
      {pos != null && (
        <Slider label="Apertura" value={pos} format={(v) => (v === 0 ? 'Cerrada' : v === 100 ? 'Abierta' : `${v}%`)} fill={tileColor(e)} onCommit={(v) => call('set_cover_position', { position: v })} />
      )}
    </div>
  );
}

// ---------- multimedia ----------
function MediaControls({ e, call }: { e: HassEntity; call: Call }) {
  const a = e.attributes;
  const on = e.state !== 'off' && e.state !== 'standby';
  const playing = e.state === 'playing';
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-4 rounded-3xl bg-surface-2 p-4">
        <div
          className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-surface-3 bg-cover bg-center text-muted"
          style={a.entity_picture ? { backgroundImage: `url(${a.entity_picture})` } : undefined}
        >
          {!a.entity_picture && <Icon name="mdi:music-note" size={28} />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold">{a.media_title ?? formatState(e)}</div>
          <div className="truncate text-sm text-muted">{[a.media_artist, a.source].filter(Boolean).join(' · ') || ' '}</div>
        </div>
        <button onClick={() => void call('toggle')} className={cx('grid h-11 w-11 place-items-center rounded-full', on ? 'bg-surface-3 text-fg' : 'bg-accent text-accent-fg')} aria-label={on ? 'Apagar' : 'Encender'}>
          <Icon name="mdi:power" size={22} />
        </button>
      </div>
      {on && (
        <>
          <div className="flex items-center justify-center gap-4">
            <button onClick={() => void call('media_previous_track')} className="grid h-14 w-14 place-items-center rounded-full hover:bg-surface-2" aria-label="Anterior">
              <Icon name="mdi:skip-previous" size={30} />
            </button>
            <button onClick={() => void call('media_play_pause')} className="grid h-18 w-18 place-items-center rounded-full bg-fg text-bg shadow-lg active:scale-95" aria-label={playing ? 'Pausar' : 'Reproducir'}>
              <Icon name={playing ? 'mdi:pause' : 'mdi:play'} size={38} />
            </button>
            <button onClick={() => void call('media_next_track')} className="grid h-14 w-14 place-items-center rounded-full hover:bg-surface-2" aria-label="Siguiente">
              <Icon name="mdi:skip-next" size={30} />
            </button>
          </div>
          {a.volume_level != null && (
            <div className="flex items-end gap-3">
              <button onClick={() => void call('volume_mute', { is_volume_muted: !a.is_volume_muted })} className="mb-2 text-muted hover:text-fg" aria-label="Silenciar">
                <Icon name={a.is_volume_muted ? 'mdi:volume-off' : 'mdi:volume-high'} size={24} />
              </button>
              <div className="flex-1">
                <Slider label="Volumen" value={Math.round(a.volume_level * 100)} format={(v) => `${v}%`} fill={tileColor(e)} onCommit={(v) => call('volume_set', { volume_level: v / 100 })} />
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ---------- cerraduras (con confirmación para abrir) ----------
function LockControls({ e, call }: { e: HassEntity; call: Call }) {
  const [confirm, setConfirm] = useState(false);
  const locked = e.state === 'locked';
  useEffect(() => {
    if (!confirm) return;
    const t = setTimeout(() => setConfirm(false), 4000);
    return () => clearTimeout(t);
  }, [confirm]);
  return (
    <div className="space-y-3 text-center">
      <div className={cx('mx-auto grid h-24 w-24 place-items-center rounded-full', locked ? 'bg-success/15 text-success' : 'bg-amber-400/15 text-amber-400')}>
        <Icon name={locked ? 'mdi:lock' : 'mdi:lock-open-variant'} size={44} />
      </div>
      <div className="text-lg font-semibold">{formatState(e)}</div>
      {locked ? (
        <Button
          size="lg"
          className="w-full"
          variant={confirm ? 'danger' : 'secondary'}
          icon="mdi:lock-open-variant"
          onClick={() => (confirm ? void call('unlock').then(() => setConfirm(false)) : setConfirm(true))}
        >
          {confirm ? 'Tocá de nuevo para confirmar' : 'Abrir'}
        </Button>
      ) : (
        <Button size="lg" variant="primary" className="w-full" icon="mdi:lock" onClick={() => void call('lock')}>
          Cerrar con llave
        </Button>
      )}
    </div>
  );
}

// ---------- sensores ----------
function SensorView({ e }: { e: HassEntity }) {
  const n = numericState(e);
  return (
    <div className="space-y-4">
      <BigState e={e} sub={`Actualizado ${timeAgo(e.last_updated)}`} />
      {n != null && <History entityId={e.entity_id} unit={e.attributes.unit_of_measurement} color={tileColor(e)} />}
    </div>
  );
}

// ---------- helpers ----------
function NumberControls({ e, call }: { e: HassEntity; call: Call }) {
  const a = e.attributes;
  const [draft, setDraft] = useState(e.state);
  useEffect(() => setDraft(e.state), [e.state]);
  const unit = a.unit_of_measurement ? ` ${a.unit_of_measurement}` : '';
  if (a.mode === 'box') {
    return (
      <form className="flex gap-2" onSubmit={(ev) => { ev.preventDefault(); void call('set_value', { value: Number(draft) }); }}>
        <input type="number" className="field" value={draft} min={a.min} max={a.max} step={a.step} onChange={(ev) => setDraft(ev.target.value)} />
        <Button variant="primary" type="submit">Guardar</Button>
      </form>
    );
  }
  return (
    <Slider label="Valor" value={Number(e.state)} min={a.min ?? 0} max={a.max ?? 100} step={a.step ?? 1} format={(v) => `${formatNumber(v, 2)}${unit}`} onCommit={(v) => call('set_value', { value: v })} />
  );
}

function TextControls({ e, call }: { e: HassEntity; call: Call }) {
  const [draft, setDraft] = useState(e.state);
  useEffect(() => setDraft(e.state), [e.state]);
  return (
    <form className="flex gap-2" onSubmit={(ev) => { ev.preventDefault(); void call('set_value', { value: draft }); }}>
      <input
        className="field"
        type={e.attributes.mode === 'password' ? 'password' : 'text'}
        value={draft}
        maxLength={e.attributes.max}
        onChange={(ev) => setDraft(ev.target.value)}
      />
      <Button variant="primary" type="submit" disabled={draft === e.state}>Guardar</Button>
    </form>
  );
}

function DateTimeControls({ e, call }: { e: HassEntity; call: Call }) {
  const a = e.attributes;
  const [date, time] = a.has_date && a.has_time ? e.state.split(' ') : a.has_date ? [e.state, ''] : ['', e.state];
  const [d, setD] = useState(date ?? '');
  const [t, setT] = useState((time ?? '').slice(0, 5));
  useEffect(() => {
    setD(date ?? '');
    setT((time ?? '').slice(0, 5));
  }, [date, time]);
  return (
    <form
      className="space-y-3"
      onSubmit={(ev) => {
        ev.preventDefault();
        const data: Record<string, string> = {};
        if (a.has_date) data.date = d;
        if (a.has_time) data.time = `${t}:00`;
        void call('set_datetime', data);
      }}
    >
      <div className="flex gap-2">
        {a.has_date && <input type="date" className="field" value={d} onChange={(ev) => setD(ev.target.value)} />}
        {a.has_time && <input type="time" className="field" value={t} onChange={(ev) => setT(ev.target.value)} />}
      </div>
      <Button variant="primary" type="submit" className="w-full">Guardar</Button>
    </form>
  );
}

function CounterControls({ e, call }: { e: HassEntity; call: Call }) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between rounded-3xl bg-surface-2 p-4">
        <button onClick={() => void call('decrement')} className="grid h-14 w-14 place-items-center rounded-2xl bg-surface-3 active:scale-90" aria-label="Restar">
          <Icon name="mdi:minus" size={28} />
        </button>
        <span className="text-5xl font-semibold tabular-nums">{e.state}</span>
        <button onClick={() => void call('increment')} className="grid h-14 w-14 place-items-center rounded-2xl bg-accent text-accent-fg active:scale-90" aria-label="Sumar">
          <Icon name="mdi:plus" size={28} />
        </button>
      </div>
      <Button variant="ghost" icon="mdi:restore" className="w-full" onClick={() => void call('reset')}>Reiniciar</Button>
    </div>
  );
}

function TimerControls({ e, call }: { e: HassEntity; call: Call }) {
  const a = e.attributes;
  const [, force] = useState(0);
  useEffect(() => {
    if (e.state !== 'active') return;
    const t = setInterval(() => force((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [e.state]);
  const display =
    e.state === 'active' && a.finishes_at
      ? formatDuration((new Date(a.finishes_at).getTime() - Date.now()) / 1000)
      : e.state === 'paused'
        ? a.remaining
        : a.duration;
  return (
    <div className="space-y-4">
      <div className="rounded-3xl bg-surface-2 p-6 text-center">
        <div className="text-5xl font-semibold tabular-nums">{display}</div>
        <div className="mt-1 text-sm text-muted">{e.state === 'active' ? 'En marcha' : e.state === 'paused' ? 'En pausa' : 'Detenido'}</div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {e.state === 'active' ? (
          <Button size="lg" icon="mdi:pause" onClick={() => void call('pause')}>Pausar</Button>
        ) : (
          <Button size="lg" variant="primary" icon="mdi:play" onClick={() => void call('start')}>{e.state === 'paused' ? 'Reanudar' : 'Iniciar'}</Button>
        )}
        <Button size="lg" icon="mdi:stop" disabled={e.state === 'idle'} onClick={() => void call('cancel')}>Cancelar</Button>
      </div>
    </div>
  );
}

