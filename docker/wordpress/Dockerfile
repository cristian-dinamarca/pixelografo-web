FROM wordpress:cli-php8.3 AS cli
FROM wordpress:php8.3-apache
# Coolify routes to this internal port; Apache must listen on it too.
RUN sed -i 's/^Listen 80$/Listen 3000/' /etc/apache2/ports.conf \
    && sed -i 's/<VirtualHost \*:80>/<VirtualHost *:3000>/g' /etc/apache2/sites-available/*.conf
EXPOSE 3000
COPY --from=cli /usr/local/bin/wp /usr/local/bin/wp
RUN apt-get update && apt-get install -y --no-install-recommends unzip \
    && rm -rf /var/lib/apt/lists/* \
    && curl -fsSL https://downloads.wordpress.org/plugin/woocommerce.latest-stable.zip -o /tmp/woocommerce.zip \
    && unzip -q /tmp/woocommerce.zip -d /usr/src/wordpress/wp-content/plugins \
    && rm /tmp/woocommerce.zip
COPY integrations/wordpress/astro-headless-auth /opt/pixelografo/astro-headless-auth
COPY integrations/wordpress/astro-woocommerce-headless-bridge /opt/pixelografo/astro-woocommerce-headless-bridge
COPY integrations/wordpress/pixelografo-site /opt/pixelografo/pixelografo-site
RUN mv /usr/local/bin/apache2-foreground /usr/local/bin/apache2-foreground-original
COPY --chmod=755 docker/wordpress/bootstrap.sh /usr/local/bin/apache2-foreground
