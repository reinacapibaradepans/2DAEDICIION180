# Configurar Supabase

## 1. Crear un proyecto dedicado

1. En Supabase crea un proyecto nuevo para 180DC Awards. Guarda su contraseña de base de datos en un gestor de contraseñas.
2. Ve a **SQL Editor → New query**. Abre `setup.sql` en tu equipo, copia su contenido completo y ejecuta **Run** una vez. El evento se instala con votaciones cerradas.
3. Si ya existe una base con votos, conserva esa base y su respaldo. Este script instala una base nueva. La migración de votos requiere un mapeo revisado de identidades, candidaturas y votos. El instalador no elimina las tablas existentes.

## 2. Configurar Auth y correo

1. En **Authentication → Sign In / Providers**, habilita Email y **Confirm email**. Usa un mínimo de 12 caracteres. La interfaz también requiere letras y números para el alta y la recuperación.
2. En **Authentication → Hooks**, habilita **Before User Created**, elige función PostgreSQL y selecciona `public.before_user_created`. El instalador concede el permiso a `supabase_auth_admin`. El trigger de perfiles aplica una segunda validación antes de aceptar el alta.
3. En **Authentication → URL Configuration**, usa el dominio HTTPS final como **Site URL**. En **Redirect URLs**, agrega ese dominio con la ruta raíz. Si estás ensayando desde tu computadora, añade la URL exacta que muestra Vite, por ejemplo `http://localhost:5173/`.
4. Configura SMTP institucional bajo **Authentication → Email**. Conserva el enlace de confirmación de Supabase en las plantillas de confirmación y recuperación. El proveedor integrado puede tener límites y restringir destinatarios.
5. Mantén los límites de frecuencia de Auth para inicio de sesión, registro y correo. Ensaya la confirmación y la recuperación en un proyecto de pruebas antes de invitar a integrantes.

## 3. Autorizar la primera cuenta administrativa

1. En **Table Editor → roster**, agrega una fila con el correo administrativo real, en minúsculas. Selecciona el identificador del área consultando primero la tabla `areas`. Marca `active`.
2. Configura las dos variables de Vercel o copia `.env.example` a `.env.local` en tu computadora y agrega la URL del proyecto y su clave pública. Reinicia Vite después de editar variables.
3. En la plataforma crea la cuenta usando el correo y el área agregados al padrón. Confirma el correo.
4. En **SQL Editor**, ejecuta el bloque siguiente cambiando el correo por el de la cuenta recién confirmada.

```sql
insert into public.admins(id)
select id from auth.users
where lower(email)='admin@example.com' and email_confirmed_at is not null
on conflict do nothing;
```

5. Cierra sesión y vuelve a entrar. En el menú aparecerá **Administración**. La asignación del rol queda bajo control del propietario de Supabase.

## 4. Cargar archivos con permisos

1. Extrae el ZIP privado en una carpeta independiente. Comprueba los consentimientos antes de cargar fotografías.
2. En **Storage → nominee-photos**, sube los retratos autorizados manteniendo sus nombres, por ejemplo `14.webp`. Las candidaturas iniciales apuntan a esos nombres. El bucket es privado y las URLs duran diez minutos.
3. En **Storage → award-memories**, sube los recuerdos autorizados con sus nombres. En **Administración → Recuerdos**, abre cada ficha, agrega una leyenda confirmada si corresponde y marca la aprobación.
4. Para retratos nuevos, abre la candidatura en **Administración → Nominaciones**, selecciona el archivo y ajusta el encuadre. Los límites son 4 MB por retrato, 6 MB por recuerdo y 15 MB por MP3.
5. En **Administración → Música** puedes agregar MP3, URL directa HTTPS o enlace de YouTube compatible. Los archivos administrables se guardan en `award-audio` y se sirven con URLs temporales.

## 5. Operación y conservación

- Mantén la cuenta propietaria de Supabase protegida y limita el acceso a Storage, Auth y SQL Editor.
- El aviso de privacidad instalado propone 90 días después de la ceremonia. Talent & Culture debe validar ese plazo y actualizar el aviso si aprueba otro. Las exportaciones deben seguir el mismo plazo. La eliminación al vencimiento es una operación administrativa del proyecto.
- Para retirar una autorización con historial, desactiva su fila en `roster`. PostgreSQL rechazará votos nuevos y la persona perderá acceso a fotografías privadas al vencer los enlaces temporales ya emitidos.
- Durante el ensayo, utiliza únicamente cuentas y votos de prueba en un proyecto separado.
