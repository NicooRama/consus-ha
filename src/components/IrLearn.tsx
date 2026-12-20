import { useEffect, useMemo, useRef, useState } from 'react';
import { learnIrCode, sendData, type IrCodeFile } from '../ha/irClimate';
import { errorMessage } from '../ha/realClient';
import { FAN_MODE_LABELS, HVAC_LABELS, modeLabel } from '../lib/format';
import { useHa } from '../store';
import { Icon } from './Icon';
import { Button, cx, FieldLabel, Segmented, Spinner } from './ui';

const MODES = ['cool', 'heat', 'dry', 'fan_only', 'heat_cool'];
const FANS = ['auto', 'low', 'mid', 'high'];

interface Step {
  name: string;
  path: string[];
  mode: string;
  fan?: string;
  temp?: number;
}

type Status = 'ok' | 'fail' | 'skip';

function buildSteps(modes: string[], fans: string[], min: number, max: number, step: number): Step[] {
  const out: Step[] = [{ name: 'off', path: ['off'], mode: 'off' }];
  // Con una sola velocidad no hace falta guardar ese nivel (ni crear el ayudante del ventilador).
  const fanLevel = (fan: string) => (fans.length > 1 ? [fan] : []);
  for (const mode of modes) {
    for (const fan of fans) {
      if (mode === 'fan_only') {
        out.push({ name: `${mode}_${fan}`, path: [mode, ...fanLevel(fan)], mode, fan });
        continue;
      }
      for (let t = min; t <= max + 1e-9; t += step) {
        const tk = Number.isInteger(t) ? String(t) : t.toFixed(1);
        out.push({ name: `${mode}_${fan}_${tk.replace('.', '_')}`, path: [mode, ...fanLevel(fan), tk], mode, fan, temp: Number(tk) });
      }
    }
  }
  return out;
}

const stepLabel = (s: Step) =>
  s.mode === 'off' ? 'Apagado' : [HVAC_LABELS[s.mode] ?? s.mode, s.fan && `ventilador ${modeLabel(FAN_MODE_LABELS, s.fan).toLowerCase()}`, s.temp != null && `${s.temp}°`].filter(Boolean).join(' · ');

function setPath(tree: Record<string, unknown>, path: string[], value: string) {
  let node = tree;
  for (const k of path.slice(0, -1)) node = (node[k] ??= {}) as Record<string, unknown>;
  node[path.at(-1)!] = value;
}

/**
 * Aprende los códigos del control propio con remote.learn_command. Los códigos quedan guardados en el
 * Broadlink de Home Assistant (bajo un "device" propio) y se mandan por nombre.
 */
export function IrLearn({ remote, onDone }: { remote: string | null; onDone: (file: IrCodeFile, device: string) => void }) {
  const client = useHa((s) => s.client);
  const toast = useHa((s) => s.toast);
  const [modes, setModes] = useState(['cool', 'heat']);
  const [fans, setFans] = useState(['auto']);
  const [min, setMin] = useState(18);
  const [max, setMax] = useState(28);
  const [step, setStep] = useState<'1' | '0.5'>('1');
  const [device] = useState(() => `consus_aire_${Date.now().toString(36)}`);
  const [steps, setSteps] = useState<Step[] | null>(null);
  const [status, setStatus] = useState<Record<string, Status>>({});
  const [current, setCurrent] = useState(0);
  const [learning, setLearning] = useState(false);
  const [auto, setAuto] = useState(true);
  const stop = useRef(false);

  const plan = useMemo(() => buildSteps(modes, fans, min, Math.max(min, max), Number(step)), [modes, fans, min, max, step]);

  useEffect(() => () => void (stop.current = true), []);

  const learnOne = async (s: Step): Promise<boolean> => {
    if (!client || !remote) return false;
    return learnIrCode(client, remote, device, s.name);
  };

  const run = async (from: number) => {
    if (!steps) return;
    setLearning(true);
    stop.current = false;
    let i = from;
    try {
      while (i < steps.length && !stop.current) {
        setCurrent(i);
        const name = steps[i].name;
        const ok = await learnOne(steps[i]);
        setStatus((prev) => ({ ...prev, [name]: ok ? 'ok' : 'fail' }));
        if (!ok) {
          toast('No llegó ningún código. Apuntá el control al Broadlink, de cerca, y reintentá.', 'error');
          break;
        }
        i++;
        if (!auto) break;
      }
      setCurrent(Math.min(i, steps.length - 1));
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setLearning(false);
    }
  };

  const test = async (s: Step) => {
    if (!client || !remote) return;
    try {
      await client.callService('remote', 'send_command', sendData(s.name, { device }), { entity_id: remote });
      toast(`Se mandó "${stepLabel(s)}". ¿Respondió el aire?`, 'success');
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  };

  const finish = () => {
    if (!steps) return;
    const commands: Record<string, unknown> = {};
    for (const s of steps) if (status[s.name] === 'ok') setPath(commands, s.path, s.name);
    const learnedModes = modes.filter((m) => commands[m]);
    onDone(
      {
        manufacturer: 'Mi control',
        supportedModels: ['Códigos aprendidos'],
        supportedController: 'Broadlink',
        minTemperature: min,
        maxTemperature: Math.max(min, max),
        precision: Number(step),
        operationModes: learnedModes,
        fanModes: fans.length > 1 ? fans : [],
        commands,
      },
      device,
    );
  };

  const learnedCount = steps ? steps.filter((s) => status[s.name] === 'ok').length : 0;
  const canFinish = !!steps && status.off === 'ok' && modes.some((m) => steps.some((s) => s.mode === m && status[s.name] === 'ok'));

  if (!steps) {
    return (
      <div className="space-y-5 rounded-2xl border border-line p-4">
        <p className="text-sm text-muted">
          El Broadlink va a copiar los códigos de tu control, uno por cada combinación. Elegí solo lo que realmente usás: cada combinación es un botón que vas a tener que apretar.
        </p>
        <div>
          <FieldLabel>Modos</FieldLabel>
          <ChipSet options={MODES} value={modes} label={(m) => HVAC_LABELS[m] ?? m} onChange={setModes} />
        </div>
        <div>
          <FieldLabel help="Si no te importa la velocidad, dejá solo Auto.">Velocidades del ventilador</FieldLabel>
          <ChipSet options={FANS} value={fans} label={(f) => modeLabel(FAN_MODE_LABELS, f)} onChange={(v) => setFans(v.length ? v : fans)} />
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <FieldLabel htmlFor="ir-min">Desde</FieldLabel>
            <input id="ir-min" type="number" className="field" value={min} min={10} max={32} onChange={(e) => setMin(Number(e.target.value))} />
          </div>
          <div>
            <FieldLabel htmlFor="ir-max">Hasta</FieldLabel>
            <input id="ir-max" type="number" className="field" value={max} min={10} max={32} onChange={(e) => setMax(Number(e.target.value))} />
          </div>
          <div>
            <FieldLabel>De a</FieldLabel>
            <Segmented value={step} onChange={setStep} options={[{ value: '1', label: '1°' }, { value: '0.5', label: '0,5°' }]} />
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-surface-2 px-4 py-3">
          <p className="text-sm">
            Vas a aprender <b>{plan.length}</b> códigos{plan.length > 60 && <span className="text-amber-400"> (son muchos: sacá modos o velocidades)</span>}.
          </p>
          <Button type="button" variant="primary" icon="mdi:remote" disabled={!remote || modes.length === 0} onClick={() => setSteps(plan)}>
            Empezar
          </Button>
        </div>
        {!remote && <p className="text-xs text-amber-400">Elegí primero el Broadlink.</p>}
      </div>
    );
  }

  const s = steps[current];
  const prev = steps[current - 1];
  const sameRun = prev && prev.mode === s.mode && prev.fan === s.fan && s.temp != null && prev.temp != null;

  return (
    <div className="space-y-4 rounded-2xl border border-line p-4">
      <div className="flex items-center justify-between gap-3 text-sm">
        <span className="text-muted">
          {learnedCount} de {steps.length} aprendidos
        </span>
        <label className="flex items-center gap-2 text-xs text-muted">
          <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} />
          Seguir solo con el siguiente
        </label>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-surface-3">
        <div className="h-full bg-accent transition-all" style={{ width: `${(learnedCount / steps.length) * 100}%` }} />
      </div>

      <div className={cx('rounded-2xl p-5 text-center', learning ? 'bg-accent/12' : 'bg-surface-2')}>
        <p className="text-xs uppercase tracking-wide text-muted">Paso {current + 1}</p>
        <p className="mt-1 text-2xl font-semibold">{stepLabel(s)}</p>
        <p className="mx-auto mt-2 max-w-md text-sm text-muted">
          {s.mode === 'off'
            ? 'Apuntá el control al Broadlink y apretá el botón de apagar.'
            : sameRun
              ? `Apretá + una vez en el control (de ${prev.temp}° a ${s.temp}°).`
              : `Poné el control en ${stepLabel(s).toLowerCase()}: cambiá el modo, la velocidad y la temperatura hasta que la pantalla del control lo muestre. El último botón que aprietes es el que se aprende.`}
        </p>
        {learning && (
          <p className="mt-3 flex items-center justify-center gap-2 text-sm font-medium text-accent">
            <Spinner size={16} /> Escuchando… apretá el botón ahora
          </p>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {learning ? (
          <Button type="button" icon="mdi:pause" onClick={() => (stop.current = true)}>
            Pausar después de este
          </Button>
        ) : (
          <>
            <Button type="button" variant="primary" icon="mdi:record-circle-outline" onClick={() => void run(current)}>
              {status[s.name] === 'fail' ? 'Reintentar' : status[s.name] === 'ok' ? 'Volver a aprender' : 'Aprender'}
            </Button>
            {status[s.name] === 'ok' && (
              <Button type="button" icon="mdi:play" onClick={() => void test(s)}>
                Probar
              </Button>
            )}
            {current < steps.length - 1 && (
              <Button
                type="button"
                variant="ghost"
                icon="mdi:skip-next"
                onClick={() => {
                  if (!status[s.name]) setStatus((p) => ({ ...p, [s.name]: 'skip' }));
                  setCurrent(current + 1);
                }}
              >
                Saltar
              </Button>
            )}
          </>
        )}
        <span className="flex-1" />
        <Button type="button" variant={learnedCount === steps.length ? 'primary' : 'secondary'} icon="mdi:check" disabled={!canFinish || learning} onClick={finish}>
          Usar lo aprendido
        </Button>
      </div>
      {!canFinish && <p className="text-xs text-faint">Para terminar hace falta el apagado y al menos un código de algún modo.</p>}

      <details className="text-sm">
        <summary className="cursor-pointer text-muted">Ver todos los pasos</summary>
        <ul className="mt-2 max-h-56 space-y-0.5 overflow-y-auto">
          {steps.map((st, i) => (
            <li key={st.name}>
              <button type="button" disabled={learning} onClick={() => setCurrent(i)} className={cx('flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left hover:bg-surface-2', i === current && 'bg-surface-2')}>
                <Icon
                  name={status[st.name] === 'ok' ? 'mdi:check-circle' : status[st.name] === 'fail' ? 'mdi:alert-circle' : status[st.name] === 'skip' ? 'mdi:skip-next-circle-outline' : 'mdi:circle-outline'}
                  size={16}
                  className={status[st.name] === 'ok' ? 'text-emerald-400' : status[st.name] === 'fail' ? 'text-danger' : 'text-faint'}
                />
                {stepLabel(st)}
              </button>
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}

function ChipSet({ options, value, label, onChange }: { options: string[]; value: string[]; label: (v: string) => string; onChange: (v: string[]) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => {
        const on = value.includes(o);
        return (
          <button
            key={o}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on ? value.filter((x) => x !== o) : options.filter((x) => x === o || value.includes(x)))}
            className={cx('inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition', on ? 'border-accent bg-accent/12 text-fg' : 'border-line bg-surface-2 text-muted hover:text-fg')}
          >
            {on && <Icon name="mdi:check" size={16} />}
            {label(o)}
          </button>
        );
      })}
    </div>
  );
}
