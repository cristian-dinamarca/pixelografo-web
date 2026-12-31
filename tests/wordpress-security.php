<?php
/**
 * Regresiones de seguridad del plugin astro-headless-auth. Crea datos de prueba:
 * ejecutar solo en una instalación desechable, con WooCommerce activo:
 *   wp --allow-root eval-file - < tests/wordpress-security.php
 */
$host = (string) wp_parse_url(home_url(), PHP_URL_HOST);
if ($host !== 'localhost' && !preg_match('/(^|\.)example\.com$/', $host)) {
    fwrite(STDERR, "Solo se permite en localhost o example.com, no en {$host}.\n");
    exit(1);
}

$mails = [];
add_filter('pre_wp_mail', function ($null, $mail) use (&$mails) { $mails[] = $mail; return true; }, 10, 2);

$check = function ($condition, $label) {
    if (!$condition) { fwrite(STDERR, "FALLA: {$label}\n"); exit(1); }
    echo "OK: {$label}\n";
};
$call = function ($method, $path, $body = [], $token = null) {
    if ($token) $_SERVER['HTTP_AUTHORIZATION'] = "Bearer {$token}"; else unset($_SERVER['HTTP_AUTHORIZATION']);
    $request = new WP_REST_Request($method, "/astro/v1{$path}");
    $request->set_header('Content-Type', 'application/json');
    $request->set_body(wp_json_encode($body));
    $response = rest_do_request($request);
    return [$response->get_status(), $response->get_data()];
};
$private = function ($name, ...$args) {
    $method = new ReflectionMethod('Astro_Headless_Auth', $name);
    return $method->invoke(null, ...$args);
};

$run = strtolower(wp_generate_password(8, false));
$victim = "victima-{$run}@example.com";
$address = ['first_name' => 'Ana', 'last_name' => 'Prueba', 'address_1' => 'Calle 1', 'city' => 'Providencia', 'state' => 'CL-RM', 'email' => $victim, 'phone' => '1'];
$product = new WC_Product_Simple();
$product->set_name('Producto de prueba');
$product->set_regular_price('990000');
$product->save();
$make_order = function ($status = 'pending') use ($product, $address) {
    $order = wc_create_order();
    $order->add_product($product, 1);
    $order->set_address($address, 'billing');
    $order->calculate_totals();
    $order->set_status($status);
    $order->save();
    return $order;
};

// Medios de pago: desactivados no, habilitados sí.
$gateways = WC_Payment_Gateways::instance()->payment_gateways();
$pay = function ($order, $gateway) use ($call, $address) {
    return $call('POST', "/guest/orders/{$order->get_id()}/pay", ['order_key' => $order->get_order_key(), 'payment_method' => $gateway, 'billing_address' => $address, 'shipping_address' => $address])[0];
};
foreach (['cod', 'bacs', 'cheque'] as $id) {
    $gateways[$id]->enabled = 'no';
    $order = $make_order();
    $status = $pay($order, $id);
    $check($status === 400 && wc_get_order($order->get_id())->get_status() === 'pending', "medio desactivado {$id} no procesa el pedido");
}
$gateways['bacs']->enabled = 'yes';
$order = $make_order();
$check($pay($order, 'bacs') === 200 && wc_get_order($order->get_id())->get_status() === 'on-hold', 'medio habilitado sigue funcionando');
$gateways['bacs']->enabled = 'no';

// Datos fiscales y direcciones.
$fiscal = function ($order, $street) use ($call, $address) {
    return $call('POST', '/order-fiscal-data', ['order_id' => $order->get_id(), 'order_key' => $order->get_order_key(), 'fiscal_document' => ['type' => 'boleta'], 'billing_address' => $address, 'shipping_address' => ['address_1' => $street] + $address])[0];
};
$order = $make_order('processing');
$check($fiscal($order, 'Primera') === 200, 'pedido recién creado recibe sus datos');
$check($fiscal($order, 'Otra') === 409 && wc_get_order($order->get_id())->get_shipping_address_1() === 'Primera', 'pedido pagado no admite otra dirección');
$check($fiscal($make_order(), 'Primera') === 200, 'pedido pendiente admite cambios');

// Cambio de correo y pedidos ajenos.
$user_id = wp_create_user("cliente-{$run}", wp_generate_password(), "cliente-{$run}@example.com");
$token = $private('issue_session', $user_id);
$order = $make_order();
$profile = ['first_name' => 'Luis', 'last_name' => 'Prueba', 'email' => $victim];
[$status, $data] = $call('PUT', '/auth/profile', $profile, $token);
$check($status === 403 && $data['code'] === 'astro_email_verification_required', 'cambiar el correo exige un código');
$check($call('PUT', '/auth/profile', $profile + ['email_code' => '000000'], $token)[0] === 403, 'código incorrecto rechazado');
$check(get_user_by('id', $user_id)->user_email === "cliente-{$run}@example.com", 'el correo no cambió');
$check($call('PUT', '/auth/profile', ['email' => "cliente-{$run}@example.com"] + $profile, $token)[0] === 200, 'editar el nombre no pide código');
$code = $private('create_email_code', $victim);
$check($call('PUT', '/auth/profile', $profile + ['email_code' => $code], $token)[0] === 200, 'código correcto cambia el correo');
$check($call('POST', '/auth/orders/claim', ['order_id' => $order->get_id()], $token)[0] === 404, 'reclamar exige la clave del pedido');
$check($call('POST', '/auth/orders/claim', ['order_id' => $order->get_id(), 'order_key' => $order->get_order_key()], $token)[0] === 200, 'reclamar con la clave funciona');

// Límite de códigos: por correo, no para toda la tienda.
$statuses = [];
for ($i = 0; $i < 7; $i++) $statuses[] = $call('POST', '/auth/code/request', ['email' => "c{$i}-{$run}@example.com"])[0];
$check($statuses === array_fill(0, 7, 200), 'siete clientes distintos reciben su código');
for ($i = 0; $i < 5; $i++) $last = $call('POST', '/auth/code/request', ['email' => "c0-{$run}@example.com"])[0];
$check($last === 429, 'un mismo correo sigue limitado');

// Recordatorios de carrito.
global $wpdb;
$table = $wpdb->prefix . 'astro_checkouts';
update_option('timezone_string', 'America/Santiago');
$cart = [['id' => $product->get_id(), 'quantity' => 1]];
$save = function ($email, $token = '') use ($call, $cart) {
    return $call('POST', '/checkout-session', ['token' => $token, 'email' => $email, 'cart' => $cart, 'billing' => ['first_name' => 'Visita sitio-falso.example']])[1]['token'];
};
$age = function ($token) use ($wpdb, $table) {
    $wpdb->update($table, ['updated_at' => gmdate('Y-m-d H:i:s', current_time('timestamp') - 2 * HOUR_IN_SECONDS)], ['token' => $token]);
};
$row = function ($token) use ($wpdb, $table) { return $wpdb->get_row($wpdb->prepare("SELECT * FROM {$table} WHERE token = %s", $token)); };
$mails = [];
$first = $save($victim);
Astro_Headless_Auth::process_abandoned_checkouts();
$check(count($mails) === 0, 'un carrito recién guardado no genera correo');
$age($first);
$second = $save($victim); $age($second);
Astro_Headless_Auth::process_abandoned_checkouts();
$check(count($mails) === 1, 'tras una hora se envía un solo correo por dirección');
$check(!str_contains($mails[0]['message'], 'sitio-falso'), 'el correo no incluye texto de un invitado');

$order = $make_order();
$third = $save("otra-{$run}@example.com");
$call('POST', '/checkout-session/submitted', ['token' => $third, 'order_id' => $order->get_id()]);
$order->update_status('failed');
$check($row($third)->status === 'active', 'un pago fallido reactiva el recordatorio');
$call('POST', '/checkout-session/submitted', ['token' => $third, 'order_id' => $order->get_id()]);
$order->update_status('processing');
$order->update_status('cancelled');
$check($row($third)->status === 'completed', 'una compra pagada y cancelada no genera recordatorios');
$check($save("otra-{$run}@example.com", $third) !== $third && $row($third)->status === 'completed', 'una compra terminada no se reabre');
echo "Plugin: pagos, perfiles, pedidos y recordatorios OK\n";
