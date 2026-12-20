import { useEffect, useMemo, useRef, useState } from 'react';
import { domainOf } from '../ha/domains';
import { anyCode, checkCodeFile, codeFor, fetchIrCodes, fetchIrIndex, sendData, SWING_CONTROL, trimCommands, type IrCodeFile, type IrModel, type IrSetup } from '../ha/irClimate';
import { errorMessage } from '../ha/realClient';
import { FAN_MODE_LABELS, HVAC_LABELS, modeLabel, slugify, SWING_MODE_LABELS } from '../lib/format';
import { runService, useHa } from '../store';
import { EntityPicker } from './EntityPicker';
import { IrLearn } from './IrLearn';
import { Icon } from './Icon';
import { Button, cx, FieldLabel, Segmented, Spinner } from './ui';

/** Marcas comunes en Argentina, para arrancar la búsqueda con un toque. */
const POPULAR = ['Midea', 'Carrier', 'LG', 'Samsung', 'Philco', 'Electrolux', 'Hitachi', 'TCL', 'Gree', 'Daikin', 'Panasonic', 'Hisense', 'Fujitsu', 'Mitsubishi'];

/** Marcas que no están en la base pero suelen usar controles compatibles con otra. */
const LOOKALIKES: Record<string, string[]> = {
  bgh: ['Midea', 'Gree'],
  surrey: ['Midea', 'Carrier'],
  noblex: ['Midea', 'Gree'],
  kelvinator: ['Midea'],
  sansei: ['Midea', 'Gree'],
  rca: ['Midea', 'Gree'],
  atma: ['Midea', 'Gree'],
  coventry: ['Midea'],
  hyundai: ['Midea'],
  york: ['Midea', 'Gree'],
  westinghouse: ['Midea'],
  enova: ['Midea', 'Gree'],
};

/** Más que esto empieza a pesar en automations.yaml y en el editor de Home Assistant. */
const SIZE_WARN = 450_000;

const kb = (n: number) => (n > 1_000_000 ? `${(n / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1000))} KB`);

/** Asistente para un aire por infrarrojo: Broadlink + modelo (códigos de SmartIR) + qué controlar. */
export function IrClimateSetup({ value, onChange }: { value: IrSetup; onChange: (v: IrSetup) => void }) {
  const entities = useHa((s) => s.entities);
  const remotes = useMemo(() => Object.keys(entities).filter((id) => domainOf(id) === 'remote'), [entities]);
  const [how, setHow] = useState<'db' | 'learn'>('db');
  const remoteOff = !!value.remote && entities[value.remote]?.state === 'off';
  const latest = useRef(value);
  latest.current = value;
  const set = (patch: Partial<IrSetup>) => onChange({ ...latest.current, ...patch });

  const loadFile = (file: IrCodeFile, source: IrSetup['source']) => {
    const modes = file.operationModes.filter((m) => file.commands[m] != null);
    const fans = file.fanModes ?? [];
    const swings = file.swingModes ?? [];
    let swing: string | null = null;
    if (swings.length) {
      const full = JSON.stringify(trimCommands(file, { modes, fans, swing: SWING_CONTROL })).length;
      swing = full > SIZE_WARN ? (swings.find((s) => /^(off|auto)$/i.test(s)) ?? swings[0]) : SWING_CONTROL;
    }
    onChange({ ...latest.current, file, source, modes, fans, swing, learned: null });
  };

  const loadLearned = (file: IrCodeFile, device: string) =>
    onChange({ ...latest.current, file, source: { code: 'aprendido', brand: 'Tu control', models: ['Códigos aprendidos'] }, modes: file.operationModes, fans: file.fanModes ?? [], swing: null, learned: { device } });

  return (
    <div className="space-y-6">
      <div>
        <FieldLabel help="El Broadlink que está en la misma habitación que el aire, apuntando hacia él.">Broadlink</FieldLabel>
        {remotes.length === 0 ? (
          <div className="flex gap-3 rounded-2xl border border-amber-400/30 bg-amber-400/10 p-4 text-sm">
            <Icon name="mdi:alert-outline" size={20} className="shrink-0 text-amber-400" />
            <p>
              No encontré ningún control remoto en Home Assistant. Agregá tu Broadlink en <b>Configuración → Dispositivos y servicios → Agregar integración → Broadlink</b> y volvé.
            </p>
          </div>
        ) : (
          <EntityPicker domains={['remote']} multiple={false} selected={value.remote ? [value.remote] : []} onToggle={(id) => set({ remote: id })} maxHeight="max-h-48" />
        )}
        {remoteOff && (
          <div className="mt-2 flex items-center gap-3 rounded-2xl border border-amber-400/30 bg-amber-400/10 p-3 text-sm">
            <Icon name="mdi:alert-outline" size={20} className="shrink-0 text-amber-400" />
            <p className="flex-1">Este Broadlink está apagado en Home Assistant: así no manda ni aprende códigos (y no da error).</p>
            <Button type="button" size="sm" onClick={() => void runService('remote', 'turn_on', value.remote)}>Encenderlo</Button>
          </div>
        )}
      </div>

      <div>
        <FieldLabel help="Si tu modelo no está en la base o no responde, el Broadlink puede copiar los códigos de tu propio control.">Códigos del aire</FieldLabel>
        {value.file ? (
          <ChosenModel setup={value} onChange={() => onChange({ ...value, file: null, source: null, learned: null })} />
        ) : (
          <div className="space-y-3">
            <Segmented
              value={how}
              onChange={setHow}
              options={[
                { value: 'db', label: 'Buscar mi modelo', icon: 'mdi:magnify' },
                { value: 'learn', label: 'Aprender de mi control', icon: 'mdi:remote' },
              ]}
            />
            {how === 'db' ? <ModelSearch onPick={loadFile} /> : <IrLearn remote={value.remote} onDone={loadLearned} />}
          </div>
        )}
      </div>

      {value.file && <Options setup={value} set={set} />}

      {value.file && (
        <div className="grid gap-4 sm:grid-cols-2">
          <SensorSelect label="Sensor de temperatura" help="Opcional: para ver la temperatura actual del ambiente." deviceClass="temperature" value={value.sensor} onChange={(sensor) => set({ sensor })} />
          <SensorSelect label="Sensor de humedad" help="Opcional." deviceClass="humidity" value={value.humidity} onChange={(humidity) => set({ humidity })} />
        </div>
      )}
    </div>
  );
}

function ModelSearch({ onPick }: { onPick: (file: IrCodeFile, source: IrSetup['source']) => void }) {
  const toast = useHa((s) => s.toast);
  const [index, setIndex] = useState<IrModel[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState<string | null>(null);
  const upload = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetchIrIndex().then(setIndex, (e) => setError(errorMessage(e)));
  }, []);

  const results = useMemo(() => {
    if (!index) return [];
    const q = slugify(query);
    if (!q) return [];
    return index
      .filter((m) => slugify(m.brand).includes(q) || m.code === query.trim() || m.models.some((x) => slugify(x).includes(q)))
      .slice(0, 80);
  }, [index, query]);

  const brands = useMemo(() => {
    if (!index) return [];
    const all = new Set(index.map((m) => m.brand.toLowerCase()));
    return POPULAR.filter((b) => all.has(b.toLowerCase()));
  }, [index]);

  const pick = async (m: IrModel) => {
    setLoading(m.code);
    try {
      onPick(await fetchIrCodes(m.file), { code: m.code, brand: m.brand, models: m.models });
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setLoading(null);
    }
  };

  const onUpload = async (f: File | undefined) => {
    if (!f) return;
    try {
      const file = checkCodeFile(JSON.parse(await f.text()));
      onPick(file, { code: 'propio', brand: file.manufacturer ?? 'Archivo propio', models: file.supportedModels ?? [f.name] });
    } catch (e) {
      toast(e instanceof SyntaxError ? 'El archivo no es un JSON válido.' : errorMessage(e), 'error');
    }
  };

  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-surface-2">
      <div className="relative border-b border-line">
        <Icon name="mdi:magnify" size={20} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
        <input
          className="w-full bg-transparent py-3 pl-10 pr-3 text-sm outline-none placeholder:text-faint"
          placeholder="Buscá la marca o el modelo (p. ej. BGH, Surrey, LG…)"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <div className="max-h-80 overflow-y-auto p-1.5">
        {error ? (
          <p className="px-3 py-6 text-center text-sm text-danger">{error}</p>
        ) : !index ? (
          <p className="flex items-center justify-center gap-2 px-3 py-6 text-sm text-muted">
            <Spinner size={18} /> Cargando la lista de modelos…
          </p>
        ) : !query.trim() ? (
          <div className="p-2">
            <p className="mb-2 text-xs text-faint">{index.length} modelos con control Broadlink. Marcas frecuentes:</p>
            <div className="flex flex-wrap gap-1.5">
              {brands.map((b) => (
                <button key={b} type="button" onClick={() => setQuery(b)} className="rounded-full border border-line bg-surface px-3 py-1 text-sm hover:bg-surface-3">
                  {b}
                </button>
              ))}
            </div>
          </div>
        ) : results.length === 0 ? (
          <div className="px-3 py-5 text-center text-sm text-muted">
            <p>No hay modelos que coincidan. Probá solo con la marca.</p>
            {LOOKALIKES[slugify(query).replace(/_/g, '')] && (
              <div className="mt-3">
                <p className="text-xs">Muchos aires {query.trim()} usan controles compatibles con otras marcas. Probá con:</p>
                <div className="mt-2 flex flex-wrap justify-center gap-1.5">
                  {LOOKALIKES[slugify(query).replace(/_/g, '')].map((b) => (
                    <button key={b} type="button" onClick={() => setQuery(b)} className="rounded-full border border-line bg-surface px-3 py-1 text-sm text-fg hover:bg-surface-3">
                      {b}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <ul>
            {results.map((m) => (
              <li key={m.code}>
                <button type="button" onClick={() => void pick(m)} disabled={!!loading} className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition hover:bg-surface-3 disabled:opacity-60">
                  <Icon name="mdi:air-conditioner" size={20} className="shrink-0 text-muted" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{m.brand}</span>
                    <span className="block truncate text-xs text-muted">{m.models.join(' · ')}</span>
                  </span>
                  {loading === m.code ? <Spinner size={16} /> : <span className="shrink-0 font-mono text-[11px] text-faint">#{m.code}</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="flex items-center justify-between gap-3 border-t border-line px-3 py-2 text-xs text-faint">
        <span>¿Tu modelo no está? Podés subir un archivo en formato SmartIR.</span>
        <input ref={upload} type="file" accept=".json,application/json" className="hidden" onChange={(e) => void onUpload(e.target.files?.[0])} />
        <Button type="button" size="sm" variant="ghost" icon="mdi:upload" onClick={() => upload.current?.click()}>
          Subir .json
        </Button>
      </div>
    </div>
  );
}

function ChosenModel({ setup, onChange }: { setup: IrSetup; onChange: () => void }) {
  const client = useHa((s) => s.client);
  const toast = useHa((s) => s.toast);
  const [sending, setSending] = useState<string | null>(null);
  const file = setup.file!;
  const src = setup.source;

  const send = async (key: string, code: string | null) => {
    if (!client || !setup.remote || !code) return;
    setSending(key);
    try {
      await client.callService('remote', 'send_command', sendData(code, setup.learned), { entity_id: setup.remote });
      toast('Código enviado. ¿Respondió el aire?', 'success');
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setSending(null);
    }
  };

  const testMode = ['cool', 'heat', ...file.operationModes].find((m) => file.commands[m] != null) ?? null;
  const testTemp = Math.min(file.maxTemperature, Math.max(file.minTemperature, 24));
  const fan = file.fanModes?.find((f) => /^auto/i.test(f)) ?? file.fanModes?.[0];
  const testCode = testMode ? (codeFor(file.commands, testMode, [fan, file.swingModes?.[0], String(testTemp)].filter(Boolean) as string[]) ?? anyCode(file.commands[testMode])) : null;
  const offCode = typeof file.commands.off === 'string' ? file.commands.off : null;

  return (
    <div className="rounded-2xl border border-line bg-surface-2 p-4">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-accent/12 text-accent">
          <Icon name="mdi:air-conditioner" size={22} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-medium">
            {src?.brand ?? file.manufacturer} {src && /^\d+$/.test(src.code) && <span className="font-mono text-xs text-faint">#{src.code}</span>}
          </p>
          <p className="truncate text-xs text-muted">{(src?.models ?? file.supportedModels ?? []).join(' · ')}</p>
          <p className="mt-1 text-xs text-muted">
            {file.minTemperature}–{file.maxTemperature} °C · {file.operationModes.map((m) => HVAC_LABELS[m] ?? m).join(', ')}
          </p>
        </div>
        <Button type="button" size="sm" variant="ghost" onClick={onChange}>
          Cambiar
        </Button>
      </div>
      <div className="mt-4 border-t border-line pt-4">
        <p className="mb-2 text-sm">Probá si es el modelo correcto</p>
        <p className="mb-3 text-xs text-muted">
          {setup.remote
            ? 'Apuntá el Broadlink al aire y mandá un código. Si no responde, volvé atrás y probá otro código de la misma marca.'
            : 'Elegí primero el Broadlink para poder probar.'}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" icon="mdi:snowflake" disabled={!setup.remote || !testCode} loading={sending === 'on'} onClick={() => void send('on', testCode)}>
            Encender en {HVAC_LABELS[testMode ?? '']?.toLowerCase() ?? testMode} a {testTemp}°
          </Button>
          <Button type="button" size="sm" icon="mdi:power" disabled={!setup.remote || !offCode} loading={sending === 'off'} onClick={() => void send('off', offCode)}>
            Apagar
          </Button>
        </div>
      </div>
    </div>
  );
}

function Chips({ options, selected, labels, onChange }: { options: string[]; selected: string[]; labels: (v: string) => string; onChange: (v: string[]) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => {
        const on = selected.includes(o);
        return (
          <button
            key={o}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on ? selected.filter((x) => x !== o) : options.filter((x) => x === o || selected.includes(x)))}
            className={cx('inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition', on ? 'border-accent bg-accent/12 text-fg' : 'border-line bg-surface-2 text-muted hover:text-fg')}
          >
            {on && <Icon name="mdi:check" size={16} />}
            {labels(o)}
          </button>
        );
      })}
    </div>
  );
}

function Options({ setup, set }: { setup: IrSetup; set: (p: Partial<IrSetup>) => void }) {
  const file = setup.file!;
  const modes = file.operationModes.filter((m) => file.commands[m] != null);
  const fans = file.fanModes ?? [];
  const swings = file.swingModes ?? [];
  const size = useMemo(() => JSON.stringify(trimCommands(file, setup)).length, [file, setup]);
  const controlled = setup.swing === SWING_CONTROL;

  return (
    <div className="space-y-5 rounded-2xl border border-line p-4">
      <div>
        <FieldLabel help="Los que no elijas no aparecen como opción.">Modos</FieldLabel>
        <Chips options={modes} selected={setup.modes} labels={(m) => HVAC_LABELS[m] ?? m} onChange={(v) => set({ modes: v })} />
      </div>
      {fans.length > 0 && (
        <div>
          <FieldLabel>Velocidades del ventilador</FieldLabel>
          <Chips options={fans} selected={setup.fans} labels={(f) => modeLabel(FAN_MODE_LABELS, f)} onChange={(v) => set({ fans: v.length ? v : setup.fans })} />
        </div>
      )}
      {swings.length > 0 && (
        <div className="space-y-2">
          <FieldLabel help="Controlarla desde la app multiplica la cantidad de códigos a guardar.">Oscilación</FieldLabel>
          <Segmented
            value={controlled ? 'control' : 'fixed'}
            onChange={(v) => set({ swing: v === 'control' ? SWING_CONTROL : (swings.find((s) => /^(off|auto)$/i.test(s)) ?? swings[0]) })}
            options={[
              { value: 'control', label: 'Elegirla desde la app' },
              { value: 'fixed', label: 'Dejarla fija' },
            ]}
          />
          {!controlled && (
            <select className="field" value={setup.swing ?? ''} onChange={(e) => set({ swing: e.target.value })} aria-label="Oscilación fija">
              {swings.map((s) => (
                <option key={s} value={s}>
                  Siempre: {modeLabel(SWING_MODE_LABELS, s)}
                </option>
              ))}
            </select>
          )}
        </div>
      )}
      {!setup.learned && <p className={cx('flex items-center gap-2 text-xs', size > SIZE_WARN ? 'text-amber-400' : 'text-faint')}>
        <Icon name={size > SIZE_WARN ? 'mdi:alert-outline' : 'mdi:database-outline'} size={16} />
        Se guardan unos {kb(size)} de códigos en una automatización de Home Assistant.
        {size > SIZE_WARN && ' Es bastante: si podés, sacá modos o velocidades que no uses, o dejá la oscilación fija.'}
      </p>}
    </div>
  );
}

function SensorSelect({ label, help, deviceClass, value, onChange }: { label: string; help: string; deviceClass: string; value: string | null; onChange: (v: string | null) => void }) {
  const entities = useHa((s) => s.entities);
  const options = useMemo(
    () =>
      Object.values(entities)
        .filter((e) => domainOf(e.entity_id) === 'sensor' && e.attributes.device_class === deviceClass)
        .map((e) => ({ id: e.entity_id, name: String(e.attributes.friendly_name ?? e.entity_id) }))
        .sort((a, b) => a.name.localeCompare(b.name, 'es')),
    [entities, deviceClass],
  );
  return (
    <div>
      <FieldLabel help={help}>{label}</FieldLabel>
      <select className="field" value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
        <option value="">Ninguno</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
    </div>
  );
}
