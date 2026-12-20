import { useEffect, useMemo, useState } from 'react';
import {
  actionOptions,
  CONTROLLABLE_DOMAINS,
  isNumericEntity,
  itemProblem,
  stateChoices,
  uid,
  WEEKDAYS,
  type ActionItem,
  type ActionParam,
  type ConditionItem,
  type TriggerItem,
} from '../../ha/automation';
import { domainOf, entityIcon, entityName } from '../../ha/domains';
import type { HassEntity } from '../../ha/types';
import { useHa } from '../../store';
import { EntityPicker } from '../EntityPicker';
import { Icon } from '../Icon';
import { Button, cx, FieldLabel, IconButton, Segmented, Sheet, Slider, Switch } from '../ui';

export type Section = 'trigger' | 'condition' | 'action';
type AnyItem = TriggerItem | ConditionItem | ActionItem;

interface KindOption {
  kind: string;
  title: string;
  hint: string;
  icon: string;
  make: () => AnyItem;
}

const KINDS: Record<Section, KindOption[]> = {
  trigger: [
    { kind: 'state', title: 'Un dispositivo cambia', hint: 'Se abre una puerta, se detecta movimiento, se prende una luz…', icon: 'mdi:swap-horizontal', make: () => ({ uid: uid(), kind: 'state', entity_id: '', to: null }) },
    { kind: 'numeric', title: 'Un valor sube o baja', hint: 'La temperatura pasa de 26°, el consumo supera 3000 W…', icon: 'mdi:chart-line', make: () => ({ uid: uid(), kind: 'numeric', entity_id: '' }) },
    { kind: 'time', title: 'A una hora', hint: 'Todos los días a las 7:00.', icon: 'mdi:clock-outline', make: () => ({ uid: uid(), kind: 'time', at: '07:00' }) },
    { kind: 'sun', title: 'Amanecer o atardecer', hint: 'Con margen antes o después.', icon: 'mdi:weather-sunset', make: () => ({ uid: uid(), kind: 'sun', event: 'sunset', offset: 0 }) },
  ],
  condition: [
    { kind: 'state', title: 'Un dispositivo está en un estado', hint: 'La puerta está cerrada, el modo vacaciones apagado…', icon: 'mdi:toggle-switch-outline', make: () => ({ uid: uid(), kind: 'state', entity_id: '', state: '' }) },
    { kind: 'numeric', title: 'Un valor está por encima o debajo', hint: 'La humedad es mayor a 60 %…', icon: 'mdi:chart-bell-curve', make: () => ({ uid: uid(), kind: 'numeric', entity_id: '' }) },
    { kind: 'time', title: 'Horario y días', hint: 'Solo entre las 22 y las 6, o los fines de semana.', icon: 'mdi:calendar-clock', make: () => ({ uid: uid(), kind: 'time', weekday: [] }) },
    { kind: 'sun', title: 'Es de día o de noche', hint: 'Según la salida y puesta del sol.', icon: 'mdi:weather-night', make: () => ({ uid: uid(), kind: 'sun', when: 'night' }) },
  ],
  action: [
    { kind: 'service', title: 'Controlar dispositivos', hint: 'Prender luces, cerrar persianas, activar una escena…', icon: 'mdi:gesture-tap', make: () => ({ uid: uid(), kind: 'service', service: '', entity_ids: [], data: {} }) },
    { kind: 'notify', title: 'Enviar una notificación', hint: 'Al celular o dentro de Home Assistant.', icon: 'mdi:bell-ring-outline', make: () => ({ uid: uid(), kind: 'notify', service: 'persistent_notification.create', title: '', message: '' }) },
    { kind: 'delay', title: 'Esperar', hint: 'Una pausa antes de la siguiente acción.', icon: 'mdi:timer-sand', make: () => ({ uid: uid(), kind: 'delay', seconds: 60 }) },
  ],
};

export function kindIcon(item: AnyItem): string {
  if (item.kind === 'raw') return 'mdi:code-braces';
  for (const list of Object.values(KINDS)) {
    const k = list.find((o) => o.kind === item.kind);
    if (k) return k.icon;
  }
  return 'mdi:help-circle-outline';
}

const SECTION_TITLES: Record<Section, string> = { trigger: 'disparador', condition: 'condición', action: 'acción' };
const NEW_TITLES: Record<Section, string> = { trigger: 'Nuevo disparador', condition: 'Nueva condición', action: 'Nueva acción' };

/** Hoja para crear o editar un paso de la automatización. */
export function ItemEditor({ section, item, onSave, onClose }: { section: Section; item: AnyItem | null; onSave: (item: AnyItem) => void; onClose: () => void }) {
  const [draft, setDraft] = useState<AnyItem | null>(item);
  const [tried, setTried] = useState(false);
  const isNew = !item;
  const problem = draft ? itemProblem(draft) : null;

  return (
    <Sheet open onClose={onClose} label={`Editar ${SECTION_TITLES[section]}`} size="lg">
      <header className="flex items-center gap-2 px-5 pb-3 pt-4">
        {draft && isNew && <IconButton icon="mdi:arrow-left" label="Volver" onClick={() => setDraft(null)} />}
        <h2 className="flex-1 text-lg font-semibold">
          {isNew ? NEW_TITLES[section] : `Editar ${SECTION_TITLES[section]}`}
        </h2>
        <IconButton icon="mdi:close" label="Cerrar" onClick={onClose} />
      </header>
      <div className="overflow-y-auto px-5 pb-5">
        {!draft ? (
          <div className="grid gap-2 sm:grid-cols-2">
            {KINDS[section].map((k) => (
              <button key={k.kind} onClick={() => setDraft(k.make())} className="flex items-start gap-3 rounded-2xl border border-line bg-surface-2 p-4 text-left transition hover:border-accent/50 hover:bg-surface-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-accent/12 text-accent">
                  <Icon name={k.icon} size={22} />
                </span>
                <span>
                  <span className="block font-medium">{k.title}</span>
                  <span className="block text-xs text-muted">{k.hint}</span>
                </span>
              </button>
            ))}
          </div>
        ) : (
          <ItemForm section={section} item={draft} onChange={setDraft} />
        )}
      </div>
      {draft && (
        <footer className="flex items-center gap-3 border-t border-line px-5 py-3">
          <p className={cx('flex-1 text-sm', tried && problem ? 'text-danger' : 'text-muted')}>{problem && tried ? problem : ''}</p>
          <Button variant="ghost" onClick={onClose}>Cancelar</Button>
          <Button
            variant="primary"
            icon="mdi:check"
            onClick={() => {
              setTried(true);
              if (!problem) onSave(draft);
            }}
          >
            Listo
          </Button>
        </footer>
      )}
    </Sheet>
  );
}

function ItemForm({ section, item, onChange }: { section: Section; item: AnyItem; onChange: (i: AnyItem) => void }) {
  const set = (patch: Record<string, unknown>) => onChange({ ...item, ...patch } as AnyItem);
  switch (item.kind) {
    case 'state':
      return <StateForm item={item} section={section} set={set} />;
    case 'numeric':
      return <NumericForm item={item} section={section} set={set} />;
    case 'time':
      return 'at' in item ? (
        <div>
          <FieldLabel>Hora</FieldLabel>
          <input type="time" className="field !text-2xl font-semibold" value={item.at} onChange={(e) => set({ at: e.target.value })} />
        </div>
      ) : (
        <TimeConditionForm item={item} set={set} />
      );
    case 'sun':
      return 'event' in item ? <SunTriggerForm item={item} set={set} /> : (
        <Segmented value={item.when} onChange={(when) => set({ when })} options={[{ value: 'night', label: 'De noche', icon: 'mdi:weather-night' }, { value: 'day', label: 'De día', icon: 'mdi:weather-sunny' }]} />
      );
    case 'service':
      return <ServiceForm item={item} set={set} />;
    case 'notify':
      return <NotifyForm item={item} set={set} />;
    case 'delay':
      return <DurationPicker label="Esperar" seconds={item.seconds} onChange={(seconds) => set({ seconds })} presets={[30, 60, 300, 900, 1800]} />;
    case 'raw':
      return (
        <div className="space-y-3">
          <p className="text-sm text-muted">Este paso usa opciones avanzadas que el editor visual no maneja. Se conserva tal cual al guardar.</p>
          <pre className="overflow-x-auto rounded-2xl bg-surface-2 p-4 font-mono text-xs">{JSON.stringify(item.raw, null, 2)}</pre>
        </div>
      );
  }
}

// ---------- piezas ----------

function ChosenEntity({ id, onClear }: { id: string; onClear: () => void }) {
  const e = useHa((s) => s.entities[id]);
  const reg = useHa((s) => s.registry[id]);
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-accent/40 bg-accent/8 p-3">
      <Icon name={e ? entityIcon(e, reg) : 'mdi:help-circle-outline'} size={22} className="text-accent" />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{entityName(e, reg, id)}</span>
        <span className="block truncate font-mono text-xs text-faint">{id}</span>
      </span>
      <Button size="sm" variant="ghost" onClick={onClear}>Cambiar</Button>
    </div>
  );
}

function EntityField({ value, onChange, filter, label = 'Entidad' }: { value: string; onChange: (id: string) => void; filter?: (e: HassEntity) => boolean; label?: string }) {
  return (
    <div>
      <FieldLabel>{label}</FieldLabel>
      {value ? <ChosenEntity id={value} onClear={() => onChange('')} /> : <EntityPicker multiple={false} selected={[]} filter={filter} onToggle={onChange} maxHeight="max-h-64" />}
    </div>
  );
}

function Chips({ value, options, onChange }: { value: string | null | undefined; options: Array<{ value: string | null; label: string }>; onChange: (v: string | null) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          onClick={() => onChange(o.value)}
          className={cx('rounded-full border px-3.5 py-1.5 text-sm transition', value === o.value ? 'border-accent bg-accent text-accent-fg' : 'border-line bg-surface-2 text-muted hover:text-fg')}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function ForField({ seconds, onChange }: { seconds?: number; onChange: (s: number | undefined) => void }) {
  const on = !!seconds;
  return (
    <div className="rounded-2xl bg-surface-2 p-4">
      <label className="flex items-center justify-between gap-3">
        <span>
          <span className="block text-sm font-medium">Que se mantenga un rato</span>
          <span className="block text-xs text-muted">Evita falsas alarmas: solo dispara si sigue así durante el tiempo indicado.</span>
        </span>
        <Switch checked={on} onChange={(c) => onChange(c ? 300 : undefined)} label="Mantener" />
      </label>
      {on && (
        <div className="mt-3">
          <DurationPicker seconds={seconds!} onChange={onChange} presets={[30, 60, 300, 600, 1800]} />
        </div>
      )}
    </div>
  );
}

function DurationPicker({ label, seconds, onChange, presets }: { label?: string; seconds: number; onChange: (s: number) => void; presets: number[] }) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  const fmt = (p: number) => (p < 60 ? `${p} s` : p < 3600 ? `${p / 60} min` : `${p / 3600} h`);
  return (
    <div>
      {label && <FieldLabel>{label}</FieldLabel>}
      <div className="flex items-center gap-2">
        <input type="number" min={0} className="field w-24 text-center !text-lg font-semibold" value={m} onChange={(e) => onChange(Math.max(0, Number(e.target.value)) * 60 + s)} aria-label="Minutos" />
        <span className="text-sm text-muted">min</span>
        <input type="number" min={0} max={59} className="field w-24 text-center !text-lg font-semibold" value={s} onChange={(e) => onChange(m * 60 + Math.min(59, Math.max(0, Number(e.target.value))))} aria-label="Segundos" />
        <span className="text-sm text-muted">s</span>
      </div>
      <div className="mt-3">
        <Chips value={String(seconds)} options={presets.map((p) => ({ value: String(p), label: fmt(p) }))} onChange={(v) => onChange(Number(v))} />
      </div>
    </div>
  );
}

// ---------- formularios por tipo ----------

function StateForm({ item, section, set }: { item: Extract<AnyItem, { kind: 'state' }>; section: Section; set: (p: Record<string, unknown>) => void }) {
  const entity = useHa((s) => (item.entity_id ? s.entities[item.entity_id] : undefined));
  const choices = stateChoices(entity);
  const isTrigger = section === 'trigger';
  const value = isTrigger ? (item as Extract<TriggerItem, { kind: 'state' }>).to : (item as Extract<ConditionItem, { kind: 'state' }>).state;
  const setValue = (v: string | null) => set(isTrigger ? { to: v } : { state: v ?? '' });

  return (
    <div className="space-y-5">
      <EntityField value={item.entity_id} onChange={(id) => set({ entity_id: id, ...(isTrigger ? { to: null, from: undefined } : { state: '' }) })} />
      {item.entity_id && (
        <div>
          <FieldLabel>{isTrigger ? 'Cuando pase a…' : 'Tiene que estar en…'}</FieldLabel>
          {choices ? (
            <Chips value={value} onChange={setValue} options={[...(isTrigger ? [{ value: null, label: 'Cualquier cambio' }] : []), ...choices]} />
          ) : (
            <input className="field" placeholder="Estado exacto (p. ej. on, home, 21.5)" value={value ?? ''} onChange={(e) => setValue(e.target.value || (isTrigger ? null : ''))} />
          )}
        </div>
      )}
      {isTrigger && item.entity_id && (
        <ForField seconds={(item as Extract<TriggerItem, { kind: 'state' }>).for} onChange={(s) => set({ for: s })} />
      )}
    </div>
  );
}

function NumericForm({ item, section, set }: { item: Extract<AnyItem, { kind: 'numeric' }>; section: Section; set: (p: Record<string, unknown>) => void }) {
  const entity = useHa((s) => (item.entity_id ? s.entities[item.entity_id] : undefined));
  const mode = item.above != null && item.below != null ? 'between' : item.below != null ? 'below' : 'above';
  const unit = (entity?.attributes.unit_of_measurement as string | undefined) ?? '';
  const current = entity ? Number(entity.state) : NaN;
  const num = (v: string) => (v === '' ? undefined : Number(v));

  const setMode = (m: string) => {
    const base = Number.isFinite(current) ? Math.round(current) : 0;
    if (m === 'above') set({ above: item.above ?? item.below ?? base, below: undefined });
    else if (m === 'below') set({ below: item.below ?? item.above ?? base, above: undefined });
    else set({ above: item.above ?? base - 2, below: item.below ?? base + 2 });
  };

  return (
    <div className="space-y-5">
      <EntityField value={item.entity_id} onChange={(id) => set({ entity_id: id })} filter={isNumericEntity} label="Sensor o valor" />
      {item.entity_id && (
        <>
          {Number.isFinite(current) && <p className="-mt-3 text-xs text-muted">Ahora marca {current} {unit}</p>}
          <Segmented
            value={mode}
            onChange={setMode}
            options={[
              { value: 'above', label: section === 'trigger' ? 'Supera' : 'Mayor que', icon: 'mdi:arrow-up' },
              { value: 'below', label: section === 'trigger' ? 'Baja de' : 'Menor que', icon: 'mdi:arrow-down' },
              { value: 'between', label: 'Entre', icon: 'mdi:arrow-expand-horizontal' },
            ]}
          />
          <div className="flex items-center gap-3">
            {mode !== 'below' && (
              <label className="flex-1">
                <span className="mb-1 block text-xs text-muted">{mode === 'between' ? 'Desde' : 'Valor'}</span>
                <input type="number" step="any" className="field !text-lg" value={item.above ?? ''} onChange={(e) => set({ above: num(e.target.value) })} />
              </label>
            )}
            {mode !== 'above' && (
              <label className="flex-1">
                <span className="mb-1 block text-xs text-muted">{mode === 'between' ? 'Hasta' : 'Valor'}</span>
                <input type="number" step="any" className="field !text-lg" value={item.below ?? ''} onChange={(e) => set({ below: num(e.target.value) })} />
              </label>
            )}
            {unit && <span className="pt-5 text-muted">{unit}</span>}
          </div>
          {section === 'trigger' && <ForField seconds={(item as Extract<TriggerItem, { kind: 'numeric' }>).for} onChange={(s) => set({ for: s })} />}
        </>
      )}
    </div>
  );
}

function SunTriggerForm({ item, set }: { item: Extract<TriggerItem, { kind: 'sun' }>; set: (p: Record<string, unknown>) => void }) {
  const when = item.offset < 0 ? 'before' : item.offset > 0 ? 'after' : 'at';
  const minutes = Math.abs(item.offset);
  return (
    <div className="space-y-5">
      <Segmented value={item.event} onChange={(event) => set({ event })} options={[{ value: 'sunrise', label: 'Amanecer', icon: 'mdi:weather-sunset-up' }, { value: 'sunset', label: 'Atardecer', icon: 'mdi:weather-sunset-down' }]} />
      <div>
        <FieldLabel>¿Cuándo exactamente?</FieldLabel>
        <Chips
          value={when}
          onChange={(v) => set({ offset: v === 'at' ? 0 : (v === 'before' ? -1 : 1) * (minutes || 30) })}
          options={[{ value: 'before', label: 'Antes' }, { value: 'at', label: 'En el momento' }, { value: 'after', label: 'Después' }]}
        />
      </div>
      {when !== 'at' && (
        <label className="flex items-center gap-3">
          <input type="number" min={1} className="field w-28 text-center !text-lg" value={minutes} onChange={(e) => set({ offset: (when === 'before' ? -1 : 1) * Math.max(1, Number(e.target.value)) })} />
          <span className="text-muted">minutos {when === 'before' ? 'antes' : 'después'}</span>
        </label>
      )}
    </div>
  );
}

function TimeConditionForm({ item, set }: { item: Extract<ConditionItem, { kind: 'time' }>; set: (p: Record<string, unknown>) => void }) {
  const toggleDay = (d: string) => set({ weekday: item.weekday.includes(d) ? item.weekday.filter((x) => x !== d) : [...item.weekday, d] });
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3">
        <label>
          <span className="mb-1 block text-sm font-medium">Desde</span>
          <input type="time" className="field" value={item.after ?? ''} onChange={(e) => set({ after: e.target.value || undefined })} />
        </label>
        <label>
          <span className="mb-1 block text-sm font-medium">Hasta</span>
          <input type="time" className="field" value={item.before ?? ''} onChange={(e) => set({ before: e.target.value || undefined })} />
        </label>
      </div>
      <p className="-mt-3 text-xs text-muted">Podés dejar uno vacío. Si "hasta" es menor que "desde" (22:00 a 06:00), cruza la medianoche.</p>
      <div>
        <FieldLabel help="Sin días marcados = todos los días.">Días</FieldLabel>
        <div className="flex flex-wrap gap-2">
          {WEEKDAYS.map((d) => (
            <button key={d.value} type="button" onClick={() => toggleDay(d.value)} className={cx('h-11 w-12 rounded-xl text-sm font-medium transition', item.weekday.includes(d.value) ? 'bg-accent text-accent-fg' : 'bg-surface-2 text-muted hover:text-fg')}>
              {d.label}
            </button>
          ))}
        </div>
        <div className="mt-2 flex gap-2 text-xs">
          <button type="button" className="text-accent" onClick={() => set({ weekday: ['mon', 'tue', 'wed', 'thu', 'fri'] })}>Días de semana</button>
          <span className="text-faint">·</span>
          <button type="button" className="text-accent" onClick={() => set({ weekday: ['sat', 'sun'] })}>Fin de semana</button>
        </div>
      </div>
    </div>
  );
}

function ServiceForm({ item, set }: { item: Extract<ActionItem, { kind: 'service' }>; set: (p: Record<string, unknown>) => void }) {
  const entities = useHa((s) => s.entities);
  const domains = useMemo(() => item.entity_ids.map(domainOf), [item.entity_ids]);
  const options = actionOptions(domains);
  const option = options.find((o) => o.service === item.service);
  const selected = item.entity_ids.map((id) => entities[id]).filter(Boolean);

  // Si cambian las entidades y la acción ya no aplica, elegimos la primera opción válida.
  useEffect(() => {
    if (options.length && !option) set({ service: options[0].service, data: {} });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [options.map((o) => o.service).join()]);

  return (
    <div className="space-y-5">
      <div>
        <FieldLabel help={`${item.entity_ids.length} elegida${item.entity_ids.length === 1 ? '' : 's'}. Podés mezclar tipos: en ese caso solo se puede encender o apagar.`}>Qué controlar</FieldLabel>
        <EntityPicker
          domains={CONTROLLABLE_DOMAINS}
          selected={item.entity_ids}
          maxHeight="max-h-56"
          onToggle={(id) => set({ entity_ids: item.entity_ids.includes(id) ? item.entity_ids.filter((x) => x !== id) : [...item.entity_ids, id] })}
        />
      </div>
      {options.length > 0 && (
        <div>
          <FieldLabel>Qué hacer</FieldLabel>
          <div className="flex flex-wrap gap-2">
            {options.map((o) => (
              <button
                key={o.service}
                type="button"
                onClick={() => set({ service: o.service, data: {} })}
                className={cx('flex items-center gap-2 rounded-2xl border px-3.5 py-2 text-sm transition', item.service === o.service ? 'border-accent bg-accent text-accent-fg' : 'border-line bg-surface-2 text-muted hover:text-fg')}
              >
                <Icon name={o.icon} size={18} />
                {o.label}
              </button>
            ))}
          </div>
        </div>
      )}
      {option?.params?.map((p) => (
        <ParamInput key={p.key} param={p} value={item.data[p.key]} entities={selected} onChange={(v) => set({ data: { ...item.data, [p.key]: v } })} />
      ))}
    </div>
  );
}

function ParamInput({ param: p, value, entities, onChange }: { param: ActionParam; value: unknown; entities: HassEntity[]; onChange: (v: unknown) => void }) {
  const enabled = value !== undefined;
  const body = (() => {
    switch (p.kind) {
      case 'percent':
        return <Slider label={p.label} value={Number(value ?? p.max ?? 100)} min={p.min} max={p.max} format={(v) => `${v} %`} onCommit={(v) => onChange(v)} />;
      case 'number':
        return (
          <label className="block">
            <span className="mb-1 block text-sm font-medium">{p.label}</span>
            <input type="number" className="field" min={p.min} max={p.max} step={p.step ?? 'any'} value={value == null ? '' : String(value)} onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))} />
          </label>
        );
      case 'text':
        return (
          <label className="block">
            <span className="mb-1 block text-sm font-medium">{p.label}</span>
            <input className="field" value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} />
          </label>
        );
      case 'select':
        return (
          <div>
            <FieldLabel>{p.label}</FieldLabel>
            <Chips value={value as string | undefined} options={p.options?.(entities) ?? []} onChange={(v) => onChange(v ?? undefined)} />
          </div>
        );
    }
  })();
  if (!p.optional) return body;
  return (
    <div className="rounded-2xl bg-surface-2 p-4">
      <label className="flex items-center justify-between">
        <span className="text-sm font-medium">Ajustar {p.label.toLowerCase()}</span>
        <Switch checked={enabled} onChange={(c) => onChange(c ? (p.kind === 'percent' ? (p.max ?? 100) : '') : undefined)} label={p.label} />
      </label>
      {enabled && <div className="mt-4">{body}</div>}
    </div>
  );
}

function NotifyForm({ item, set }: { item: Extract<ActionItem, { kind: 'notify' }>; set: (p: Record<string, unknown>) => void }) {
  const client = useHa((s) => s.client);
  const [services, setServices] = useState<string[]>([]);
  useEffect(() => {
    void client?.listNotifyServices().then(setServices).catch(() => setServices([]));
  }, [client]);
  const destinations = [
    { value: 'persistent_notification.create', label: 'En Home Assistant' },
    ...services.map((s) => ({ value: s, label: s.replace('notify.', '').replace(/^mobile_app_/, '📱 ').replace(/_/g, ' ') })),
  ];
  return (
    <div className="space-y-5">
      <div>
        <FieldLabel help={services.length ? undefined : 'Para recibirla en el celular instalá la app de Home Assistant.'}>Dónde avisar</FieldLabel>
        <Chips value={item.service} options={destinations} onChange={(v) => set({ service: v })} />
      </div>
      <label className="block">
        <span className="mb-1 block text-sm font-medium">Título (opcional)</span>
        <input className="field" value={item.title} onChange={(e) => set({ title: e.target.value })} placeholder="Atención" />
      </label>
      <label className="block">
        <span className="mb-1 block text-sm font-medium">Mensaje</span>
        <textarea rows={3} className="field resize-y" value={item.message} onChange={(e) => set({ message: e.target.value })} placeholder="La puerta quedó abierta" />
      </label>
    </div>
  );
}
