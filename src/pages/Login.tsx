import { useState } from 'react';
import { Icon } from '../components/Icon';
import { Button, FieldLabel } from '../components/ui';
import { normalizeUrl } from '../ha/realClient';
import { useHa } from '../store';

export function LoginPage() {
  const status = useHa((s) => s.status);
  const error = useHa((s) => s.error);
  const connect = useHa((s) => s.connect);
  const connectDemo = useHa((s) => s.connectDemo);
  const [url, setUrl] = useState(() => (import.meta.env.DEV ? '' : location.origin));
  const [token, setToken] = useState('');
  const [remember, setRemember] = useState(true);
  const [showToken, setShowToken] = useState(false);
  const connecting = status === 'connecting';
  const profileUrl = url.trim() ? `${normalizeUrl(url)}/profile/security` : null;

  return (
    <div className="relative grid min-h-dvh place-items-center overflow-hidden px-4 py-10">
      <div className="pointer-events-none absolute -top-40 left-1/2 h-[480px] w-[720px] -translate-x-1/2 rounded-full bg-accent/20 blur-[120px]" />
      <div className="relative w-full max-w-md">
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="mb-4 grid h-16 w-16 place-items-center rounded-3xl bg-accent text-accent-fg shadow-[0_16px_40px_-12px_var(--accent)]">
            <Icon name="mdi:home-variant" size={36} />
          </div>
          <h1 className="text-3xl font-semibold tracking-tight">Consus Home</h1>
          <p className="mt-1 text-muted">Tu Home Assistant, más simple.</p>
        </div>

        <form
          className="space-y-5 rounded-[28px] border border-line bg-surface p-6 shadow-2xl"
          onSubmit={(e) => {
            e.preventDefault();
            void connect(url, token, remember);
          }}
        >
          <div>
            <FieldLabel htmlFor="url">Dirección de Home Assistant</FieldLabel>
            <input id="url" className="field" placeholder="http://homeassistant.local:8123" value={url} onChange={(e) => setUrl(e.target.value)} required autoComplete="url" inputMode="url" />
          </div>
          <div>
            <FieldLabel
              htmlFor="token"
              help={
                <>
                  Creálo en{' '}
                  {profileUrl ? (
                    <a href={profileUrl} target="_blank" rel="noreferrer" className="text-accent underline">
                      Perfil → Seguridad → Tokens de acceso de larga duración
                    </a>
                  ) : (
                    'Perfil → Seguridad → Tokens de acceso de larga duración'
                  )}
                  .
                </>
              }
            >
              Token de acceso
            </FieldLabel>
            <div className="relative">
              <input
                id="token"
                className="field !pr-12 font-mono !text-sm"
                type={showToken ? 'text' : 'password'}
                placeholder="eyJhbGciOi…"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                required
                autoComplete="off"
              />
              <button type="button" onClick={() => setShowToken(!showToken)} className="absolute right-2 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-xl text-faint hover:text-fg" aria-label={showToken ? 'Ocultar token' : 'Mostrar token'}>
                <Icon name={showToken ? 'mdi:eye-off-outline' : 'mdi:eye-outline'} size={20} />
              </button>
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm text-muted">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="h-4 w-4 accent-[var(--accent)]" />
            Recordar en este dispositivo
          </label>

          {error && (
            <div role="alert" className="flex gap-2 rounded-2xl bg-danger/10 p-3 text-sm text-danger">
              <Icon name="mdi:alert-circle-outline" size={20} className="shrink-0" />
              {error}
            </div>
          )}

          <Button type="submit" variant="primary" size="lg" className="w-full" loading={connecting}>
            Conectar
          </Button>
        </form>

        <div className="mt-6 text-center">
          <p className="mb-2 text-sm text-muted">¿Solo querés ver cómo funciona?</p>
          <Button variant="ghost" icon="mdi:play-circle-outline" onClick={connectDemo} disabled={connecting}>
            Probar con una casa de demostración
          </Button>
        </div>
      </div>
    </div>
  );
}
