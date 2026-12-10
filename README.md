# Mantenimiento y Soluciones

Aplicación web instalable (PWA) para pedir y gestionar servicios técnicos a domicilio: plomería, electricidad, aires acondicionados, instalaciones, carpintería, lavado de muebles, tapicería y jardinería.

Funciona sin servidor propio: el sitio se publica en **GitHub Pages** y los datos y el inicio de sesión viven en **Firebase** (Authentication y Cloud Firestore).

## Qué puede hacer cada rol

**Cliente**
- Pide su servicio y se registra en un solo paso: toca un servicio, completa un formulario (servicio, qué necesita, nombre, teléfono y dirección) y envía. El registro se hace automáticamente al enviar, con Google o con correo y contraseña. La dirección se ubica sola o con el botón «Usar mi ubicación actual».
- Ve su avance (Recibida → Técnico asignado → En proceso → Finalizada), el técnico que lo atiende con sus estrellas y los técnicos disponibles.
- Califica el servicio una sola vez cuando está finalizado.
- Edita sus propios datos en **Mi perfil → Editar mis datos**.
- Solo ve sus propias solicitudes.

**Técnico (contratista)**
- Ve únicamente las órdenes que le asignaron, con su mapa.
- Cambia el estado de sus órdenes a *En proceso* o *Completada*.
- En cada orden abre la **Orden de servicio y fotos**: 3 fotos del antes, 3 del después, diagnóstico, repuestos, mano de obra, forma de pago, totales y firmas del cliente y del técnico. Se puede imprimir o guardar en PDF.
- Cada orden le indica el siguiente paso, y antes de marcarla como terminada la app avisa con amabilidad qué falta (sin bloquearlo).
- Edita sus propios datos en **Mi perfil → Editar mis datos**.
- No puede reasignarse órdenes ni tocar calificaciones.

**Administrador**
- Panel con solicitudes, clientes, técnicos y registro de actividad.
- Asigna técnicos, cambia estados, edita o elimina solicitudes, edita datos de clientes y técnicos, y convierte usuarios en técnicos (y viceversa).

## Archivos

| Archivo | Para qué sirve |
|---|---|
| `bienvenida.html` | Pantalla de entrada: el cliente pide su servicio y se registra en el mismo paso; también entrada con Google. Es la `start_url` de la PWA. |
| `index.html` | Ingreso y registro con correo y contraseña. |
| `app-shell.html`, `app-shell.css`, `app-shell.js` | Portal principal para los tres roles (las vistas cambian según el rol). |
| `admin.html` | Panel de administración completo. |
| `contratistas.html` | Panel simple de técnicos (anterior al portal; el portal principal es `app-shell.html`). |
| `firestore.rules` | Reglas de seguridad de Firestore (copia de referencia; ver «Seguridad»). |
| `orden-servicio.js`, `orden-servicio.css` | Orden de servicio del técnico (formulario, fotos, firmas e impresión). Se carga solo al abrirla. |
| `appcheck.js` | Firebase App Check, apagado hasta pegar la clave de reCAPTCHA (ver «App Check»). |
| `sw.js`, `manifest.json` | Service worker y datos de instalación de la PWA. |
| `logo-mantenimiento.png`, `icon-*.png` | Logo e íconos. |

## Datos en Firestore

| Colección | Contenido |
|---|---|
| `usuarios/{uid}` | Perfil: nombre, teléfono, correo, dirección, lat/lng, red social y `rol` (`cliente` o `contratista`). |
| `tecnicos/{uid}` | Resumen público del técnico (nombre, promedio, total de calificaciones, disponibilidad). Sin correo ni teléfono. Lo publica el panel admin. |
| `solicitudes/{id}` | Servicios pedidos: cliente, técnico asignado, tipo, descripción, dirección, estado y calificación. |
| `solicitudes/{id}/orden/principal` | Orden de servicio: tipo de servicio, prioridad, diagnóstico, repuestos, mano de obra, cobro y firmas. |
| `solicitudes/{id}/fotos/{antes1..despues3}` | Hasta 6 fotos (3 del antes y 3 del después), reducidas a JPEG en el celular y guardadas dentro de Firestore. |
| `registro/{id}` | Historial de actividad (quién hizo qué). Solo lo lee el administrador. |

## Seguridad

Lo que protege los datos son las **reglas de Firestore**, no el código de la página (el código es público y cualquiera puede leerlo).

- **Las reglas no se activan al subir `firestore.rules` a GitHub.** Hay que pegarlas en Firebase Console → Firestore Database → Reglas → Publicar.
- Cada usuario lee solo su perfil; el administrador lee todo.
- El rol solo lo cambia el administrador. Nadie puede ascenderse a técnico o admin.
- Un cliente solo crea solicitudes propias, pendientes y sin técnico asignado. Solo puede calificar una vez, de 1 a 5, cuando el servicio está completado.
- Un técnico solo puede cambiar el estado de sus órdenes.
- Cada usuario solo puede editar de su perfil: nombre, teléfono, dirección, red social y ubicación. Las reglas validan tipo y tamaño de cada campo y bloquean cualquier otro (rol, uid, etc.).
- Cada edición de perfil queda en el registro de actividad.
- Al enviar su primera solicitud, el registro del cliente, la solicitud y la entrada del registro de actividad se guardan en una sola operación: se guardan los tres o ninguno.
- Mientras el cliente se autentica, los datos del pedido se guardan en su navegador un máximo de 15 minutos (nunca la contraseña) y se borran al terminar. Un borrador vencido se ignora.
- Técnicos y administrador que entren por ese formulario van directo al portal; no se les crea solicitud.
- El registro de actividad no se puede firmar a nombre de otra persona.
- El administrador se identifica por correo (constante `ADMIN_EMAIL` en `app-shell.js`, `admin.html` y `bienvenida.html`, y en `firestore.rules`). Si cambia ese correo, hay que cambiarlo en esos cuatro sitios.
- Antes de activar `email_verified` en `isAdmin()` (línea comentada en las reglas), verifique el correo del administrador o entre siempre con Google; si no, quedará sin acceso.
- La orden de servicio y las fotos solo las leen y escriben el técnico asignado a esa solicitud y el administrador. Las reglas limitan los campos, los tamaños y los 6 espacios de foto, y solo aceptan JPEG.
- Al eliminar una solicitud desde el panel admin se borran también su orden y sus fotos.
- Las fotos viven en Firestore (≈ 100 a 200 KB cada una) para no depender de Cloud Storage. Con el uso, si el espacio gratuito se acerca al límite, conviene migrarlas a Cloud Storage.
- La clave de API de Firebase es pública por diseño. Restrínjala al dominio del sitio en Google Cloud Console → APIs y servicios → Credenciales.
- Todo dato de usuario que se muestra en pantalla pasa por `esc()` para evitar inyección de HTML.
- Nunca suba al repositorio contraseñas, claves privadas ni cuentas de servicio.

## App Check (opcional)

App Check comprueba que las peticiones a Firebase vengan de **esta app** y no de un script que use la clave pública. Reduce el abuso automatizado (cuentas y solicitudes creadas por bots). **No** limita cuánto puede usar la app una persona real, y reCAPTCHA no es infalible.

1. Cree una clave de sitio de reCAPTCHA (v3 o Enterprise) para el dominio `yamamoto426.github.io`.
2. En Firebase Console → App Check, registre la app web con esa clave.
3. Pegue la clave en `CLAVE_SITIO` de `appcheck.js` (y cambie `PROVEEDOR` a `"enterprise"` si usa Enterprise) y suba el archivo.
4. Espere unos días y revise en App Check → Métricas que casi todas las solicitudes aparezcan como verificadas.
5. Solo entonces active el **cumplimiento (enforcement)** para Authentication y Cloud Firestore. Si lo activa antes, las versiones antiguas de la app y las pruebas locales quedarán bloqueadas.

Mientras `CLAVE_SITIO` esté vacía, la app funciona exactamente igual que antes.

## Puesta en marcha

1. Cree un proyecto en Firebase y registre una app web.
2. **Authentication:** active el proveedor Google y agregue el dominio de GitHub Pages en *Dominios autorizados*.
3. **Firestore:** cree la base de datos y publique las reglas de `firestore.rules`.
4. Pegue la configuración de Firebase de su proyecto en `bienvenida.html`, `index.html`, `admin.html`, `contratistas.html` y `app-shell.js`.
5. Active GitHub Pages sobre la rama `main`.
6. Entre una vez con la cuenta del administrador para comprobar el acceso al panel.

## Publicar cambios

Suba los archivos al repositorio y **aumente el número de `CACHE_NAME` en `sw.js`** (por ejemplo `v6` → `v7`) para que los celulares reciban la versión nueva.

## Cómo actualizar datos

**Cliente**
- Entra a **Mi perfil → Editar mis datos** y cambia nombre, teléfono, dirección o red social.
- Si cambia la dirección, la app la ubica sola; si no la encuentra, pide más detalle o usar «Usar mi ubicación actual».
- El administrador también puede editarlo en **Panel admin → Clientes → Editar datos del cliente**.
- Correo y contraseña: la contraseña se restablece con «¿Olvidó su contraseña?» en el ingreso. El correo de una cuenta de Google lo administra Google.

**Técnico**
- Igual que el cliente: **Mi perfil → Editar mis datos** (la dirección es opcional).
- El administrador puede editarlo en **Panel admin → Técnicos → Editar datos del técnico**.
- El nombre que ven los clientes (`tecnicos`) se actualiza mientras el panel admin está abierto.
- Los nombres ya guardados en solicitudes antiguas no cambian (es historial).

**Administrador**
- No tiene perfil editable: su identidad es el correo configurado en `ADMIN_EMAIL` y en las reglas.
- Contraseña: «¿Olvidó su contraseña?» en `admin.html`.
- Cambiar de correo de administrador: actualizar `ADMIN_EMAIL` en los tres archivos y en `firestore.rules`, y publicar las reglas.

**Buenas prácticas**
- Edite datos desde la app; evite editar documentos a mano en la consola de Firestore.
- Nunca cambie el campo `rol` de un usuario fuera del panel.
- Antes de borrar un usuario o una solicitud, confirme que no tiene servicios activos.
- Después de cambiar las reglas, publíquelas en Firebase y pruebe con un cliente y un técnico.

## Pendientes conocidos

- Actualizar las coordenadas cuando el administrador edita una dirección desde el panel.
- Activar App Check (ver sección «App Check») y, más adelante, un límite real de solicitudes por usuario (requiere Cloud Functions).
- Mostrar al cliente su orden de servicio y las fotos desde su cuenta.
- Retirar el botón de datos de prueba del panel admin antes de operar con clientes reales.
- Centralizar `ADMIN_EMAIL` en un solo archivo.
- Agregar inicio de sesión con Facebook.
