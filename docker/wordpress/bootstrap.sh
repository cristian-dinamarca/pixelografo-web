#!/bin/bash
set -euo pipefail
cd /var/www/html
# PHP's default 128 MB is not enough to load WooCommerce reliably from WP-CLI.
wpcli() { php -d memory_limit=384M "$(command -v wp)" --allow-root "$@"; }
# The official entrypoint has already prepared WordPress and wp-config.php.
if ! wpcli core is-installed >/dev/null 2>&1; then
  : "${WORDPRESS_ADMIN_USER:?Required for first install}"
  : "${WORDPRESS_ADMIN_PASSWORD:?Required for first install}"
  : "${WORDPRESS_ADMIN_EMAIL:?Required for first install}"
  wpcli core install --url="$WORDPRESS_PUBLIC_URL" --title="Pixelógrafo" \
    --admin_user="$WORDPRESS_ADMIN_USER" --admin_email="$WORDPRESS_ADMIN_EMAIL" \
    --skip-email --prompt=admin_password <<< "$WORDPRESS_ADMIN_PASSWORD"
  wpcli option update timezone_string America/Santiago
  wpcli option update permalink_structure '/%postname%/'
  wpcli option update blog_public 0
  wpcli option update woocommerce_currency CLP
  wpcli option update woocommerce_price_num_decimals 0
  wpcli option update woocommerce_default_country 'CL:RM'
fi
# Sync reviewed project plugins on each deployment, leaving uploads untouched.
for plugin in astro-headless-auth astro-woocommerce-headless-bridge pixelografo-site; do
  mkdir -p "wp-content/plugins/$plugin"
  cp -a "/opt/pixelografo/$plugin/." "wp-content/plugins/$plugin/"
done
if [ ! -f wp-content/plugins/woocommerce/woocommerce.php ]; then
  cp -a /usr/src/wordpress/wp-content/plugins/woocommerce wp-content/plugins/
fi
chown -R www-data:www-data wp-content/plugins/astro-headless-auth wp-content/plugins/astro-woocommerce-headless-bridge wp-content/plugins/pixelografo-site wp-content/plugins/woocommerce
wpcli plugin activate woocommerce astro-headless-auth astro-woocommerce-headless-bridge pixelografo-site
# Spanish (Chile), once per site: an administrator can still change it later.
# A failed download never blocks startup; it is retried on the next one.
if [ "$(wpcli option get pixelografo_language_ready 2>/dev/null || true)" != "es_CL" ]; then
  if wpcli language core install es_CL && wpcli language plugin install woocommerce es_CL \
    && wpcli site switch-language es_CL; then
    wpcli option update pixelografo_language_ready es_CL
  else
    echo "Aviso: no se pudo instalar el español de Chile; se reintentará en el próximo inicio." >&2
  fi
fi
mkdir -p wp-content/languages
chown -R www-data:www-data wp-content/languages
# WP-CLI runs as root during bootstrap; Apache must own media/import uploads.
mkdir -p wp-content/uploads
chown -R www-data:www-data wp-content/uploads
wpcli rewrite flush --hard
exec apache2-foreground-original "$@"
