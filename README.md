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
- **Entidades**: búsqueda y filtros por tipo, por habitación o por "Creadas por mí".
- Tema oscuro, claro o el del sistema. Funciona bien en el celular y en la compu.

## Uso

```bash
npm install
npm run dev        # http://localhost:5180
```

Para entrar, poné la URL de Home Assistant y un **token de larga duración**. Se crea en *Perfil → Seguridad → Tokens de acceso de larga duración*.
Si querés probar sin Home Assistant, usá **"Probar con una casa de demostración"**.

### CORS (para sensores calculados, grupos y automatizaciones)

Casi todo va por WebSocket. Los sensores calculados, los grupos y el guardado de automatizaciones usan la API REST de Home Assistant, y para eso Home Assistant tiene que permitir el origen de la app. Tenés dos opciones:

1. Agregarlo en `configuration.yaml` y reiniciar:
   ```yaml
   http:
     cors_allowed_origins:
       - http://localhost:5180
   ```
2. O usar el proxy del dev server: copiá `.env.example` a `.env.local`, definí `HA_URL` y en el login poné `http://localhost:5180` como dirección.

> Si la app se sirve por HTTPS, Home Assistant también tiene que estar en HTTPS, porque el navegador bloquea el contenido mixto.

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
  components/    Tile, EntitySheet, controls/, automation/, lovelace/, IconPicker, AreaSelect, EntityPicker, ui
  pages/         Home, Dashboards, DashboardView, Automations, AutomationEditor, Entities, Create, Settings, Login
  store.ts       estado global (zustand)
```

**Agregar un tipo de entidad nuevo** = sumar un objeto a `CREATABLES` en `src/ha/creatables.ts`. El formulario, la validación y la vista previa se generan a partir de esa definición.

> Las automatizaciones se guardan con el formato actual de Home Assistant (`triggers` / `conditions` / `actions`), que requiere HA 2024.10 o posterior. Administrar paneles requiere un usuario administrador.

## Scripts

- `npm run build`: chequeo de tipos y build de producción en `dist/`
- `npm run check-icons`: verifica que todos los íconos `mdi:` usados existan
