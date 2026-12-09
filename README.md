# 180DC Awards 2026 · Arequipa

Plataforma de Talent & Culture para presentar nominaciones, votar, revivir los recuerdos del equipo y proyectar la ceremonia. Usa Vite, JavaScript y un proyecto Supabase independiente.

## Vista previa en tu computadora

1. Instala Node.js 22 LTS o 24 y extrae este ZIP.
2. Abre una terminal en la carpeta que contiene `package.json`.
3. Ejecuta `npm ci` y luego `npm run dev`.
4. Abre la dirección que aparece en la terminal. La demostración ofrece el recorrido de votación con datos simulados y un panel de muestra. El progreso simulado dura en la pestaña. El formulario de acceso se puede inspeccionar y el enlace «Abrir perfil de ejemplo» abre el perfil ilustrativo.
5. Para comprobar la compilación normal, ejecuta `npm run build` y `npm run preview`. Si faltan las variables de Supabase, esta compilación muestra el estado de configuración pendiente. Puedes compilar una demostración con `npm run build:demo`.

## Puesta en marcha de la gala

1. Configura una base nueva y su autenticación siguiendo [CONFIGURAR-SUPABASE.md](CONFIGURAR-SUPABASE.md).
2. Prepara el repositorio y el dominio según [PUBLICAR-EN-VERCEL.md](PUBLICAR-EN-VERCEL.md).
3. Importa el padrón, verifica permisos de fotografías y ensaya en un proyecto independiente. Consulta el [manual de administración](MANUAL-DE-ADMINISTRACION.md) y la [revisión de nominaciones](REVISION-DE-NOMINACIONES.md).
4. Consulta [REPORTE-DE-PRUEBAS.md](REPORTE-DE-PRUEBAS.md) antes de abrir la votación oficial.

## Archivos principales

- `src.js`, `style.css` y `ui.js` contienen las pantallas, estilos y utilidades.
- `api.js` conecta Auth, PostgREST y Storage. `admin.js`, `roster.js` y `music.js` contienen los flujos especializados.
- `setup.sql` instala tablas, políticas, funciones y el catálogo inicial. Su objetivo es una base nueva.
- `data/catalog.json` alimenta la demostración. El catálogo real se administra desde Supabase.
- `public/assets` contiene marca, laureles y las dos pistas instrumentales originales sintetizadas incluidas en el ZIP corregido.
- `tests` contiene pruebas SQL aisladas, concurrentes y de navegador. El archivo fixture emula el contrato mínimo de los esquemas gestionados por Supabase.

La SPA usa rutas con fragmento, como `/#recuerdos`. Mantiene el reproductor mientras cambia la sección sin recargar la aplicación. La sesión real usa Supabase Auth y PostgreSQL conserva los votos.

## Comandos

```sh
npm ci
npm run build
npm run preview
npm test
npx playwright install chromium
npm run test:browser
```
