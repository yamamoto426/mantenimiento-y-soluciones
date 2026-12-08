# Mantenimiento y Soluciones

Aplicación web instalable (PWA) para pedir y gestionar servicios de mantenimiento para el hogar y la oficina. Conecta a los clientes con técnicos de confianza.

**Hecho por Yamamoto Labs.**

🔗 **App en vivo:** https://yamamoto426.github.io/mantenimiento-y-soluciones/bienvenida.html

## Servicios

- Plomería
- Electricidad
- Mantenimiento de aires acondicionados
- Instalaciones
- Carpintería
- Lavado de muebles
- Tapicería
- Jardinería

## Qué incluye

| Archivo | Para qué sirve |
|---|---|
| `bienvenida.html` | Pantalla de bienvenida para clientes, con registro mediante Google y datos de contacto |
| `index.html` | Página principal de la app |
| `admin.html` | Panel de administrador |
| `contratistas.html` | Página para los técnicos y contratistas |
| `manifest.json` y `sw.js` | Permiten instalar la app en el celular |
| `icon-512.png` | Ícono de la app |

## Cómo funciona para el cliente

1. Entra con su cuenta de Google.
2. Completa una sola vez nombre, teléfono, correo, dirección y red social (opcional).
3. La app lo recuerda: la próxima vez entra directo, sin volver a llenar sus datos.

## Tecnología

- HTML, CSS y JavaScript, sin frameworks
- Firebase Authentication (Google) y Cloud Firestore
- Publicada con GitHub Pages

## Configuración

Los datos de los clientes se guardan en la colección `clientes` de Firestore, un documento por cada usuario. Las reglas de seguridad deben permitir que cada cliente lea y escriba únicamente su propio documento.

Para que el inicio de sesión funcione desde GitHub Pages, el dominio `yamamoto426.github.io` debe estar en los dominios autorizados de Firebase Authentication.

## Próximas mejoras

- [ ] Botón para instalar la app
- [ ] Calificación con estrellas
- [ ] Íconos de habilidades para los contratistas
- [ ] Que cada cliente vea solo sus propias solicitudes
- [ ] Registro con Facebook

---

© Yamamoto Labs
