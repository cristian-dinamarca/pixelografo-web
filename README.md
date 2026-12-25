# Pixelógrafo

Sitio web y tienda de materiales de arte construido con Astro y WooCommerce.

La portada usa una composición editorial inspirada en Desenio: navegación por colecciones, fotografía de gran formato y productos del catálogo existente. Los estilos compartidos están en `src/styles/store-editorial.css`.

## Desarrollo

Requiere Node.js 22.12 o superior.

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
