/* eslint-disable @typescript-eslint/no-explicit-any */
/** Utilidades de color para luces (Home Assistant usa rgb_color [r,g,b] y hs_color [h 0-360, s 0-100]). */

export type Rgb = [number, number, number];

export function hsToRgb(h: number, s: number): Rgb {
  const sat = s / 100;
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return Math.round(255 * (1 - sat * Math.max(0, Math.min(k, 4 - k, 1))));
  };
  return [f(5), f(3), f(1)];
}

export function rgbToHs([r, g, b]: Rgb): [number, number] {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
  }
  h = Math.round(h * 60);
  if (h < 0) h += 360;
  return [h, max ? Math.round((d / max) * 100) : 0];
}

export const rgbToHex = (rgb: Rgb) => `#${rgb.map((c) => Math.round(c).toString(16).padStart(2, '0')).join('')}`;

export function hexToRgb(hex: string): Rgb {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function isRgb(v: unknown): v is Rgb {
  return Array.isArray(v) && v.length === 3 && v.every((c) => typeof c === 'number');
}

export const sameRgb = (a: Rgb, b: Rgb) => a.every((c, i) => Math.abs(c - b[i]) <= 2);

export const COLOR_SWATCHES: Array<{ name: string; rgb: Rgb }> = [
  { name: 'Rojo', rgb: [255, 0, 0] },
  { name: 'Naranja', rgb: [255, 120, 0] },
  { name: 'Amarillo', rgb: [255, 210, 0] },
  { name: 'Verde', rgb: [0, 255, 60] },
  { name: 'Cian', rgb: [0, 220, 255] },
  { name: 'Azul', rgb: [0, 60, 255] },
  { name: 'Violeta', rgb: [140, 0, 255] },
  { name: 'Rosa', rgb: [255, 0, 150] },
  { name: 'Blanco', rgb: [255, 255, 255] },
];

/** Nombre del color si coincide con uno de los predefinidos ("rojo"), o null. */
export function colorName(rgb: Rgb): string | null {
  return COLOR_SWATCHES.find((s) => sameRgb(s.rgb, rgb))?.name ?? null;
}

export const COLOR_MODES = ['hs', 'rgb', 'rgbw', 'rgbww', 'xy'];

/** La luz (o grupo de luces) admite color. */
export const supportsColor = (attrs: Record<string, unknown>) =>
  ((attrs.supported_color_modes as string[] | undefined) ?? []).some((m) => COLOR_MODES.includes(m));

/** Color aproximado de un blanco de cierta temperatura (algoritmo de Tanner Helland). */
export function kelvinToRgb(kelvin: number): Rgb {
  const t = kelvin / 100;
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  const r = t <= 66 ? 255 : 329.698727446 * Math.pow(t - 60, -0.1332047592);
  const g = t <= 66 ? 99.4708025861 * Math.log(t) - 161.1195681661 : 288.1221695283 * Math.pow(t - 60, -0.0755148492);
  const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  return [clamp(r), clamp(g), clamp(b)];
}

/** Color "favorito" de una luz, en el formato de Home Assistant (options.light.favorite_colors). */
export type LightColor =
  | { hs_color: [number, number] }
  | { rgb_color: Rgb }
  | { color_temp_kelvin: number }
  | { xy_color: [number, number] }
  | { rgbw_color: [number, number, number, number] }
  | { rgbww_color: [number, number, number, number, number] };

/** Color a mostrar en la muestra de un favorito. */
export function lightColorCss(c: LightColor): string {
  if ('rgb_color' in c) return rgbToHex(c.rgb_color);
  if ('hs_color' in c) return rgbToHex(hsToRgb(c.hs_color[0], c.hs_color[1]));
  if ('color_temp_kelvin' in c) return rgbToHex(kelvinToRgb(c.color_temp_kelvin));
  if ('rgbw_color' in c) return rgbToHex(c.rgbw_color.slice(0, 3) as Rgb);
  if ('rgbww_color' in c) return rgbToHex(c.rgbww_color.slice(0, 3) as Rgb);
  if ('xy_color' in c) return rgbToHex(xyToRgb(c.xy_color));
  return '#ffffff';
}

function xyToRgb([x, y]: [number, number]): Rgb {
  const z = 1 - x - y;
  const Y = 1;
  const X = (Y / y) * x;
  const Z = (Y / y) * z;
  let r = X * 1.656492 - Y * 0.354851 - Z * 0.255038;
  let g = -X * 0.707196 + Y * 1.655397 + Z * 0.036152;
  let b = X * 0.051713 - Y * 0.121364 + Z * 1.01153;
  const max = Math.max(r, g, b, 1e-6);
  [r, g, b] = [r / max, g / max, b / max].map((v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055));
  return [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v * 255)))) as Rgb;
}

/** Favoritos por defecto cuando el usuario no eligió ninguno (como hace Home Assistant). */
export function defaultFavoriteColors(attrs: Record<string, any>): LightColor[] {
  const modes: string[] = attrs.supported_color_modes ?? [];
  const color = modes.some((m) => COLOR_MODES.includes(m));
  const out: LightColor[] = [];
  if (modes.includes('color_temp')) {
    const min = Number(attrs.min_color_temp_kelvin ?? 2000);
    const max = Number(attrs.max_color_temp_kelvin ?? 6500);
    const n = color ? 3 : 5;
    for (let i = 0; i < n; i++) out.push({ color_temp_kelvin: Math.round(min + ((max - min) * i) / (n - 1)) });
  }
  if (color) out.push({ hs_color: [0, 100] }, { hs_color: [30, 100] }, { hs_color: [120, 100] }, { hs_color: [240, 100] }, { hs_color: [300, 100] });
  return out;
}
