# Actualización de 180DC Awards 2026

Usa esta entrega consolidada para incorporar en un solo despliegue el acceso sin contraseña, la gala visual, el carrusel, la presentación de ganadores y la personalización desde Administración.

## 1. Preparar el código existente

1. Abre el repositorio que ya usa el proyecto de Vercel. En la raíz deben estar `src.js`, `api.js` y `admin.js`. El archivo Modelo es una versión anterior. Como referencia, la entrega previa `180DC-AWARDS-2026-FINAL-TESTED.zip` tiene el frontend que coincide con el publicado al normalizar el entorno y el identificador del módulo administrativo.
2. Extrae encima del repositorio **180DC-AWARDS-2026-GALA-CONSOLIDADA.zip**. Incluye únicamente los archivos de esta actualización. Conserva las variables de entorno y los recursos del proyecto existente.
3. Ejecuta `npm ci`, `npm test` y `npm run build`. Revisa los cambios antes del commit.

## 2. Aplicar la migración en el Supabase existente

Antes de aplicar el SQL, ejecuta esta comprobación de solo lectura desde SQL Editor. Si el segundo total es mayor de cero, revisa con la organización qué autorizaciones históricas siguen vigentes. Con la actualización una cuenta requiere pertenecer tanto al padrón activo como a la lista para votar.

```sql
select
  (select count(*) from public.award_email_allowlist) as correos_en_lista,
  (select count(*) from public.roster r
    where r.active and not exists (
      select 1 from public.award_email_allowlist l where l.email = lower(trim(r.email))
    )) as autorizaciones_activas_fuera_de_lista;
```

Ejecuta **`20261209_gala_consolidada.sql`** en una sola consulta y comprueba que se completó. Si ya aplicaste el ajuste anterior de Magic Link, esta migración puede actualizar las mismas funciones. Si modificaste esas funciones después del CSV revisado, compara las definiciones antes de aplicar la migración.

La transacción mantiene `registration_allowed` y el trigger de alta existentes, adapta las otras funciones al nombre oficial y exige pertenencia a la lista para votar. También crea `award_visual_settings` y el bucket privado `award-backgrounds`. Los roles públicos solo pueden leer la apariencia y obtener un enlace firmado a la imagen activa. Los cambios se validan en Supabase con el rol administrativo. La migración conserva los correos autorizados, los usuarios, los votos emitidos y los objetos de los demás buckets.

**Ejecuta la migración consolidada una sola vez.** El proyecto de producción ya está instalado y no requiere volver a ejecutar `setup.sql`. Puedes conservar el frontend anterior mientras aplicas la migración, ya que se mantienen las firmas de autorización existentes y el acceso administrativo.

## 3. Verificar Auth y el correo

1. En **Authentication → URL Configuration**, conserva **Site URL** en `https://2dedicionn180.vercel.app/`. Agrega `https://2dedicionn180.vercel.app/?award_auth=1` a **Redirect URLs** y conserva la raíz para la recuperación administrativa. La sesión se valida antes de dirigir a `/#votaciones`.
2. Conserva Email, **Confirm email** y el alta de nuevos usuarios activos en **Authentication → Providers**. El hook **Before User Created** sigue apuntando a `public.before_user_created`. Conserva el acceso por contraseña para administración y la configuración SMTP de Brevo.
3. Revisa las plantillas **Confirm signup**, **Magic Link** y **Reset password**. Sus botones deben usar `{{ .ConfirmationURL }}`. Supabase puede enviar **Confirm signup** al primer acceso y **Magic Link** para una cuenta ya confirmada. Si un intermediario reescribe los enlaces, desactiva ese seguimiento para los correos de Auth y comprueba el enlace recibido en el buzón.
4. El participante utiliza correo y área. Cuando hay un nombre oficial completo en la lista, la base lo usa sin exponerlo al navegador durante el alta. Si falta, el formulario pide nombres y apellidos una sola vez. El área de una cuenta existente se conserva. El frontend espera 60 segundos para reenviar en la misma pestaña y Supabase aplica sus propios límites.

## 4. Desplegar en el mismo Vercel

Haz commit y despliega en la rama de producción del **proyecto Vercel existente**. Conserva el dominio `2dedicionn180.vercel.app`, la raíz del proyecto, el comando `npm run build` y las variables de Supabase actuales. Esta actualización no necesita variables de entorno nuevas.

Verifica el envío por Brevo con un correo autorizado nuevo y otro ya registrado. Comprueba la redirección a votaciones, un enlace usado o vencido y el acceso administrativo. Utiliza una instancia de ensayo para realizar votos de prueba.

## 5. Personalizar la gala

Entra con **Acceso administrativo** y abre **Administración → Personalización visual**.

- Selecciona un fondo WebP, JPEG o PNG de hasta 5 MB. El recorte centrado se adapta a cada tamaño de pantalla. Elige imágenes destinadas a verse en el fondo general, que es público una vez guardado.
- Ajusta la capa verde oscura entre 75 % y 100 %, las partículas ambientales y la intensidad de efectos. Las dos vistas previas muestran el recorte en computadora y celular. **Guardar apariencia** publica estos ajustes y aplica el fondo en el sitio. Quienes ya tengan una pestaña abierta verán la apariencia al recargar.
- **Quitar imagen** mantiene los demás ajustes y recupera el degradado. **Restaurar apariencia original** recupera el degradado y los efectos predeterminados de la gala. Ambos cambios requieren pulsar **Guardar apariencia**.
- Cuando se reemplaza o quita un fondo, la aplicación retira del bucket el anterior. Si Storage devuelve un error, la actualización guardada sigue activa y el panel avisa que quedó un archivo anterior pendiente de retirar.
- La preferencia **Reducir movimiento** del dispositivo se respeta. El ajuste de efectos decorativos a 0 también reduce el movimiento. El carrusel conserva controles, zoom y navegación con teclado.

## 6. Presentar la ceremonia

Selecciona una categoría y usa **Presentar nominados**. Después del cierre, **Revelar reconocimiento** muestra una cuenta regresiva y el ganador o empate. **Volver a presentar** reinicia la secuencia. El modo **Pantalla completa** utiliza el mismo escenario para proyectar. Las transiciones no modifican votos, resultados ni sus reglas de publicación.

## Pruebas realizadas

- `npm run build` completó la compilación de producción.
- `npm test` aprobó 10 pruebas de Node y PostgreSQL, incluida la migración consolidada, las políticas de lectura y modificación del fondo, la auditoría y el rechazo de un voto duplicado o de una cuenta fuera de la lista.
- Playwright y Chromium aprobaron 9 pruebas visuales y funcionales. Se verificaron 1920 × 1080, 1366 × 768, 768 × 1024 y 390 × 844. Se probaron el carrusel, el zoom de las fotos, la cuenta regresiva, la repetición, la pantalla completa y el movimiento reducido.
- La integración local con GoTrue, PostgREST, Storage y Mailpit aprobó el inicio con Magic Link de cuentas nuevas y existentes, la verificación y recuperación de correo administrativo, el rechazo de un acceso fuera de lista y el manejo de un enlace reutilizado. También comprobó un fondo visible para visitantes tras guardar, el reemplazo del archivo, su retiro del bucket y la restauración de ajustes.
- Las nueve capturas corresponden al navegador en modo demostración. Para los nominados, muestran el respaldo con iniciales. El despliegue sirve las fotografías existentes desde Supabase.
- El SMTP de Brevo, las plantillas personalizadas, el dominio y los celulares físicos deben comprobarse después del despliegue en el proyecto existente. Las pruebas ejecutadas usaron infraestructura local y datos de ensayo.
