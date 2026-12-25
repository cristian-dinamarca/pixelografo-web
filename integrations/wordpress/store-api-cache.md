# Caché de carrito y checkout en Hostinger

El 8 de octubre de 2026, `GET /wp-json/wc/store/v1/cart` respondió con
`x-litespeed-cache: hit`, un carrito vacío y un Cart-Token antiguo, aunque
también enviaba `Cache-Control: no-store`. Una consulta con un parámetro
nuevo respondió con `x-litespeed-cache: miss` y un token nuevo.

En WordPress, excluir del caché de LiteSpeed y de cualquier caché de Hostinger:

```text
/wp-json/wc/store/
/wp-json/astro/v1/
```

Purgar el caché existente después de aplicar las exclusiones. Las rutas de
autenticación y datos personales de `astro/v1` tampoco deben compartirse.
Si se usa la opción de LiteSpeed para almacenar en caché la REST API,
desactivarla es otra alternativa.

El frontend añade un identificador único a cada GET de carrito/checkout
como protección frente al caché del origen. Además envía `private, no-store`
en sus páginas de tienda y endpoints de carrito/checkout. Cualquier regla
del proxy o CDN que fuerce el caché debe respetar estas rutas privadas.

El carrito utiliza `wc_cart_token` (cookie HttpOnly), no el binding KV
`SESSION` de Astro. Cambiar ese binding no corrige respuestas de WordPress
almacenadas en caché.

Verificar con un carrito de prueba que agregar un producto, abrir `/carrito`
y navegar a `/checkout` conserva los mismos productos. No es necesario
enviar el pedido ni realizar un pago.
