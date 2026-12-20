import { useEffect, useMemo, useState } from 'react';
import { codeFor, codePaths, learnIrCode, sendData } from '../ha/irClimate';
import { errorMessage } from '../ha/realClient';
import type { HassEntity } from '../ha/types';
import { FAN_MODE_LABELS, HVAC_LABELS, modeLabel } from '../lib/format';
import { useHa } from '../store';
import { Icon } from './Icon';
import { Button, cx, Spinner } from './ui';

type Status = 'ok' | 'fail';

const pathLabel = (path: string[]) => {
  const [mode, ...rest] = path;
  if (mode === 'off') return 'Apagado';
  if (mode === 'on') return 'Encender';
  return [HVAC_LABELS[mode] ?? mode, ...rest.map((k) => (/^\d/.test(k) ? `${k}°` : `ventilador ${modeLabel(FAN_MODE_LABELS, k).toLowerCase()}`))].join(' · ');
};

/** Reaprender códigos de un aire aprendido: pisa el código guardado en el Broadlink con el mismo nombre. */
export function IrRelearn({ e }: { e: HassEntity }) {
  const client = useHa((s) => s.client);
  const toast = useHa((s) => s.toast);
  const a = e.attributes;
  const remote: string = a.ir_remote;
  const device: string = a.ir_device;
  const [open, setOpen] = useState(false);
  const [codes, setCodes] = useState<Record<string, unknown> | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [status, setStatus] = useState<Record<string, Status>>({});
  const [filter, setFilter] = useState<string>('all');

  useEffect(() => {
    if (!open || codes || !client) return;
    client
      .getAutomationConfig(a.ir_automation)
      .then((cfg) => {
        const c = (cfg?.variables as { codes?: Record<string, unknown> } | undefined)?.codes;
        if (!c) throw new Error('No se encontraron los códigos de este aire.');
        setCodes(c);
      })
      .catch((err) => setLoadError(errorMessage(err)));
  }, [open, codes, client, a.ir_automation]);

  const items = useMemo(() => (codes ? codePaths(codes) : []), [codes]);
  const modes = useMemo(() => [...new Set(items.map((i) => i.path[0]))], [items]);
  const shown = filter === 'all' ? items : items.filter((i) => i.path[0] === filter);

  const t = Number(a.temperature);
  const currentCode = codes
    ? codeFor(codes, e.state, [a.fan_mode, a.swing_mode, Number.isFinite(t) ? String(t) : undefined].filter(Boolean) as string[])
    : null;
  const current = currentCode ? items.find((i) => i.code === currentCode) : undefined;

  const relearn = async (code: string) => {
    if (!client) return;
    setBusy(code);
    try {
      const ok = await learnIrCode(client, remote, device, code);
      setStatus((p) => ({ ...p, [code]: ok ? 'ok' : 'fail' }));
      toast(ok ? 'Listo, se reemplazó el código. Probalo.' : 'No llegó ningún código. Apuntá el control al Broadlink, de cerca, y reintentá.', ok ? 'success' : 'error');
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(null);
    }
  };

  const test = async (code: string) => {
    if (!client) return;
    try {
      await client.callService('remote', 'send_command', sendData(code, { device }), { entity_id: remote });
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  };

  if (!open) {
    return (
      <Button size="sm" variant="ghost" icon="mdi:remote" onClick={() => setOpen(true)}>
        Reaprender botones
      </Button>
    );
  }

  const Row = ({ code, path, highlight }: { code: string; path: string[]; highlight?: boolean }) => (
    <div className={cx('flex items-center gap-2 rounded-xl px-3 py-2', highlight ? 'bg-accent/12' : 'hover:bg-surface-2')}>
      <Icon
        name={status[code] === 'ok' ? 'mdi:check-circle' : status[code] === 'fail' ? 'mdi:alert-circle' : 'mdi:remote'}
        size={18}
        className={status[code] === 'ok' ? 'text-emerald-400' : status[code] === 'fail' ? 'text-danger' : 'text-faint'}
      />
      <span className="min-w-0 flex-1 truncate text-sm">{pathLabel(path)}</span>
      {busy === code ? (
        <span className="flex items-center gap-2 text-xs font-medium text-accent">
          <Spinner size={14} /> Apretá el botón ahora…
        </span>
      ) : (
        <>
          <Button size="sm" variant="ghost" icon="mdi:play" disabled={!!busy} onClick={() => void test(code)}>
            Probar
          </Button>
          <Button size="sm" icon="mdi:record-circle-outline" disabled={!!busy} onClick={() => void relearn(code)}>
            Reaprender
          </Button>
        </>
      )}
    </div>
  );

  return (
    <div className="space-y-3 rounded-2xl border border-line p-3">
      <div className="flex items-center justify-between gap-2 px-1">
        <p className="text-sm font-medium">Reaprender botones</p>
        <button type="button" onClick={() => setOpen(false)} className="text-muted hover:text-fg" aria-label="Cerrar">
          <Icon name="mdi:close" size={18} />
        </button>
      </div>
      <p className="px-1 text-xs text-muted">
        Tocá «Reaprender», poné el control en ese estado y apretá un botón apuntando al Broadlink (el último que aprietes es el que se guarda). Con «Probar» lo mandás para ver si el aire responde.
      </p>

      {loadError ? (
        <p className="px-1 text-sm text-danger">{loadError}</p>
      ) : !codes ? (
        <p className="flex items-center gap-2 px-1 text-sm text-muted">
          <Spinner size={16} /> Cargando códigos…
        </p>
      ) : (
        <>
          {current && (
            <div>
              <p className="mb-1 px-1 text-xs uppercase tracking-wide text-faint">Lo que el aire tiene ahora</p>
              <Row code={current.code} path={current.path} highlight />
            </div>
          )}
          <div className="flex flex-wrap gap-1.5">
            {['all', ...modes].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setFilter(m)}
                className={cx('rounded-full border px-3 py-1 text-xs transition', filter === m ? 'border-accent bg-accent/12 text-fg' : 'border-line text-muted hover:text-fg')}
              >
                {m === 'all' ? 'Todos' : pathLabel([m])}
              </button>
            ))}
          </div>
          <div className="max-h-72 space-y-0.5 overflow-y-auto">
            {shown.map((i) => (
              <Row key={i.code} code={i.code} path={i.path} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
