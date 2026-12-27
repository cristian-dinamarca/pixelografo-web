<?php
/**
 * Plugin Name: Astro WooCommerce Headless Bridge
 * Description: Adapts WooCommerce payment/order return URLs for an Astro headless frontend.
 * Version: 0.2.0
 * Requires PHP: 8.2
 * Requires Plugins: woocommerce
 */

defined('ABSPATH') || exit;

function astro_headless_url(): string {
    if (defined('ASTRO_HEADLESS_URL') && ASTRO_HEADLESS_URL) return rtrim(ASTRO_HEADLESS_URL, '/');
    if (defined('ASTRO_FRONTEND_URL') && ASTRO_FRONTEND_URL) return rtrim(ASTRO_FRONTEND_URL, '/');
    return 'http://localhost:4321';
}

// All gateways (Webpay, Mercado Pago, etc.) return to the Astro success page.
add_filter('woocommerce_get_checkout_order_received_url', function ($url, $order) {
    $frontend = astro_headless_url();
    if (!$frontend || !$order instanceof WC_Order) return $url;

    return add_query_arg([
        'order_id' => $order->get_id(),
        'key' => $order->get_order_key(),
    ], $frontend . '/pago/exito');
}, 10, 2);

// Transbank sends some failures back to the WooCommerce checkout URL.
add_filter('wp_redirect', function ($location, $status) {
    $frontend = astro_headless_url();
    if (!$frontend || !is_string($location)) return $location;

    $parts = wp_parse_url($location);
    if (empty($parts['query'])) return $location;

    parse_str($parts['query'], $query);
    if (!isset($query['transbank_status'])) return $location;

    return add_query_arg([
        'status' => sanitize_text_field((string) $query['transbank_status']),
    ], $frontend . '/pago/error');
}, 10, 2);
