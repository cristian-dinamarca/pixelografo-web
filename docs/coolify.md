# Pixelógrafo completo en Coolify

Compose incluye tres servicios: `web` (Astro/Node), `wordpress` (WordPress con WooCommerce) y `db` (MariaDB). Crea una instalación nueva, sin importar productos, pedidos, clientes ni claves de pago de la tienda anterior.

## Imágenes construidas en GitHub

GitHub Actions construye, verifica y publica estas imágenes privadas en GHCR en cada push a `main`:

- `ghcr.io/cristian-dinamarca/pixelografo-web:main`
- `ghcr.io/cristian-dinamarca/pixelografo-wordpress:main`

También publica ambas con `sha-<commit completo>`. El Compose de producción solo contiene `image:` y `pull_policy: always`: Coolify descarga las imágenes, sin compilar Astro ni WordPress en el VPS. MariaDB usa su imagen oficial. Las imágenes se construyen para Linux amd64, la arquitectura del VPS KVM1.

En **GitHub → Settings → Secrets and variables → Actions → Variables**, configura `PUBLIC_SITE_URL=https://pixelografo.cl` y `PUBLIC_WOOCOMMERCE_URL=https://admin.pixelografo.cl`. Son URLs públicas, no secretos. Actions usa su `GITHUB_TOKEN` con permiso `packages: write` para publicar; no requiere un token personal para ese paso.

Antes del primer despliegue, espera a que el workflow **Verifica, publica y despliega Pixelógrafo** termine correctamente. En Coolify registra el acceso privado a GHCR en **Servers → tu servidor → Registries** (o **Registries**), con registro `ghcr.io`, usuario `cristian-dinamarca` y un token personal clásico de GitHub con permiso `read:packages` y acceso a ambos paquetes. En versiones sin esa pantalla, ejecuta `docker login ghcr.io` en el servidor con el usuario SSH que usa Coolify. No guardes ese token en el Compose ni en Git.

Referencias: [publicación en GHCR](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry) y [acceso a registros privados desde Coolify](https://coolify.io/docs/applications/builds/docker-registries).

## Despliegue automático desde Actions

El último paso del workflow solicita el despliegue mediante el webhook autenticado de Coolify, después de verificar y publicar ambas imágenes. Configura en **GitHub → Settings → Secrets and variables → Actions → Secrets**:

- `COOLIFY_WEBHOOK`: copia **Deploy webhook URL** desde **Webhooks** de esta aplicación en Coolify.
- `COOLIFY_TOKEN`: crea un token de API con permiso **Deploy** en **Keys & Tokens → API Tokens** de Coolify.

En una instancia propia, habilita el acceso API si está desactivado. No publiques estos valores ni los agregues al repositorio. El endpoint debe ser accesible desde los runners de GitHub.

Desactiva el despliegue directo por push de Coolify para que no se adelante a la publicación. Mantén `IMAGE_TAG=main` para seguir las imágenes que publica este workflow; si fijas una etiqueta `sha-...`, el webhook seguirá desplegando esa versión hasta que cambies la variable.

Si faltan secretos o el endpoint devuelve un error, Actions falla en el paso de despliegue y conserva las imágenes ya publicadas. Una respuesta HTTP correcta confirma que Coolify aceptó la solicitud, no que los contenedores terminaron de arrancar: revisa el resultado final en Coolify.

Referencia: [GitHub Actions con Coolify](https://coolify.io/docs/applications/sources/github/actions).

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

   Las dos URLs públicas deben coincidir con las variables de GitHub. Astro las incorpora durante la compilación en Actions: **si cambian, actualízalas también en GitHub y ejecuta de nuevo el workflow**. Nunca pongas claves en variables `PUBLIC_`. Las contraseñas permanecen en Coolify, no en Git. Los valores del administrador solo se usan al instalar: cambiarlos después no cambia la cuenta existente. Cambiar contraseñas de MariaDB requiere actualizar también la base de datos, no basta editar la variable.
4. Asocia el dominio de la tienda al servicio `web`, puerto **3000** (`https://tienda.example.com:3000` en Domains), y el subdominio de backend a `wordpress`, puerto **80** (`https://backend.example.com:80`). En las variables `PUBLIC_`, las URLs van sin estos puertos internos.
5. Apunta ambos dominios al VPS y habilita HTTPS en el proxy de Coolify. El Compose no publica puertos del host, y la base de datos no lleva dominio.
6. Cuando las imágenes estén publicadas y el servidor autenticado en GHCR, despliega. MariaDB debe estar saludable antes de que WordPress instale el sitio; Apache se inicia después de instalar y activar los plugins. El primer inicio tarda más.
7. Accede a `https://backend.example.com/wp-admin/` con el usuario nuevo. Verifica enlaces permanentes, país, moneda, impuestos y despacho. La instalación configura CLP, cero decimales, Chile/RM y America/Santiago; el catálogo empieza vacío.
8. Crea tus categorías, productos y variaciones en WooCommerce. Edita la portada en **Ajustes → Pixelógrafo**.

Flujo de dominio y puertos: [documentación de Docker Compose de Coolify](https://coolify.io/docs/applications/builds/docker-compose).

## Qué se instala

- Imagen oficial WordPress con PHP 8.3/Apache y WP-CLI.
- WooCommerce estable descargado al construir la imagen WordPress.
- Plugins propios `astro-headless-auth`, `astro-woocommerce-headless-bridge` y `pixelografo-site`, versionados en este repositorio. Los dos primeros se incorporaron desde el WordPress local `tienda`.
- Instalación idempotente: al reiniciar no vuelve a crear el administrador ni reinicia los ajustes. Los plugins propios se sincronizan desde la imagen en cada inicio. Los productos, medios y pedidos permanecen en los volúmenes.
- Español de Chile para WordPress, WooCommerce y sus correos. Se configura una sola vez por sitio; después puedes cambiarlo en **Ajustes → Generales**.
- No activa un medio de pago, y el correo necesita las variables de [Correo saliente](#correo-saliente). **Configura y prueba el correo transaccional y Webpay antes de aceptar compras**. El acceso por código requiere que WordPress pueda entregar correo. Para Webpay instala el plugin oficial y configura tus credenciales, modo de integración/producción y retornos. Los secretos no forman parte de la imagen.
- El backend queda con `blog_public=0` para desalentar indexación, aunque sus endpoints de catálogo y contenido siguen siendo públicos. El frontend es el sitio orientado a clientes.

## Correo saliente

El contenedor no puede enviar correos por sí solo. Sin esta configuración no llegan los códigos de acceso ni los avisos de pedidos. En **Environment Variables**, como variables de runtime:

| Variable | Valor |
| --- | --- |
| `SMTP_HOST` | Servidor de correo saliente, por ejemplo `mail.example.com` |
| `SMTP_PORT` | `465` (TLS directo, por defecto) o `587` (STARTTLS) |
| `SMTP_USER` | Casilla completa que envía, por ejemplo `tienda@example.com` |
| `SMTP_PASSWORD` | Contraseña de esa casilla; marcar secreta y literal si contiene `$` |
| `SMTP_FROM` | Opcional: remitente, si es distinto de `SMTP_USER` |

Pulsa **Redeploy** y pide un código en `/login` para comprobarlo. Si falla, el motivo aparece en los registros del servicio `wordpress`, en la línea que contiene `SMTP`.

## Contraseña temporal del sitio

En Coolify → proyecto Pixelógrafo → production → aplicación pixelografo-web → **Environment Variables**, configura estas variables de runtime del servicio `web` y guarda:

- **Sitio público:** `SITE_ACCESS_ENABLED=false`.
- **Sitio con contraseña:** `SITE_ACCESS_ENABLED=true` y `SITE_ACCESS_PASSWORD` con una contraseña no vacía, marcada como secreta.

Después pulsa **Redeploy** para aplicar el cambio. Puedes conservar `SITE_ACCESS_PASSWORD` al desactivar el acceso privado: el interruptor `false` evita solicitarla. El Compose deja el sitio público por defecto.

Usa una contraseña larga y única (al menos 16 caracteres). El Compose la pasa al contenedor sin incorporarla a la imagen: no la configures como variable `PUBLIC_`, ni la guardes en GitHub o Git.

Con el interruptor activo y una contraseña no vacía, `/acceso` solicita la contraseña antes de servir cualquier página o API de Astro. Una cookie firmada, HttpOnly y Secure en producción recuerda el acceso por 30 días; no se prolonga al navegar. Cambiar la contraseña invalida las cookies existentes. Hay un límite de diez intentos fallidos por dirección de conexión cada quince minutos, almacenado en memoria del proceso; se reinicia al reiniciar el contenedor. El healthcheck `/api/health` sigue público.

Para publicar la tienda, configura `SITE_ACCESS_ENABLED=false` y vuelve a desplegar. Con el acceso privado apagado, `/acceso` redirige al sitio. Esta protección cubre el sitio Astro, no el acceso directo al backend WordPress, sus endpoints ni los archivos estáticos públicos. Mientras esté activa, las respuestas de Astro llevan `noindex` y `no-store`.

## Persistencia y recursos

Volúmenes: `database` para MariaDB, `wordpress` para archivos y subidas, `sessions` para el adaptador Node. Haz copias de la base de datos **y** de `wp-content` antes de actualizar. No uses `docker compose down -v` en producción: elimina los datos.

Límites predeterminados: web `768m`, WordPress `768m`, MariaDB `512m`. Puedes cambiarlos con `WEB_MEMORY_LIMIT`, `WORDPRESS_MEMORY_LIMIT`, `DB_MEMORY_LIMIT`; `WEB_CPUS` vale `0.75`. Reserva recursos para Coolify y el sistema. Las compilaciones se ejecutan en GitHub; el VPS solo necesita recursos para descargar las imágenes y ejecutar los servicios.

`/api/health` verifica el proceso Astro. El healthcheck WordPress verifica que Apache esté sirviendo; para comprobar catálogo y plugins consulta `/wp-json/wc/store/v1/products` y `/wp-json/pixelografo/v1/site` con ambos dominios ya configurados.

## Actualizar

Haz push: Actions verifica y publica las imágenes y luego solicita el despliegue en Coolify mediante el webhook configurado. GitHub Actions comprueba Node, Compose, imagen web e instalación nueva de WordPress/WooCommerce antes de publicar ambas imágenes. No actives un despliegue inmediato por push que se adelante a la publicación: ese despliegue podría descargar la versión anterior de `main`.

Por defecto `IMAGE_TAG=main` descarga la última versión verificada en cada despliegue. Para fijar una versión o volver a una anterior, configura en Coolify `IMAGE_TAG=sha-<commit completo publicado>` y vuelve a desplegar; se selecciona la misma versión para web y WordPress. Volver a una imagen anterior no revierte migraciones de la base de datos. Para actualizar WordPress o WooCommerce de una instalación existente, haz backup y usa sus actualizaciones de administración/WP-CLI; el volumen conserva las versiones instaladas. Los plugins propios se actualizan con la imagen del proyecto.

Para validar el Compose fuera de Coolify, configura todas las variables de `.env.example` y ejecuta `docker compose config --quiet`. Arrancar manualmente requiere un proxy HTTPS propio para los dos dominios.

## Historial de GitHub Actions

Al finalizar el workflow, incluso si falla la verificación o el despliegue, un job de limpieza conserva las dos ejecuciones más recientes de `ci.yml` y elimina las anteriores que ya terminaron. No elimina ejecuciones en curso. Usa el `GITHUB_TOKEN` con permiso `actions: write`, sin secretos adicionales. La eliminación incluye sus logs y artefactos de Actions; las imágenes publicadas en GHCR y los datos de Coolify permanecen.
