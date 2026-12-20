import { useEffect, useId, useState } from 'react';
import type { HistoryPoint } from '../ha/types';
import { formatNumber } from '../lib/format';
import { useHa } from '../store';
import { Segmented, Spinner } from './ui';

/** Gráfico de las últimas horas de un sensor numérico. */
export function History({ entityId, unit, color }: { entityId: string; unit?: string; color: string }) {
  const client = useHa((s) => s.client);
  const [hours, setHours] = useState<'6' | '24' | '72'>('24');
  const [points, setPoints] = useState<HistoryPoint[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!client) return;
    let alive = true;
    setPoints(null);
    setFailed(false);
    client
      .getHistory(entityId, Number(hours))
      .then((p) => alive && setPoints(p))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [client, entityId, hours]);

  return (
    <div className="rounded-2xl border border-line bg-surface-2 p-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <span className="text-sm font-medium">Historial</span>
        <Segmented
          className="!p-0.5 text-xs"
          value={hours}
          onChange={setHours}
          options={[
            { value: '6', label: '6 h' },
            { value: '24', label: '24 h' },
            { value: '72', label: '3 d' },
          ]}
        />
      </div>
      {failed ? (
        <p className="py-8 text-center text-sm text-muted">No se pudo cargar el historial.</p>
      ) : !points ? (
        <div className="grid h-28 place-items-center text-muted">
          <Spinner />
        </div>
      ) : points.length < 2 ? (
        <p className="py-8 text-center text-sm text-muted">Todavía no hay datos suficientes.</p>
      ) : (
        <Chart points={points} unit={unit} color={color} />
      )}
    </div>
  );
}

function Chart({ points, unit, color }: { points: HistoryPoint[]; unit?: string; color: string }) {
  const gid = useId();
  const W = 320;
  const H = 110;
  const values = points.map((p) => p.v);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const t0 = points[0].t;
  const t1 = points[points.length - 1].t;
  const span = max - min || 1;
  const x = (t: number) => ((t - t0) / (t1 - t0 || 1)) * W;
  const y = (v: number) => H - 6 - ((v - min) / span) * (H - 12);
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
  const avg = values.reduce((a, b) => a + b, 0) / values.length;
  const u = unit ? ` ${unit}` : '';

  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-28 w-full overflow-visible" preserveAspectRatio="none" role="img" aria-label={`Mínimo ${formatNumber(min)}${u}, máximo ${formatNumber(max)}${u}`}>
        <defs>
          <linearGradient id={gid} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor={color} stopOpacity="0.35" />
            <stop offset="1" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={`${line} L${W},${H} L0,${H} Z`} fill={`url(#${gid})`} />
        <path d={line} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
      </svg>
      <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs text-muted">
        <div>
          <div className="text-sm font-semibold text-fg tabular-nums">{formatNumber(min)}{u}</div>mín.
        </div>
        <div>
          <div className="text-sm font-semibold text-fg tabular-nums">{formatNumber(avg)}{u}</div>promedio
        </div>
        <div>
          <div className="text-sm font-semibold text-fg tabular-nums">{formatNumber(max)}{u}</div>máx.
        </div>
      </div>
    </div>
  );
}
