# Consus Home

Una interfaz alternativa para **Home Assistant**, pensada para que controlar la casa y **crear entidades** sea simple.

- **Inicio**: resumen (luces encendidas con "Apagar todas", temperatura promedio, aberturas abiertas, qué se está reproduciendo), escenas a un toque, filtro por habitación, favoritos y tarjetas agrupadas por habitación.
- **Tarjetas**: tocá para la acción principal (encender, abrir, activar…). Para abrir el detalle mantené presionado, hacé clic derecho o tocá `⋯`.
- **Detalle**: controles a medida para luces (brillo, temperatura y color), clima, persianas, multimedia, cerraduras (piden confirmación para abrir), ventiladores, helpers y sensores con historial. Desde la pestaña **Ajustes** cambiás el nombre, el ícono y la habitación, o eliminás la entidad.
- **Crear**: un asistente con vista previa en vivo para
  - interruptor, botón, número, lista de opciones, texto, fecha/hora, contador y temporizador (helpers);
  - sensor calculado y condición sí/no (templates, con el resultado de la fórmula en vivo);
  - grupos de luces, enchufes, persianas, ventiladores o sensores.
- **Automatizaciones**: editor visual en tres bloques (*Cuando… / Solo si… / Entonces…*) que combina cualquier cantidad de entidades. Cada paso se lee como una frase en español y hay un resumen de toda la automatización. Incluye recetas que se completan solas con tus dispositivos, vista YAML, "Probar ahora" y la opción de activar o desactivar cada una. Las automatizaciones hechas en Home Assistant se pueden editar acá: lo que el editor no entiende se conserva tal cual.
- **Paneles**: alta, edición y baja de dashboards de Home Assistant (Lovelace). Se ven todos los paneles de HA, incluidos los de YAML en modo lectura. El modo edición permite manejar vistas, secciones y tarjetas (dispositivos, lista, vistazo, título, texto con plantillas, gráfico e indicador). Los cambios se guardan en Home Assistant, así que también se ven allá. Un panel nuevo puede arrancar con una sección por habitación.
- **Spotify** (POC): tus playlists, playlists y canciones escuchadas recientemente, y un reproductor para pausar, reanudar, saltar, elegir dispositivo y reproducir playlists o canciones. Habla directo con la Web API de Spotify (no pasa por Home Assistant).
- **Entidades**: búsqueda y filtros por tipo, por habitación o por "Creadas por mí".
- Tema oscuro, claro o el del sistema. Funciona bien en el celular y en la compu.

## Uso

```bash
npm install
npm run dev        # http://localhost:5180
```

Para entrar, poné la URL de Home Assistant y un **token de larga duración**. Se crea en *Perfil → Seguridad → Tokens de acceso de larga duración*.
Si querés probar sin Home Assistant, usá **"Probar con una casa de demostración"**.

### CORS (para sensores calculados, grupos, escenas y automatizaciones)

Casi todo va por WebSocket. Los sensores calculados, los grupos, las escenas y el guardado de automatizaciones usan la API REST de Home Assistant, y para eso Home Assistant tiene que permitir el origen de la app. Tenés dos opciones:

1. Agregarlo en `configuration.yaml` y reiniciar:
   ```yaml
   http:
     cors_allowed_origins:
       - http://localhost:5180
   ```
2. O usar el proxy del dev server: copiá `.env.example` a `.env.local`, definí `HA_URL` y en el login poné `http://localhost:5180` como dirección.

> Si la app se sirve por HTTPS, Home Assistant también tiene que estar en HTTPS, porque el navegador bloquea el contenido mixto.

### Spotify

1. Creá una app en [developer.spotify.com/dashboard](https://developer.spotify.com/dashboard) con **Web API**.
2. Agregá como **Redirect URI** `http://127.0.0.1:5180/spotify-callback` (Spotify no acepta `localhost`; por eso el dev server escucha en 127.0.0.1 y la app hay que abrirla con esa dirección).
3. Si la app está en el plan Personal, sumá tu cuenta en **User Management**.
4. Pegá el **Client ID** en la sección Spotify (o definí `VITE_SPOTIFY_CLIENT_ID` en `.env.local`) y tocá *Conectar con Spotify*.

El login usa PKCE, así que no hace falta el client secret ni un backend. Controlar la reproducción requiere Spotify Premium y un dispositivo con Spotify abierto.

## Deploy con Docker

```bash
echo "HA_URL=http://192.168.1.10:8123" > .env   # IP de Home Assistant vista desde el server
npm run deploy:docker   # = docker compose up -d --build --remove-orphans
```

Queda en `http://<ip-del-server>:8125`, accesible desde la red local. nginx sirve la app y hace de proxy de `/api` (REST y WebSocket) hacia `HA_URL`, así que en el login se usa la misma dirección de la app y no hace falta configurar CORS. Usá la IP de Home Assistant: `homeassistant.local` (mDNS) normalmente no resuelve dentro de un contenedor.

Para desplegar desde tu máquina: `npm run deploy:remote -- <password-ssh>` (o `SSH_PASSWORD=… npm run deploy:remote`). Se conecta por SSH a `consus@192.168.1.38`, hace `git pull` en `~/Projects/consus-ha` y corre `npm run deploy:docker`. Se puede cambiar con `DEPLOY_HOST`, `DEPLOY_PORT`, `DEPLOY_USER` y `DEPLOY_DIR`. Despliega lo que está pusheado en `master`.

Opcional: `VITE_SPOTIFY_CLIENT_ID` en el mismo `.env` lo deja embebido en el build.

### HTTPS (para instalar la app y para Spotify)

Los navegadores solo permiten instalar la app (PWA) y usar el login de Spotify por `https://`. El compose trae un Caddy opcional que pone HTTPS delante de la app. Agregá al `.env` del server:

```bash
COMPOSE_PROFILES=https
SITE_ADDRESS=192.168.1.38   # IP (o nombre) con la que entrás a la app
# HTTPS_PORT=8443           # puerto publicado (por defecto 8443)
```

y volvé a desplegar. La app queda en `https://192.168.1.38:8443` (y sigue también en `http://…:8125`).

Caddy crea su propia autoridad certificante, así que **cada equipo tiene que confiar en ella una sola vez**:

1. Abrí `https://192.168.1.38:8443/consus-ca.crt` (aceptá la advertencia esa única vez) y descargá el certificado.
2. Instalalo como certificado raíz de confianza:
   - **iPhone/iPad**: abrí el archivo → *Ajustes → Perfil descargado → Instalar*, y después *Ajustes → General → Información → Ajustes de confianza de certificados* → activalo.
   - **Android**: *Ajustes → Seguridad → Más ajustes → Cifrado y credenciales → Instalar un certificado → Certificado de CA*.
   - **Windows**: doble clic → *Instalar certificado → Equipo local → Entidades de certificación raíz de confianza*.
   - **macOS**: doble clic → Acceso a Llaveros → en el certificado, *Confiar → Siempre*.
3. Recargá: el candado queda sin advertencias y en *Ajustes → App en tu dispositivo* aparece **Instalar app** (en iPhone: Compartir → Agregar a inicio).

El certificado raíz vive en el volumen `caddy-data`: no lo borres (`docker compose down -v`) o vas a tener que reinstalarlo en todos los equipos.

**Con un dominio público** que apunte al server y el puerto 443 abierto hacia internet, poné `SITE_ADDRESS=casa.tudominio.com`, `HTTPS_PORT=443` y `CADDY_TLS=<tu-email>`: Caddy saca un certificado de Let's Encrypt solo y no hay que instalar nada en los equipos.

En el login de la app usá la misma dirección HTTPS. Para Spotify registrá `https://192.168.1.38:8443/spotify-callback` (o la de tu dominio) como Redirect URI.

> **Spotify por la red local**: Spotify solo acepta redirect URIs HTTPS (o 127.0.0.1), y el navegador no habilita el cifrado que usa el login (PKCE) en `http://192.168.x.x`. Para usar Spotify desde otros equipos activá el HTTPS de arriba y registrá la dirección `https://…/spotify-callback`. El resto de la app funciona por HTTP sin problema.

## Estructura

```
src/
  ha/            capa de Home Assistant
    types.ts       interfaz HaClient (común al cliente real y al demo)
    realClient.ts  WebSocket (home-assistant-js-websocket) + REST
    demoClient.ts  casa simulada en memoria
    domains.ts     íconos, colores, estado activo y acción principal por dominio
    creatables.ts  tipos de entidad que se pueden crear (campos, validación, preview, payload)
    automation.ts  modelo del editor de automatizaciones: HA ⇄ borrador, frases, recetas, YAML
    lovelace.ts    dashboards: tipos, secciones, catálogo de tarjetas, panel por habitaciones
  spotify/       auth.ts (PKCE + tokens), api.ts (Web API), store.ts (estado del reproductor)
  components/    Tile, EntitySheet, controls/, automation/, lovelace/, IconPicker, AreaSelect, EntityPicker, ui
  pages/         Home, Dashboards, DashboardView, Automations, AutomationEditor, Entities, Create, Settings, Spotify, Login
  store.ts       estado global (zustand)
```

**Agregar un tipo de entidad nuevo** = sumar un objeto a `CREATABLES` en `src/ha/creatables.ts`. El formulario, la validación y la vista previa se generan a partir de esa definición.

> Las automatizaciones se guardan con el formato actual de Home Assistant (`triggers` / `conditions` / `actions`), que requiere HA 2024.10 o posterior. Administrar paneles requiere un usuario administrador.

## Scripts

- `npm run build`: chequeo de tipos y build de producción en `dist/`
- `npm run check-icons`: verifica que todos los íconos `mdi:` usados existan
