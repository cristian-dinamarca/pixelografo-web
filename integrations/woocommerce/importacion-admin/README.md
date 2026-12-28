# Catálogo de prueba para admin.pixelografo.cl

`catalogo-prueba.csv` está listo para el importador integrado de WooCommerce: 20 productos (12 simples y 8 variables), 20 variaciones y 4 categorías. Incluye textos, precios referenciales en CLP y existencias de prueba; no crea usuarios ni pedidos.

1. Sube las ocho imágenes de `public/images/catalogo-blanco/` a **Medios → Agregar archivo de medios**, conservando sus nombres.
2. Entra en **Productos → Todos los productos → Importar**.
3. Selecciona el CSV. Deja desmarcado **Actualizar productos existentes** para no sobrescribir otro catálogo.
4. Continúa, confirma la asignación automática de columnas y ejecuta la importación.

El CSV referencia las imágenes ya existentes en la biblioteca por nombre de archivo, evitando descargas remotas bloqueadas por la configuración del servidor. Los SKU `PP-DEMO-20260929-…` identifican el contenido de demostración; si ya existen, no vuelvas a importarlo sin revisar el resultado anterior. Todos los productos incluyen una nota de demostración en su descripción. Las variaciones de formato, número y presentación usan incrementos de precio de prueba, no una tarifa comercial real.

Importación comprobada en `admin.pixelografo.cl`: 20 productos y 20 variaciones importados, cero errores. Se conservó el producto existente.
