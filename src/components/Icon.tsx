import { useEffect, useState } from 'react';
import { CUSTOM_ICONS } from '../lib/customIcons';

type IconModule = Record<string, string>;

let mdi: IconModule | null = null;
let loading: Promise<IconModule> | null = null;

/** Carga perezosa del set completo de Material Design Icons (el mismo que usa Home Assistant). */
export function loadIcons(): Promise<IconModule> {
  loading ??= import('@mdi/js').then((m) => (mdi = m as unknown as IconModule));
  return loading;
}

export function useIconModule(): IconModule | null {
  const [mod, setMod] = useState(mdi);
  useEffect(() => {
    if (!mod) void loadIcons().then(setMod);
  }, [mod]);
  return mod;
}

/** 'mdi:lightbulb-on-outline' → 'mdiLightbulbOnOutline' */
export function iconKey(name: string): string {
  const raw = name.replace(/^(mdi|hass):/, '');
  return 'mdi' + raw.split('-').map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join('');
}

export function iconExists(mod: IconModule | null, name: string): boolean {
  if (name in CUSTOM_ICONS) return true;
  return !!mod && /^(mdi|hass):[a-z0-9-]+$/.test(name) && iconKey(name) in mod;
}

interface IconProps {
  name: string;
  size?: number;
  className?: string;
}

export function Icon({ name, size = 24, className }: IconProps) {
  const mod = useIconModule();
  const custom = CUSTOM_ICONS[name];
  const path = custom ? custom.path : mod ? (mod[iconKey(name)] ?? mod.mdiHelpCircleOutline) : '';
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} className={className} aria-hidden="true" focusable="false">
      <path d={path} fill="currentColor" fillRule={custom?.evenodd ? 'evenodd' : undefined} />
    </svg>
  );
}
