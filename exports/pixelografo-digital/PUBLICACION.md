# Actualización de publicación

Por instrucción del usuario se aplicó `actualizacion-publicacion.csv` mediante el importador de WooCommerce con actualización de productos existentes por ID y SKU.

Resultado comprobado: 59 actualizados, 0 errores, 0 productos nuevos. WordPress muestra 39 publicados y 20 borradores. El catálogo público en https://pixelografo.cl/tienda muestra 39 productos.

- Publicadas las 39 fichas con SKU PX-DIG-.
- En borrador los 20 productos de materiales de arte con SKU PP-DEMO-.
- Conservados productos, imágenes y variaciones; sin eliminación de datos.
- Retirada de las fichas nuevas la frase de borrador interno, manteniendo la condición de evaluación y compra directa no habilitada.
- No se fijaron precios ni se habilitaron compras, descargas o cobros recurrentes.

Detalle pendiente del frontend: representa el precio vacío como $0; se necesita distinguir visualmente “precio a consultar” de un producto gratuito. No se ha corregido ni desplegado código en esta operación.

Los CSV `catalogo-*-exportado-admin.csv`, el JSON y el HTML del paquete son instantáneas anteriores a esta actualización de publicación. Para reproducir el estado actual de la misma instalación, aplicar después el CSV de actualización por ID/SKU. En otra instalación deben resolverse los IDs por SKU antes de actualizar. INFORME.md describe la carga inicial; este documento registra el estado posterior.
