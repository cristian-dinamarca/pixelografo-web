# Pixelógrafo · Sitio web

Editor de contenido para la tienda Astro. Instalado en el WordPress Local `tienda` como mu-plugin.

## Editar

En WordPress abre **Ajustes → Pixelógrafo** (`/wp-admin/options-general.php?page=pixelografo-site`). Edita y guarda:

- Anuncio superior y campaña.
- Título, descripción, fotografía, texto alternativo, botón y colores de portada.
- Título de productos recientes.
- Tres colecciones con imágenes, títulos, botones y enlaces.
- Bloque de inspiración, presentación y texto del pie.

Las imágenes se eligen desde la biblioteca de medios. Los enlaces internos usan rutas de Astro, por ejemplo `/tienda?category=pintura`.

Los productos, precios, variaciones, stock, imágenes de producto y categorías del menú se editan en **WooCommerce → Productos**. La fila de productos muestra los ocho más recientes.

Astro consulta el contenido publicado en cada petición mediante `GET /wp-json/pixelografo/v1/site`, sin caché. Guarda en WordPress y recarga el sitio Astro: no requiere recompilación. Si WordPress falla, el contenido editorial usa los valores iniciales; el catálogo muestra su estado de error sin inventar productos.

## Instalar en otro WordPress

Copia esta carpeta a `wp-content/plugins/pixelografo-site` y activa **Pixelógrafo · Sitio web**. Configura `PUBLIC_WOOCOMMERCE_URL` en Astro con el origen de WordPress. No instales una segunda copia si ya existe como mu-plugin.

La escritura requiere `manage_options`, nonce y el formulario estándar de ajustes de WordPress. La API pública solo expone contenido editorial; no acepta escrituras ni devuelve credenciales.
