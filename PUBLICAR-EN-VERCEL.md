# Publicar en GitHub y Vercel

## Preparar el repositorio con GitHub Desktop

1. Extrae el ZIP del proyecto en una carpeta que usarás para el repositorio. El archivo `package.json` debe quedar en la raíz.
2. Abre GitHub Desktop y selecciona **File → Add Local Repository**. Si la carpeta todavía no es un repositorio, selecciona la opción de crearlo en esa carpeta.
3. Revisa los archivos en **Changes**. El repositorio contiene código, SQL de instalación, catálogo y recursos públicos. Conserva el ZIP de retratos y recuerdos en una carpeta privada. Mantén el repositorio privado porque contiene la lista de nominaciones.
4. Escribe el mensaje de confirmación, pulsa **Commit** y luego **Publish repository**. Mantén marcada la opción de repositorio privado.

## Conectar Vercel

1. En Vercel selecciona **Add New → Project** e importa el repositorio.
2. Usa **Vite** como Framework Preset y la raíz como Root Directory. El archivo `vercel.json` fija `npm ci`, `npm run build` y salida `dist`.
3. Elige Node.js 22.x o 24.x en los ajustes de proyecto.
4. En **Environment Variables** agrega `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`. El valor de la segunda variable es la clave pública publishable o la clave anon de Supabase. Las credenciales privilegiadas pertenecen a los ajustes seguros del servidor y a Supabase.
5. Selecciona **Deploy**. Después de recibir la URL, actualiza **Site URL** y **Redirect URLs** en Supabase.
6. Para ensayos en Vercel, configura Preview con un proyecto Supabase de pruebas. Después de cambiar variables, genera un nuevo despliegue para que Vite las incorpore.

## Confirmar la publicación

Abre el dominio desplegado, verifica el acceso con una cuenta de ensayo y revisa confirmación de correo, carga de fotografías y visibilidad de administración. Comprueba que la votación aparece cerrada antes de la apertura oficial. Las rutas con fragmento permiten volver desde un enlace de correo y navegar entre pantallas.
