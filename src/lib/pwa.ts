import { useSyncExternalStore } from 'react';

/** Evento de Chrome/Edge/Android para mostrar el diálogo de instalación cuando queramos. */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferred: BeforeInstallPromptEvent | null = null;
let installed = false;
/** El service worker no se pudo registrar (casi siempre: certificado HTTPS en el que el navegador no confía). */
let swFailed = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

const standaloneQuery = typeof matchMedia === 'function' ? matchMedia('(display-mode: standalone)') : null;
const isStandalone = () => !!standaloneQuery?.matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // la instalación se ofrece desde Ajustes
    deferred = e as BeforeInstallPromptEvent;
    emit();
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    installed = true;
    emit();
  });
  standaloneQuery?.addEventListener('change', emit);
}

/** Registra el service worker (solo en el build: en desarrollo cachearía el código de Vite). */
export function registerServiceWorker() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator) || !window.isSecureContext) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((err) => {
      console.warn('No se pudo registrar el service worker', err);
      swFailed = true;
      emit();
    });
  });
}

export type InstallState =
  | { kind: 'installed' }
  | { kind: 'available'; install: () => Promise<boolean> }
  | { kind: 'ios' }
  | { kind: 'insecure' }
  | { kind: 'untrusted' }
  | { kind: 'manual' };

let cached: InstallState | null = null;
let cachedKey = '';

function snapshot(): InstallState {
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const kind: InstallState['kind'] = installed || isStandalone()
    ? 'installed'
    : deferred
      ? 'available'
      : swFailed
        ? 'untrusted'
        : ios
          ? 'ios'
          : !window.isSecureContext
            ? 'insecure'
            : 'manual';
  if (cached && cachedKey === kind) return cached;
  cachedKey = kind;
  cached = kind === 'available'
    ? {
        kind,
        install: async () => {
          const ev = deferred;
          if (!ev) return false;
          await ev.prompt();
          const { outcome } = await ev.userChoice;
          deferred = null;
          emit();
          return outcome === 'accepted';
        },
      }
    : { kind } as InstallState;
  return cached;
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function useInstallState(): InstallState {
  return useSyncExternalStore(subscribe, snapshot);
}
