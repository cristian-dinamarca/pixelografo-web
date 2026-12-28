#!/bin/bash
set -euo pipefail
cd /var/www/html
wpcli() { wp --allow-root "$@"; }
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
# WP-CLI runs as root during bootstrap; Apache must own media/import uploads.
mkdir -p wp-content/uploads
chown -R www-data:www-data wp-content/uploads
wpcli rewrite flush --hard
exec apache2-foreground-original "$@"
