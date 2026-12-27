# Pixelógrafo completo en Coolify

Compose incluye tres servicios: `web` (Astro/Node), `wordpress` (WordPress con WooCommerce) y `db` (MariaDB). Crea una instalación nueva, sin importar productos, pedidos, clientes ni claves de pago de la tienda anterior.

## Configurar en Coolify

1. Crea una aplicación desde el repositorio privado `cristian-dinamarca/pixelografo-web`, rama `main`, con GitHub App o deploy key.
2. Selecciona **Docker Compose**, Base Directory `/` y ubicación `/docker-compose.yml`.
3. Antes de desplegar, configura estas variables:

   | Variable | Valor |
   | --- | --- |
   | `PUBLIC_SITE_URL` | URL HTTPS de Astro, por ejemplo `https://tienda.example.com` |
   | `PUBLIC_WOOCOMMERCE_URL` | URL HTTPS del nuevo WordPress, por ejemplo `https://backend.example.com` |
   | `WORDPRESS_ADMIN_USER` | Usuario administrador nuevo |
   | `WORDPRESS_ADMIN_PASSWORD` | Contraseña larga y única del administrador; marcar secreta |
   | `WORDPRESS_ADMIN_EMAIL` | Correo del administrador |
   | `DB_PASSWORD` | Contraseña larga y única para WordPress/MariaDB; marcar secreta |
   | `DB_ROOT_PASSWORD` | Otra contraseña larga y única para root de MariaDB; marcar secreta |

   Las dos URLs públicas se pasan como argumentos de compilación de Astro: **reconstruye `web` si cambian**. Nunca pongas claves en variables `PUBLIC_`. Las contraseñas permanecen en Coolify, no en Git. Los valores del administrador solo se usan al instalar: cambiarlos después no cambia la cuenta existente. Cambiar contraseñas de MariaDB requiere actualizar también la base de datos, no basta editar la variable.
4. Asocia el dominio de la tienda al servicio `web`, puerto **3000** (`https://tienda.example.com:3000` en Domains), y el subdominio de backend a `wordpress`, puerto **80** (`https://backend.example.com:80`). En las variables `PUBLIC_`, las URLs van sin estos puertos internos.
5. Apunta ambos dominios al VPS y habilita HTTPS en el proxy de Coolify. El Compose no publica puertos del host, y la base de datos no lleva dominio.
6. Despliega. MariaDB debe estar saludable antes de que WordPress instale el sitio; Apache se inicia después de instalar y activar los plugins. El primer inicio tarda más.
7. Accede a `https://backend.example.com/wp-admin/` con el usuario nuevo. Verifica enlaces permanentes, país, moneda, impuestos y despacho. La instalación configura CLP, cero decimales, Chile/RM y America/Santiago; el catálogo empieza vacío.
8. Crea tus categorías, productos y variaciones en WooCommerce. Edita la portada en **Ajustes → Pixelógrafo**.

Flujo de dominio y puertos: [documentación de Docker Compose de Coolify](https://coolify.io/docs/applications/builds/docker-compose).

## Qué se instala

- Imagen oficial WordPress con PHP 8.3/Apache y WP-CLI.
- WooCommerce estable descargado al construir la imagen WordPress.
- Plugins propios `astro-headless-auth`, `astro-woocommerce-headless-bridge` y `pixelografo-site`, versionados en este repositorio. Los dos primeros se incorporaron desde el WordPress local `tienda`.
- Instalación idempotente: al reiniciar no vuelve a crear el administrador ni reinicia los ajustes. Los plugins propios se sincronizan desde la imagen en cada inicio. Los productos, medios y pedidos permanecen en los volúmenes.
- No activa un medio de pago ni SMTP. **Configura y prueba el correo transaccional y Webpay antes de aceptar compras**. El acceso por código requiere que WordPress pueda entregar correo. Para Webpay instala el plugin oficial y configura tus credenciales, modo de integración/producción y retornos. Los secretos no forman parte de la imagen.
- El backend queda con `blog_public=0` para desalentar indexación, aunque sus endpoints de catálogo y contenido siguen siendo públicos. El frontend es el sitio orientado a clientes.

## Persistencia y recursos

Volúmenes: `database` para MariaDB, `wordpress` para archivos y subidas, `sessions` para el adaptador Node. Haz copias de la base de datos **y** de `wp-content` antes de actualizar. No uses `docker compose down -v` en producción: elimina los datos.

Límites predeterminados: web `768m`, WordPress `768m`, MariaDB `512m`. Puedes cambiarlos con `WEB_MEMORY_LIMIT`, `WORDPRESS_MEMORY_LIMIT`, `DB_MEMORY_LIMIT`; `WEB_CPUS` vale `0.75`. Reserva recursos para Coolify y el sistema. El build puede necesitar más memoria que el contenedor en ejecución; evita despliegues simultáneos en el VPS y usa un servidor de build si hace falta.

`/api/health` verifica el proceso Astro. El healthcheck WordPress verifica que Apache esté sirviendo; para comprobar catálogo y plugins consulta `/wp-json/wc/store/v1/products` y `/wp-json/pixelografo/v1/site` con ambos dominios ya configurados.

## Actualizar

Haz push y despliega desde Coolify. GitHub Actions comprueba Node, Compose, imagen web e instalación nueva de WordPress/WooCommerce. Para actualizar WordPress o WooCommerce de una instalación existente, haz backup y usa sus actualizaciones de administración/WP-CLI; el volumen conserva las versiones instaladas. Los plugins propios se actualizan con la imagen del proyecto.

Para validar el Compose fuera de Coolify, configura todas las variables de `.env.example` y ejecuta `docker compose config --quiet`. Arrancar manualmente requiere un proxy HTTPS propio para los dos dominios.
