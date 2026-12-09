# Reporte de pruebas · 180DC Awards 2026

Pruebas realizadas en Codex Cloud con Node 24.22.3, npm 11.19.1, Vite 6.4.6, Chromium y bases descartables. El material de ensayo usó correos de ejemplo y votos de prueba.

| Prueba | Comando o alcance | Resultado |
|---|---|---|
| Instalación y lockfile | `npm install` y `npm ci` | Dependencias instaladas. El lockfile queda en el proyecto. |
| Compilación de producción | `npm run build` | La aplicación compila con target ES2020. El catálogo de demostración queda fuera del JavaScript de producción. |
| Vista previa de la compilación | `npm run build:demo`, `npm run preview -- --host 0.0.0.0` | Vista previa servida por Vite. Se revisaron las rutas y los recursos en un navegador. |
| Navegación y visualización | `npm run test:browser -- browser.spec.js` | Ocho pruebas Playwright. Incluyen portada, carga de fuentes, reproducción y controles MP3, galería, registro visual, selección y confirmación simulada, omisión, persistencia, perfil, filtros, CSV y revelación. |
| Resoluciones | Playwright Chromium | 1920 × 1080, 1366 × 768, 768 × 1024 y 390 × 844. Se comprobó el ancho de la página y la navegación. |
| Reglas y RLS | `npm test` | Seis pruebas en PostgreSQL embebido. Se probaron ámbito del padrón, confirmación requerida, apertura y vencimiento, candidatura inválida, duplicados, privacidad, seguimiento, archivos por política, auditoría e importación. |
| Producción sin variables | Vista previa del build normal y comprobaciones Playwright | Registro y votación deshabilitados, panel restringido y sin simulación. |
| Integración Auth, PostgREST y Storage | `npm run test:browser -- integration.spec.js` con GoTrue, PostgREST, Storage API, Mailpit y PostgreSQL local | Una prueba integral aprobada. Alta autorizada, rechazo de correo o área fuera de padrón, confirmación, inicio y cierre de sesión, recuperación real mediante buzón de ensayo, bloqueo del panel a un integrante, persistencia de voto, cierre desde administración, importación CSV y XLSX, edición de categoría y candidatura, carga de retratos y recuerdos, visualización con enlaces firmados, carga de MP3, cambio de pista inicial, exportación y publicación de ganador. |
| Voto concurrente | `node tests/concurrency.mjs awards-postgres-test` | PostgreSQL 16 registró un solo voto. La segunda transacción fue rechazada y quedó una fila para esa persona y categoría. |

## Incidencias corregidas

- La inicialización evita el await de nivel de módulo. La compilación se verificó con el comando que ejecutará Vercel.
- En el flujo de votación, el indicador visual interceptaba la interacción con el selector. Se corrigió y se volvió a comprobar la selección y confirmación.
- En recuperación de contraseña, una carga tardía podía volver a crear el formulario en medio de la escritura. Ahora se habilita después de inicializar Auth. Se verificó el acceso con la nueva contraseña y el voto previo.
- La consulta pública inicial incluía una relación privada de PostgREST. Ahora la portada y el acceso cargan solo los títulos públicos cuando no hay sesión. La misma regla se aplica antes de solicitar recuerdos privados.
- La revelación posterior a un cierre por horario fija el evento en estado cerrado. Una prueba confirmó que se puede editar la música después de publicar y que los votos permanecen cerrados.
- Se corrigieron dos motivos editoriales cuya fila del formulario correspondía a otra persona. La revisión de fuentes se documenta en el archivo correspondiente.

## Repetir las pruebas

Para las pruebas visuales, instala Chromium con `npx playwright install chromium` y ejecuta `npm run test:browser -- browser.spec.js`. El proyecto prepara una demostración sin fotos reales. Las capturas entregadas se tomaron en una vista privada con las imágenes suministradas.

La prueba de integración necesita una compilación conectada a un proyecto descartable local, las cuentas ficticias de participante y administrador del archivo de prueba autorizadas en el área TICS y un servicio Mailpit. Configura `AWARDS_BROWSER_URL`, `AWARDS_TEST_MAILPIT` y `AWARDS_TEST_DB_CONTAINER` antes de ejecutarla. El contenedor de PostgreSQL de ensayo debe comenzar por `awards-int-`. Para cubrir la importación de Excel, apunta `AWARDS_TEST_XLSX` a un padrón de ensayo con un correo ficticio `xlsx-test@example.com` y el área TICS. Habilita `AWARDS_TEST_STORAGE=1` si el entorno incluye Storage. La prueba concede el rol de administrador únicamente a la cuenta ficticia y publica un resultado ficticio.

## Fuera del entorno de pruebas

- Dominio real de Vercel, proveedor SMTP de la organización, entrega a buzones reales y configuración final del proyecto Supabase institucional. Los servicios se comprobaron de forma local con la base de ensayo.
- Reproducción de un video de YouTube concreto, que depende del permiso de inserción y de la red de la ceremonia.
- Prueba en dispositivos físicos Android y iPhone. Las dimensiones de móvil y tableta se comprobaron en Chromium.
- Identificación final de los retratos, autorización de recuerdos y cotejo directo con BBDD.xlsx. El ZIP con BBDD superó el límite de transferencia disponible.
