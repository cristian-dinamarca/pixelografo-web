# Pixelógrafo Web en Coolify

Esta configuración ejecuta únicamente el sitio Astro/Node. WooCommerce y WordPress siguen en su alojamiento actual. No instala bases de datos, Cloudflare ni un SaaS.

## Configurar la aplicación

1. En tu proyecto de Coolify crea una aplicación desde el repositorio privado `cristian-dinamarca/pixelografo-web`, mediante tu GitHub App o una deploy key con acceso de lectura. Selecciona `main`.
2. Usa el build pack **Docker Compose**, Base Directory `/` y Docker Compose Location `/docker-compose.yml`.
3. Configura estas variables de entorno en Coolify antes de desplegar:

   | Variable | Valor |
   | --- | --- |
   | `PUBLIC_SITE_URL` | URL pública final, por ejemplo `https://tienda.example.com`, sin `:3000` |
   | `PUBLIC_WOOCOMMERCE_URL` | URL HTTPS del WordPress con WooCommerce y los plugins de integración |
   | `WEB_MEMORY_LIMIT` | Opcional, predeterminado `768m` |
   | `WEB_CPUS` | Opcional, predeterminado `0.75` |

   Las dos variables `PUBLIC_` se pasan como argumentos de compilación. No incluyas contraseñas ni claves en ellas. Debes **reconstruir la imagen** si cambias alguna; reiniciar el contenedor no basta.
4. En el servicio `web`, configura el dominio con el puerto interno **3000**, por ejemplo `https://tienda.example.com:3000`. El navegador seguirá accediendo por HTTPS normal, sin escribir ese puerto. En `PUBLIC_SITE_URL` usa el dominio sin puerto.
5. Apunta el DNS del dominio a la IP del VPS y comprueba que el proxy de Coolify tenga acceso a HTTP/HTTPS. Coolify se encarga del certificado. No necesitas publicar el puerto 3000 del host: el Compose lo expone solo a la red Docker.
6. Despliega y comprueba los logs de `web`. El contenedor debe quedar `healthy`; `/api/health` devuelve `{"status":"ok"}`. Prueba después catálogo, acceso y carrito: el healthcheck confirma el proceso web, no la disponibilidad de WooCommerce.

La configuración sigue el flujo de [Docker Compose desde Git en Coolify](https://coolify.io/docs/applications/builds/docker-compose).

## Funcionamiento

- Imagen multietapa basada en Node 22; ejecución con usuario `node`, sin root.
- Inicio directo de `dist/server/entry.mjs` y parada de procesos mediante `init: true`.
- Reinicio automático, logs rotados y límites de recursos configurables para compartir el VPS con Coolify.
- Volumen `sessions` para el almacenamiento de sesión del adaptador Node. Las cuentas, pedidos y carritos de WooCommerce permanecen en WordPress.
- No se copian `.env`, credenciales, dependencias locales ni archivos generados a la imagen.
- El build limita el heap de Node a 1 GiB. Los límites de Compose se aplican al contenedor en ejecución, no al proceso de build; revisa memoria y espacio libre del VPS al compilar. Puedes usar un servidor de build separado si necesitas evitar competir con el sitio en producción.

## Actualizar

Haz push a `main` y despliega la nueva revisión desde Coolify, o activa sus despliegues automáticos con GitHub. GitHub Actions verifica el código, pero no despliega el sitio.

## Validar Compose manualmente

Con las URLs configuradas en el entorno del servidor:

```sh
docker compose config --quiet
docker compose build
```

Usa Coolify para arrancar, enrutar y actualizar el servicio. Si usas Compose fuera de Coolify, necesitarás un proxy propio para dar acceso público; este archivo no publica puertos del host.
