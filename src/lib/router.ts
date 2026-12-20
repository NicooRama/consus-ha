import { useSyncExternalStore } from 'react';

/** Router mínimo basado en el hash (#/ruta): funciona servido desde cualquier lugar, incluso como panel de HA. */
const subscribe = (cb: () => void) => {
  window.addEventListener('hashchange', cb);
  return () => window.removeEventListener('hashchange', cb);
};
const getPath = () => window.location.hash.replace(/^#/, '') || '/';

export function useRoute(): string {
  return useSyncExternalStore(subscribe, getPath);
}

export function navigate(path: string) {
  if (getPath() !== path) window.location.hash = path;
  window.scrollTo({ top: 0 });
}
