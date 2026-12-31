# Catálogo de servicios de Pixelógrafo

Actualización aplicada en admin.pixelografo.cl y comprobada mediante la Store API.

- Desarrollo web: Landing page, Blog, Corporativo, Tienda y Portafolio.
- Desarrollo Apps: Android, iOS y Mac.
- IA & automatizaciones: cinco servicios existentes.
- SaaS: una propuesta de administración de negocio.
- Servicios fotografía: eventos, book fotográfico digital y fotografía de retrato.
- Se mantienen cinco servicios tecnológicos existentes, disponibles desde Todo.

Resultado: 22 productos publicados y 22 imágenes principales distintas. Los 21 productos digitales retirados se conservaron en borrador; los materiales de arte permanecen en borrador.

## Archivos

- `catalogo-publicado.json`: respuesta de la Store API después de aplicar los cambios; incluye IDs, imágenes y categorías actuales.
- `actualizar-catalogo.csv`: actualización de 39 productos existentes mediante el importador de WooCommerce, con coincidencia por ID/SKU.
- `crear-productos.csv`: cuatro productos nuevos importados (portafolio y tres servicios de fotografía). No volver a importar como nuevos: para futuras actualizaciones usar sus IDs/SKU del catálogo publicado.
- `productos.json`: datos preparados para la reorganización.
- `contenido-editorial.json`: textos y rutas de imágenes locales para el sitio. En WordPress se guardaron las URLs de las imágenes subidas a Medios.
- `imagenes/`: primera versión archivada de las ilustraciones.
- `imagenes-profesionales/`: versión vigente, con 19 interfaces originales en español y tres fotografías reales de referencia. Incluye fuentes y licencias.
- `actualizar-imagenes.csv`: actualización de las imágenes de los 22 productos existentes.

Los cambios de menú y textos de Astro requieren desplegar el código. El catálogo, las imágenes y el contenido editorial ya se guardaron en WordPress.
