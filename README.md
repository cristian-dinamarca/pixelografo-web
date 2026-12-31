# Pixelógrafo

Sitio web y tienda de materiales de arte construido con Astro y WooCommerce.

La portada usa una composición editorial inspirada en Desenio: navegación por colecciones, fotografía de gran formato y productos del catálogo existente. Los estilos compartidos están en `src/styles/store-theme.css`.

## Desarrollo

Requiere Node.js 22.23.4 o superior.

```sh
npm ci
npm run dev
```

## Verificación

```sh
npm run check
npm run build
```

## Catálogo

La integración WooCommerce necesita la configuración del servidor y `PUBLIC_WOOCOMMERCE_URL`. Consulta `integrations/wordpress/README.md` para la integración de WordPress. No expongas credenciales privadas mediante variables `PUBLIC_`.

La portada mantiene su contenido editorial si el catálogo no está disponible y muestra un aviso para volver a consultar la tienda. Las imágenes de colecciones se sirven desde `public/images/catalogo-blanco`; la fotografía de portada se carga desde Unsplash.

Para el entorno Local, usa `PUBLIC_WOOCOMMERCE_URL=http://tienda.local` en `.env` y mantén el sitio `tienda` iniciado en la app Local. La navegación consulta las categorías públicas de WooCommerce y la portada muestra sus productos con precios reales.

## Contenido editable

La portada se administra desde **WordPress → Ajustes → Pixelógrafo**. Consulta `integrations/wordpress/pixelografo-site/README.md` para los campos, instalación y actualización en Astro.

## Ejecución en producción

El proyecto utiliza el adaptador Node en modo standalone. No necesita servicios, bindings ni credenciales de Cloudflare.

Configura `PUBLIC_SITE_URL` con el dominio final y `PUBLIC_WOOCOMMERCE_URL` antes de compilar. Ejecuta `npm run build` y después `npm start`. Puedes definir `HOST` y `PORT` para el servidor. Sirve el proceso Node detrás de HTTPS en tu alojamiento.

## Docker y Coolify

GitHub Actions construye, prueba y publica las imágenes privadas en GHCR; Coolify solo las descarga y ejecuta mediante `docker-compose.yml`. Incluye `Dockerfile` y `.dockerignore` para construir en GitHub, con Astro, WordPress/WooCommerce y MariaDB en una instalación nueva. Consulta [la guía de Coolify](docs/coolify.md) para conectar el repositorio, configurar las URLs de compilación y asociar el dominio al servicio `web` en el puerto interno 3000.
