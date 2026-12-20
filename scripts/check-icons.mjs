// Verifica que todos los íconos "mdi:..." usados en el código existan en @mdi/js.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import * as mdi from '@mdi/js';

const key = (n) => 'mdi' + n.replace(/^mdi:/, '').split('-').map((p) => p[0].toUpperCase() + p.slice(1)).join('');
const files = [];
const walk = (d) => readdirSync(d).forEach((f) => { const p = join(d, f); statSync(p).isDirectory() ? walk(p) : /\.tsx?$/.test(f) && files.push(p); });
walk('src');
const missing = new Set();
for (const f of files) for (const [, n] of readFileSync(f, 'utf8').matchAll(/'(mdi:[a-z0-9-]+)'/g)) if (!(key(n) in mdi)) missing.add(`${n}  (${f})`);
if (missing.size) { console.error('Íconos inexistentes:\n' + [...missing].join('\n')); process.exit(1); }
console.log('Todos los íconos existen.');
