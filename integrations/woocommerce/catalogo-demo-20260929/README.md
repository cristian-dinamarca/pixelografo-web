# Catálogo de demostración — 29 de septiembre de 2026

Se añadieron 20 productos publicados en WooCommerce local, conservando los productos 13 y 21.

- 12 simples: 6 con atributos informativos y 6 sin atributos.
- 8 variables con 20 variaciones, stock y precios en CLP.
- Fotografías referenciales de materiales artísticos, optimizadas a 800 píxeles de ancho, entre 17 y 179 KB. Algunas fotografías se comparten entre productos afines.
- Los textos identifican explícitamente el catálogo de demostración y el carácter referencial de las imágenes.
- Origen y licencia: [Pexels](https://www.pexels.com/license/). Cada fuente se conserva en `report.json` y en los metadatos del adjunto de WordPress.

`products.json` contiene los textos y atributos; `report.json`, los identificadores publicados y las fuentes de las imágenes.

Verificación: los 20 productos aparecen en Store API con imagen y precio; los 8 productos variables devuelven 20 variantes con sus atributos. Probado en Astro: seleccionar A4 en Cuaderno Espiral muestra $9.990 y habilita Agregar al carrito. No se crearon pedidos.
