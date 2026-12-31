<?php
/**
 * Plugin Name: Astro Headless Auth
 * Description: Server-side session authentication bridge between an Astro frontend and WordPress/WooCommerce.
 * Version: 3.10.0
 * Requires PHP: 7.4
 */

if (!defined('ABSPATH')) exit;

// Change this to the public Astro frontend URL in production.
if (!defined('ASTRO_FRONTEND_URL')) define('ASTRO_FRONTEND_URL', 'http://localhost:4321');

final class Astro_Headless_Auth {
    const NS = 'astro/v1';
    const META = '_astro_sessions';
    const TTL = 31536000; // 365 days, similar to modern Shopify customer sessions
    const CODE_RATE_LIMIT = 5; // Por correo.
    // Astro consulta desde una sola IP en nombre de todos los clientes: el tope
    // por IP debe ser holgado. Astro limita además a cada visitante.
    const CODE_IP_RATE_LIMIT = 60;
    const CODE_RATE_WINDOW = 900; // 15 minutes
    const CODE_TTL = 600; // 10 minutes
    const CODE_ATTEMPTS = 5;

    public static function init() {
        add_action('rest_api_init', [__CLASS__, 'routes']);
        add_filter('cron_schedules', [__CLASS__, 'cron_schedules']);
        add_action('astro_abandoned_checkout_cron', [__CLASS__, 'process_abandoned_checkouts']);
        add_action('woocommerce_payment_complete', [__CLASS__, 'mark_checkout_order_complete']);
        add_action('woocommerce_order_status_processing', [__CLASS__, 'mark_checkout_order_complete']);
        add_action('woocommerce_order_status_completed', [__CLASS__, 'mark_checkout_order_complete']);
        add_action('woocommerce_order_status_failed', [__CLASS__, 'mark_checkout_order_failed']);
        add_action('woocommerce_order_status_cancelled', [__CLASS__, 'mark_checkout_order_failed']);

        // Documento tributario en administración y correos WooCommerce.
        add_action('woocommerce_admin_order_data_after_billing_address', [__CLASS__, 'render_admin_fiscal_data'], 20, 1);
        add_action('woocommerce_email_customer_details', [__CLASS__, 'render_email_fiscal_data'], 15, 4);
        add_filter('woocommerce_email_styles', [__CLASS__, 'email_fiscal_styles'], 20, 2);

        // Configuración del documento tributario.
        add_action('admin_menu', [__CLASS__, 'register_fiscal_settings_page']);
        add_action('admin_init', [__CLASS__, 'register_fiscal_settings']);

        // Contenido configurable de la tienda.
        add_action('admin_menu', [__CLASS__, 'register_store_content_settings_page']);
        add_action('admin_init', [__CLASS__, 'register_store_content_settings']);
    }

    private static function checkout_table() {
        global $wpdb;
        return $wpdb->prefix . 'astro_checkouts';
    }

    public static function activate() {
        global $wpdb;

        require_once ABSPATH . 'wp-admin/includes/upgrade.php';

        $table = self::checkout_table();
        $charset = $wpdb->get_charset_collate();

        $sql = "CREATE TABLE {$table} (
            id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
            token varchar(64) NOT NULL,
            email varchar(190) NOT NULL DEFAULT '',
            user_id bigint(20) unsigned NOT NULL DEFAULT 0,
            cart_json longtext NULL,
            billing_json longtext NULL,
            status varchar(24) NOT NULL DEFAULT 'active',
            order_id bigint(20) unsigned NOT NULL DEFAULT 0,
            created_at datetime NOT NULL,
            updated_at datetime NOT NULL,
            abandoned_at datetime NULL,
            recovered_at datetime NULL,
            completed_at datetime NULL,
            recovery_email_sent_at datetime NULL,
            PRIMARY KEY  (id),
            UNIQUE KEY token (token),
            KEY email (email),
            KEY status_updated (status, updated_at),
            KEY order_id (order_id)
        ) {$charset};";

        dbDelta($sql);

        if (!wp_next_scheduled('astro_abandoned_checkout_cron')) {
            wp_schedule_event(time() + 300, 'astro_every_fifteen_minutes', 'astro_abandoned_checkout_cron');
        }
    }

    public static function deactivate() {
        $timestamp = wp_next_scheduled('astro_abandoned_checkout_cron');
        if ($timestamp) wp_unschedule_event($timestamp, 'astro_abandoned_checkout_cron');
    }

    public static function cron_schedules($schedules) {
        if (!isset($schedules['astro_every_fifteen_minutes'])) {
            $schedules['astro_every_fifteen_minutes'] = [
                'interval' => 15 * MINUTE_IN_SECONDS,
                'display' => 'Cada 15 minutos',
            ];
        }
        return $schedules;
    }

    private static function response_user($user) {
        $customer = function_exists('wc_get_customer') ? wc_get_customer($user->ID) : null;
        return [
            'id' => (int) $user->ID,
            'username' => $user->user_login,
            'email' => $user->user_email,
            'first_name' => get_user_meta($user->ID, 'first_name', true),
            'last_name' => get_user_meta($user->ID, 'last_name', true),
            'display_name' => $user->display_name,
            'billing' => $customer ? self::address($customer, 'billing') : self::user_address($user->ID, 'billing'),
            'shipping' => $customer ? self::address($customer, 'shipping') : self::user_address($user->ID, 'shipping'),
        ];
    }

    private static function address($customer, $type) {
        $get = $type === 'billing' ? 'get_billing' : 'get_shipping';
        return [
            'first_name' => $customer->{$get . '_first_name'}(),
            'last_name' => $customer->{$get . '_last_name'}(),
            'company' => $customer->{$get . '_company'}(),
            'address_1' => $customer->{$get . '_address_1'}(),
            'address_2' => $customer->{$get . '_address_2'}(),
            'city' => $customer->{$get . '_city'}(),
            'state' => $customer->{$get . '_state'}(),
            'postcode' => $customer->{$get . '_postcode'}(),
            'country' => $customer->{$get . '_country'}(),
            'phone' => $type === 'billing' ? $customer->get_billing_phone() : '',
            'email' => $type === 'billing' ? $customer->get_billing_email() : '',
        ];
    }

    private static function user_address($id, $type) {
        $prefix = $type . '_';
        $keys = ['first_name','last_name','company','address_1','address_2','city','state','postcode','country'];
        $out = [];
        foreach ($keys as $key) $out[$key] = get_user_meta($id, $prefix . $key, true);
        $out['phone'] = $type === 'billing' ? get_user_meta($id, 'billing_phone', true) : '';
        $out['email'] = $type === 'billing' ? get_user_meta($id, 'billing_email', true) : '';
        return $out;
    }

    private static function clean_email($email) { return sanitize_email($email); }


    private static function code_rate_key($type, $value) {
        return 'astro_code_rate_' . $type . '_' . hash('sha256', strtolower(trim((string)$value)));
    }

    private static function client_ip() {
        return isset($_SERVER['REMOTE_ADDR']) ? sanitize_text_field(wp_unslash($_SERVER['REMOTE_ADDR'])) : 'unknown';
    }

    private static function code_rate_allowed($email) {
        $email_key = self::code_rate_key('email', $email);
        $ip_key = self::code_rate_key('ip', self::client_ip());
        return (int)get_transient($email_key) < self::CODE_RATE_LIMIT && (int)get_transient($ip_key) < self::CODE_IP_RATE_LIMIT;
    }

    private static function code_rate_increment($email) {
        foreach ([self::code_rate_key('email', $email), self::code_rate_key('ip', self::client_ip())] as $key) {
            $count = (int)get_transient($key);
            set_transient($key, $count + 1, self::CODE_RATE_WINDOW);
        }
    }

    private static function code_transient_key($email) {
        return 'astro_login_code_' . hash('sha256', strtolower(trim((string)$email)));
    }

    private static function create_email_code($email) {
        $code = (string) random_int(100000, 999999);
        set_transient(self::code_transient_key($email), [
            'hash' => wp_hash_password($code),
            'expires' => time() + self::CODE_TTL,
            'attempts' => 0,
        ], self::CODE_TTL);
        return $code;
    }

    private static function consume_email_code($email, $code) {
        $key = self::code_transient_key($email);
        $stored = get_transient($key);
        if (!is_array($stored) || empty($stored['hash']) || empty($stored['expires'])) {
            return new WP_Error('astro_code_invalid', 'El código no es válido o expiró.', ['status'=>401]);
        }
        if ((int)$stored['expires'] <= time()) {
            delete_transient($key);
            return new WP_Error('astro_code_expired', 'El código no es válido o expiró.', ['status'=>401]);
        }
        $attempts = (int)($stored['attempts'] ?? 0) + 1;
        if ($attempts > self::CODE_ATTEMPTS) {
            delete_transient($key);
            return new WP_Error('astro_code_locked', 'Solicita un código nuevo.', ['status'=>429]);
        }
        if (!wp_check_password((string)$code, (string)$stored['hash'])) {
            $stored['attempts'] = $attempts;
            set_transient($key, $stored, max(1, (int)$stored['expires'] - time()));
            return new WP_Error('astro_code_invalid', 'El código no es correcto.', ['status'=>401]);
        }
        delete_transient($key);
        return true;
    }

    private static function send_email_code($email, $code) {
        $subject = 'Tu código para iniciar sesión';
        $message = '<p>Usa este código para iniciar sesión:</p>'
            . '<p style="font-size:32px;font-weight:700;letter-spacing:8px">' . esc_html($code) . '</p>'
            . '<p>Es válido durante 10 minutos y solo puede utilizarse una vez.</p>'
            . '<p>Si no solicitaste este código, ignora este mensaje.</p>';
        if (function_exists('WC') && WC()) {
            $mailer = WC()->mailer();
            $message = $mailer->wrap_message('Tu código de acceso', $message);
            return $mailer->send($email, $subject, $message, "Content-Type: text/html; charset=UTF-8\r\n");
        }
        return wp_mail($email, $subject, $message, ['Content-Type: text/html; charset=UTF-8']);
    }

    private static function unique_username_from_name($first, $last, $exclude_user_id = 0) {
        $first = sanitize_user(remove_accents((string)$first), true);
        $last  = sanitize_user(remove_accents((string)$last), true);

        $base = trim($first . '.' . $last, '.');
        if (!$base) $base = 'cliente';

        $candidate = $base;
        $i = 2;

        while ($existing = username_exists($candidate)) {
            if ((int)$existing === (int)$exclude_user_id) break;
            $candidate = $base . $i;
            $i++;
        }

        return $candidate;
    }

    private static function maybe_finalize_username($user_id, $first, $last) {
        $user = get_user_by('id', $user_id);
        if (!$user || !$first || !$last) return;

        if (strpos((string)$user->user_login, 'cliente_tmp_') !== 0) return;

        $username = self::unique_username_from_name($first, $last, $user_id);
        if (!$username || $username === $user->user_login) return;

        global $wpdb;
        $updated = $wpdb->update(
            $wpdb->users,
            [
                'user_login' => $username,
                'user_nicename' => sanitize_title($username),
            ],
            ['ID' => (int)$user_id],
            ['%s', '%s'],
            ['%d']
        );

        if ($updated !== false) clean_user_cache($user_id);
    }

    private static function create_customer_for_email($email) {
        $username = 'cliente_tmp_' . substr(hash('sha256', strtolower($email) . wp_salt('auth')), 0, 12);
        $base = $username;
        $i = 2;

        while (username_exists($username)) {
            $username = $base . '_' . $i;
            $i++;
        }

        $user_id = wp_create_user($username, wp_generate_password(32, true, true), $email);
        if (is_wp_error($user_id)) return $user_id;

        $u = new WP_User($user_id);
        if (get_role('customer')) $u->set_role('customer');

        update_user_meta($user_id, 'billing_email', $email);
        update_user_meta($user_id, 'billing_country', 'CL');
        update_user_meta($user_id, 'shipping_country', 'CL');

        return get_user_by('id', $user_id);
    }

    private static function issue_session($user_id) {
        $token = bin2hex(random_bytes(32));
        $hash = hash('sha256', $token);
        $key = '_astro_session_' . $hash;
        $expires = time() + self::TTL;
        update_user_meta($user_id, $key, $expires);

        $index = get_user_meta($user_id, self::META, true);
        if (!is_array($index)) $index = [];
        $now = time();
        $index = array_values(array_filter($index, function($item) use ($now) {
            return !empty($item['expires']) && (int) $item['expires'] > $now;
        }));
        $index[] = ['hash' => $hash, 'expires' => $expires];
        if (count($index) > 5) {
            $removed = array_shift($index);
            if (!empty($removed['hash'])) delete_user_meta($user_id, '_astro_session_' . $removed['hash']);
        }
        update_user_meta($user_id, self::META, $index);
        return $token;
    }

    private static function current_user() {
        $auth = isset($_SERVER['HTTP_AUTHORIZATION']) ? trim($_SERVER['HTTP_AUTHORIZATION']) : '';
        if (!preg_match('/^Bearer\s+(.+)$/i', $auth, $m)) {
            return new WP_Error('astro_auth_required', 'No autenticado.', ['status' => 401]);
        }

        $hash = hash('sha256', trim($m[1]));
        $key = '_astro_session_' . $hash;
        $users = get_users([
            'meta_key' => $key,
            'number' => 1,
            'fields' => 'all',
        ]);

        if (!$users) {
            return new WP_Error('astro_invalid_session', 'Sesión inválida o expirada.', ['status' => 401]);
        }

        $user = $users[0];
        $expires = (int) get_user_meta($user->ID, $key, true);
        if ($expires <= time()) {
            delete_user_meta($user->ID, $key);
            return new WP_Error('astro_invalid_session', 'Sesión inválida o expirada.', ['status' => 401]);
        }

        return $user;
    }

    private static function clear_sessions($user_id) {
        $index = get_user_meta($user_id, self::META, true);
        if (is_array($index)) {
            foreach ($index as $item) {
                if (!empty($item['hash'])) delete_user_meta($user_id, '_astro_session_' . $item['hash']);
            }
        }
        delete_user_meta($user_id, self::META);
    }

    public static function permission_auth() {
        return self::current_user();
    }

    private static function json_body($request) {
        $body = $request->get_json_params();
        return is_array($body) ? $body : [];
    }

    public static function routes() {
        register_rest_route(self::NS, '/auth/code/request', ['methods'=>'POST','callback'=>[__CLASS__,'code_request'],'permission_callback'=>'__return_true']);
        register_rest_route(self::NS, '/auth/code/verify', ['methods'=>'POST','callback'=>[__CLASS__,'code_verify'],'permission_callback'=>'__return_true']);
        register_rest_route(self::NS, '/auth/logout', ['methods'=>'POST','callback'=>[__CLASS__,'logout'],'permission_callback'=>[__CLASS__,'permission_auth']]);
        register_rest_route(self::NS, '/auth/me', ['methods'=>'GET','callback'=>[__CLASS__,'me'],'permission_callback'=>[__CLASS__,'permission_auth']]);
        register_rest_route(self::NS, '/auth/profile', ['methods'=>'PUT','callback'=>[__CLASS__,'profile'],'permission_callback'=>[__CLASS__,'permission_auth']]);
        register_rest_route(self::NS, '/auth/addresses', ['methods'=>'PUT','callback'=>[__CLASS__,'addresses'],'permission_callback'=>[__CLASS__,'permission_auth']]);
        register_rest_route(self::NS, '/auth/orders', ['methods'=>'GET','callback'=>[__CLASS__,'orders'],'permission_callback'=>[__CLASS__,'permission_auth']]);
        register_rest_route(self::NS, '/auth/orders/(?P<id>\d+)', ['methods'=>'GET','callback'=>[__CLASS__,'order'],'permission_callback'=>[__CLASS__,'permission_auth']]);
        register_rest_route(self::NS, '/auth/orders/(?P<id>\d+)/pay', ['methods'=>'POST','callback'=>[__CLASS__,'pay_order'],'permission_callback'=>[__CLASS__,'permission_auth']]);
        register_rest_route(self::NS, '/auth/orders/claim', ['methods'=>'POST','callback'=>[__CLASS__,'claim_order'],'permission_callback'=>[__CLASS__,'permission_auth']]);
        register_rest_route(self::NS, '/guest/orders/(?P<id>\d+)', ['methods'=>'GET','callback'=>[__CLASS__,'guest_order'],'permission_callback'=>'__return_true']);
        register_rest_route(self::NS, '/guest/orders/(?P<id>\d+)/pay', ['methods'=>'POST','callback'=>[__CLASS__,'pay_guest_order'],'permission_callback'=>'__return_true']);
        register_rest_route(self::NS, '/reviews/product/(?P<id>\d+)', ['methods'=>'GET','callback'=>[__CLASS__,'product_reviews'],'permission_callback'=>'__return_true']);
        register_rest_route(self::NS, '/reviews', ['methods'=>'POST','callback'=>[__CLASS__,'create_review'],'permission_callback'=>[__CLASS__,'permission_auth']]);
        register_rest_route(self::NS, '/checkout-session', ['methods'=>'POST','callback'=>[__CLASS__,'save_checkout_session'],'permission_callback'=>'__return_true']);
        register_rest_route(self::NS, '/checkout-session/submitted', ['methods'=>'POST','callback'=>[__CLASS__,'submit_checkout_session'],'permission_callback'=>'__return_true']);
        register_rest_route(self::NS, '/checkout-session/recover/(?P<token>[a-f0-9]{64})', ['methods'=>'GET','callback'=>[__CLASS__,'recover_checkout_session'],'permission_callback'=>'__return_true']);
        register_rest_route(self::NS, '/store/settings', ['methods'=>'GET','callback'=>[__CLASS__,'store_settings'],'permission_callback'=>'__return_true']);
        register_rest_route(self::NS, '/order-fiscal-data', ['methods'=>'POST','callback'=>[__CLASS__,'save_order_fiscal_data'],'permission_callback'=>'__return_true']);
    }

    public static function code_request($request) {
        $b = self::json_body($request);
        $email = self::clean_email($b['email'] ?? '');

        // Valida el formato antes de consultar la cuenta.
        if (!$email || !is_email($email)) {
            return new WP_Error(
                'astro_invalid_email',
                'Ingresa un correo electrónico válido.',
                ['status' => 400]
            );
        }

        // No fingimos que el correo fue enviado cuando el rate limit lo bloqueó.
        if (!self::code_rate_allowed($email)) {
            return new WP_Error(
                'astro_code_rate_limited',
                'Has solicitado demasiados códigos. Espera 15 minutos e inténtalo nuevamente.',
                ['status' => 429]
            );
        }

        $exists = (bool) get_user_by('email', $email);
        if (!empty($b['existing_only']) && !$exists) {
            return ['success' => true, 'exists' => false, 'message' => 'Puedes continuar como invitado.'];
        }

        $code = self::create_email_code($email);
        $sent = self::send_email_code($email, $code);

        if (!$sent) {
            // No dejamos un código válido si el mensaje nunca salió.
            delete_transient(self::code_transient_key($email));
            error_log('[Astro Headless Auth] wp_mail() devolvió false al enviar código a ' . $email);

            return new WP_Error(
                'astro_mail_failed',
                'No fue posible enviar el correo de acceso. Revisa la configuración de correo de WordPress e inténtalo nuevamente.',
                ['status' => 500]
            );
        }

        // Solo cuenta contra el límite cuando WordPress aceptó el envío.
        self::code_rate_increment($email);

        return [
            'success' => true,
            'exists' => $exists,
            'message' => 'Te enviamos un código de 6 dígitos.',
        ];
    }

    public static function code_verify($request) {
        $b = self::json_body($request);
        $email = self::clean_email($b['email'] ?? '');
        $code = preg_replace('/\\D+/', '', (string)($b['code'] ?? ''));
        if (!$email || !is_email($email) || !preg_match('/^\\d{6}$/', $code)) {
            return new WP_Error('astro_code_invalid','Código inválido.',['status'=>400]);
        }
        $valid = self::consume_email_code($email, $code);
        if (is_wp_error($valid)) return $valid;
        $user = get_user_by('email', $email);
        if (!$user) {
            $user = self::create_customer_for_email($email);
            if (is_wp_error($user)) return $user;
        }
        return ['user'=>self::response_user($user),'session_token'=>self::issue_session($user->ID)];
    }

    public static function logout($request) {
        $user = self::current_user();
        if (is_wp_error($user)) return $user;
        $auth = trim(preg_replace('/^Bearer\s+/i', '', $_SERVER['HTTP_AUTHORIZATION'] ?? ''));
        delete_user_meta($user->ID, '_astro_session_' . hash('sha256', $auth));
        $index = get_user_meta($user->ID, self::META, true);
        if (is_array($index)) {
            $hash = hash('sha256', $auth);
            $index = array_values(array_filter($index, function($item) use ($hash) {
                return ($item['hash'] ?? '') !== $hash;
            }));
            update_user_meta($user->ID, self::META, $index);
        }
        return ['ok' => true];
    }

    public static function me($request) { $user=self::current_user(); if(is_wp_error($user))return $user; return self::response_user($user); }

    public static function profile($request) {
        $user = self::current_user();
        if (is_wp_error($user)) return $user;

        $b = self::json_body($request);
        $first = sanitize_text_field($b['first_name'] ?? '');
        $last  = sanitize_text_field($b['last_name'] ?? '');
        $email = self::clean_email($b['email'] ?? $user->user_email);
        $phone = sanitize_text_field($b['phone'] ?? '');

        if (!$email || !is_email($email)) {
            return new WP_Error('astro_invalid_email', 'Email inválido.', ['status' => 400]);
        }

        $existing = get_user_by('email', $email);
        if ($existing && (int)$existing->ID !== (int)$user->ID) {
            return new WP_Error('astro_email_exists', 'Ese email ya está en uso.', ['status' => 409]);
        }

        // El correo identifica la cuenta y permite asociar pedidos: solo se cambia
        // si la persona demuestra que controla la dirección nueva.
        if (strtolower($email) !== strtolower((string) $user->user_email)) {
            $email_code = preg_replace('/\\D+/', '', (string) ($b['email_code'] ?? ''));
            if (!preg_match('/^\\d{6}$/', $email_code)) {
                return new WP_Error(
                    'astro_email_verification_required',
                    'Confirma tu nuevo correo con el código que te enviamos.',
                    ['status' => 403]
                );
            }
            $valid = self::consume_email_code($email, $email_code);
            if (is_wp_error($valid)) {
                // 403 y no 401: la sesión sigue siendo válida.
                return new WP_Error($valid->get_error_code(), $valid->get_error_message(), ['status' => 403]);
            }
        }

        $updated = wp_update_user([
            'ID' => $user->ID,
            'first_name' => $first,
            'last_name' => $last,
            'display_name' => trim($first . ' ' . $last),
            'user_email' => $email,
        ]);
        if (is_wp_error($updated)) return $updated;

        self::maybe_finalize_username($user->ID, $first, $last);

        if (function_exists('wc_get_customer')) {
            $customer = wc_get_customer($user->ID);
            if ($customer) {
                $customer->set_billing_first_name($first);
                $customer->set_billing_last_name($last);
                $customer->set_billing_email($email);
                $customer->set_billing_phone($phone);

                $customer->set_shipping_first_name($first);
                $customer->set_shipping_last_name($last);

                $customer->save();
            }
        } else {
            update_user_meta($user->ID, 'billing_first_name', $first);
            update_user_meta($user->ID, 'billing_last_name', $last);
            update_user_meta($user->ID, 'billing_email', $email);
            update_user_meta($user->ID, 'billing_phone', $phone);
            update_user_meta($user->ID, 'shipping_first_name', $first);
            update_user_meta($user->ID, 'shipping_last_name', $last);
        }

        return self::response_user(get_user_by('id', $user->ID));
    }

    public static function addresses($request) {
        $user = self::current_user();
        if (is_wp_error($user)) return $user;

        $b = self::json_body($request);
        $billing = is_array($b['billing'] ?? null) ? $b['billing'] : [];
        $shipping = is_array($b['shipping'] ?? null) ? $b['shipping'] : [];

        $allowed = ['company', 'address_1', 'address_2', 'city', 'state', 'postcode', 'country'];

        if (function_exists('wc_get_customer')) {
            $c = wc_get_customer($user->ID);

            foreach ($allowed as $k) {
                if (array_key_exists($k, $billing)) {
                    $m = 'set_billing_' . $k;
                    if (method_exists($c, $m)) $c->{$m}(sanitize_text_field($billing[$k]));
                }

                if (array_key_exists($k, $shipping)) {
                    $m = 'set_shipping_' . $k;
                    if (method_exists($c, $m)) $c->{$m}(sanitize_text_field($shipping[$k]));
                }
            }

            $c->save();
        } else {
            foreach ($allowed as $k) {
                if (array_key_exists($k, $billing)) {
                    update_user_meta($user->ID, 'billing_' . $k, sanitize_text_field($billing[$k]));
                }

                if (array_key_exists($k, $shipping)) {
                    update_user_meta($user->ID, 'shipping_' . $k, sanitize_text_field($shipping[$k]));
                }
            }
        }

        return self::response_user(get_user_by('id', $user->ID));
    }


    private static function review_media($comment_id) {
        $attachment_id = (int) get_comment_meta($comment_id, '_astro_review_media_id', true);
        if (!$attachment_id) return null;

        $url = wp_get_attachment_url($attachment_id);
        if (!$url) return null;

        $mime = get_post_mime_type($attachment_id);
        return [
            'id' => $attachment_id,
            'url' => $url,
            'type' => strpos((string)$mime, 'video/') === 0 ? 'video' : 'image',
        ];
    }

    private static function review_response($comment) {
        $rating = (int) get_comment_meta($comment->comment_ID, 'rating', true);
        $verified = (bool) get_comment_meta($comment->comment_ID, 'verified', true);
        $date = get_comment_date('c', $comment);
        return [
            'id' => (int) $comment->comment_ID,
            'author' => $comment->comment_author,
            'rating' => $rating,
            'verified' => $verified,
            'date' => $date,
            'date_label' => get_comment_date(get_option('date_format'), $comment),
            'content' => wpautop(wp_kses_post($comment->comment_content)),
            'media' => self::review_media($comment->comment_ID),
        ];
    }

    public static function product_reviews($request) {
        $product_id = (int) $request['id'];
        if (!$product_id || get_post_type($product_id) !== 'product') {
            return new WP_Error('astro_product_not_found', 'Producto no encontrado.', ['status' => 404]);
        }

        $comments = get_comments([
            'post_id' => $product_id,
            'status' => 'approve',
            'type' => 'review',
            'orderby' => 'comment_date_gmt',
            'order' => 'DESC',
            'number' => 50,
        ]);

        $items = array_map([__CLASS__, 'review_response'], $comments);

        // El listado visible puede estar limitado, pero el resumen debe usar
        // TODAS las reseñas aprobadas del producto. No dependemos únicamente
        // del promedio cacheado de WC_Product porque puede quedar temporalmente
        // en 0 aunque las reseñas y sus ratings ya existan.
        $all_review_ids = get_comments([
            'post_id' => $product_id,
            'status' => 'approve',
            'type' => 'review',
            'fields' => 'ids',
            'number' => 0,
        ]);

        $ratings = array_values(array_filter(array_map(function($comment_id) {
            $rating = (int) get_comment_meta($comment_id, 'rating', true);
            return ($rating >= 1 && $rating <= 5) ? $rating : 0;
        }, $all_review_ids), function($rating) {
            return $rating > 0;
        }));

        $count = count($all_review_ids);
        $average = count($ratings)
            ? array_sum($ratings) / count($ratings)
            : 0.0;

        // Fallback final a WooCommerce solo si por alguna razón WordPress no
        // entregó comentarios, manteniendo compatibilidad con instalaciones
        // donde las estadísticas estén disponibles únicamente en WC_Product.
        if ($count === 0 && function_exists('wc_get_product')) {
            $product = wc_get_product($product_id);

            if ($product) {
                $count = (int) $product->get_review_count();
                $average = (float) $product->get_average_rating();
            }
        }

        return [
            'reviews' => $items,
            'count' => $count,
            'average_rating' => round($average, 2),
        ];
    }

    public static function create_review($request) {
        $user = self::current_user();
        if (is_wp_error($user)) return $user;

        $product_id = (int) ($request->get_param('product_id') ?? 0);
        $rating = (int) ($request->get_param('rating') ?? 0);
        $content = sanitize_textarea_field((string)($request->get_param('content') ?? ''));

        if (!$product_id || get_post_type($product_id) !== 'product') {
            return new WP_Error('astro_product_not_found', 'Producto no encontrado.', ['status' => 404]);
        }

        if ($rating < 1 || $rating > 5) {
            return new WP_Error('astro_invalid_rating', 'Selecciona entre 1 y 5 estrellas.', ['status' => 400]);
        }

        if (mb_strlen(trim($content)) < 10) {
            return new WP_Error('astro_review_too_short', 'La reseña debe tener al menos 10 caracteres.', ['status' => 400]);
        }

        if (mb_strlen($content) > 280) {
            return new WP_Error(
                'astro_review_too_long',
                'La reseña no puede superar los 280 caracteres.',
                ['status' => 400]
            );
        }

        // Se valida el adjunto antes de guardar la reseña, usando el tipo real.
        $media_mimes = [
            'jpg|jpeg' => 'image/jpeg',
            'png' => 'image/png',
            'webp' => 'image/webp',
            'mp4' => 'video/mp4',
            'webm' => 'video/webm',
            'mov' => 'video/quicktime',
        ];
        $file = isset($_FILES['media']) && is_array($_FILES['media']) ? $_FILES['media'] : null;
        $upload_error = $file ? (int) ($file['error'] ?? UPLOAD_ERR_NO_FILE) : UPLOAD_ERR_NO_FILE;
        $has_media = $upload_error !== UPLOAD_ERR_NO_FILE;

        if ($has_media) {
            if (in_array($upload_error, [UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE], true)) {
                return new WP_Error('astro_review_media_size', 'El archivo supera el tamaño permitido.', ['status' => 413]);
            }
            if ($upload_error !== UPLOAD_ERR_OK) {
                return new WP_Error('astro_review_media_upload', 'No pudimos recibir el archivo. Inténtalo nuevamente.', ['status' => 400]);
            }

            require_once ABSPATH . 'wp-admin/includes/file.php';
            $checked = wp_check_filetype_and_ext($file['tmp_name'], (string) $file['name'], $media_mimes);
            $mime = (string) ($checked['type'] ?? '');
            if (!$mime) {
                return new WP_Error('astro_review_media_type', 'Formato de archivo no permitido.', ['status' => 400]);
            }

            $limit = (strpos($mime, 'image/') === 0 ? 8 : 40) * MB_IN_BYTES;
            if ((int) filesize($file['tmp_name']) > $limit) {
                return new WP_Error('astro_review_media_size', 'El archivo supera el tamaño permitido.', ['status' => 413]);
            }
        }

        $already = get_comments([
            'post_id' => $product_id,
            'user_id' => $user->ID,
            'type' => 'review',
            'status' => 'all',
            'number' => 1,
            'count' => true,
        ]);

        if ((int)$already > 0) {
            return new WP_Error('astro_review_exists', 'Ya enviaste una reseña para este producto.', ['status' => 409]);
        }

        $approved = 0; // Todas las reseñas nuevas requieren aprobación manual.

        $comment_id = wp_insert_comment([
            'comment_post_ID' => $product_id,
            'comment_author' => $user->display_name ?: $user->user_login,
            'comment_author_email' => $user->user_email,
            'comment_content' => $content,
            'comment_type' => 'review',
            'comment_parent' => 0,
            'user_id' => $user->ID,
            'comment_approved' => $approved,
        ]);

        if (!$comment_id) {
            return new WP_Error('astro_review_failed', 'No fue posible guardar la reseña.', ['status' => 500]);
        }

        update_comment_meta($comment_id, 'rating', $rating);

        if (function_exists('wc_customer_bought_product')) {
            update_comment_meta(
                $comment_id,
                'verified',
                wc_customer_bought_product($user->user_email, $user->ID, $product_id) ? 1 : 0
            );
        }

        if ($has_media) {
            require_once ABSPATH . 'wp-admin/includes/file.php';
            require_once ABSPATH . 'wp-admin/includes/media.php';
            require_once ABSPATH . 'wp-admin/includes/image.php';

            $attachment_id = media_handle_upload('media', $product_id, [], [
                'test_form' => false,
                'mimes' => $media_mimes,
            ]);

            if (is_wp_error($attachment_id)) {
                wp_delete_comment($comment_id, true);
                return new WP_Error('astro_review_media_upload', $attachment_id->get_error_message(), ['status' => 400]);
            }

            update_comment_meta($comment_id, '_astro_review_media_id', (int)$attachment_id);
        }

        $comment = get_comment($comment_id);

        return [
            'review' => self::review_response($comment),
            'pending' => !$approved,
        ];
    }


    public static function register_fiscal_settings_page() {
        add_submenu_page(
            'woocommerce',
            __('Documento tributario', 'astro-headless-auth'),
            __('Documento tributario', 'astro-headless-auth'),
            'manage_woocommerce',
            'astro-fiscal-settings',
            [__CLASS__, 'render_fiscal_settings_page']
        );
    }

    public static function register_fiscal_settings() {
        register_setting(
            'astro_fiscal_settings_group',
            'astro_fiscal_document_mode',
            [
                'type' => 'string',
                'sanitize_callback' => [__CLASS__, 'sanitize_fiscal_document_mode'],
                'default' => 'boleta_factura',
            ]
        );

        add_settings_section(
            'astro_fiscal_main',
            __('Configuración del checkout', 'astro-headless-auth'),
            function () {
                echo '<p>' . esc_html__(
                    'Define qué documento tributario podrá solicitar el cliente durante el checkout.',
                    'astro-headless-auth'
                ) . '</p>';
            },
            'astro-fiscal-settings'
        );

        add_settings_field(
            'astro_fiscal_document_mode',
            __('Documento disponible', 'astro-headless-auth'),
            [__CLASS__, 'render_fiscal_document_mode_field'],
            'astro-fiscal-settings',
            'astro_fiscal_main'
        );
    }

    public static function sanitize_fiscal_document_mode($value) {
        $value = sanitize_key((string) $value);
        $allowed = ['boleta', 'boleta_factura', 'factura'];

        return in_array($value, $allowed, true) ? $value : 'boleta_factura';
    }

    public static function render_fiscal_document_mode_field() {
        $value = self::sanitize_fiscal_document_mode(
            get_option('astro_fiscal_document_mode', 'boleta_factura')
        );

        $options = [
            'boleta' => __('Solo boleta', 'astro-headless-auth'),
            'boleta_factura' => __('Boleta y factura', 'astro-headless-auth'),
            'factura' => __('Solo factura', 'astro-headless-auth'),
        ];

        echo '<select name="astro_fiscal_document_mode">';

        foreach ($options as $key => $label) {
            echo '<option value="' . esc_attr($key) . '"' . selected($value, $key, false) . '>';
            echo esc_html($label);
            echo '</option>';
        }

        echo '</select>';
        echo '<p class="description">';
        echo esc_html__(
            'Solo boleta oculta por completo la opción de factura. Boleta y factura permite al cliente elegir. Solo factura muestra directamente los campos tributarios.',
            'astro-headless-auth'
        );
        echo '</p>';
    }

    public static function render_fiscal_settings_page() {
        if (!current_user_can('manage_woocommerce')) return;

        echo '<div class="wrap">';
        echo '<h1>' . esc_html__('Documento tributario', 'astro-headless-auth') . '</h1>';
        echo '<form method="post" action="options.php">';

        settings_fields('astro_fiscal_settings_group');
        do_settings_sections('astro-fiscal-settings');
        submit_button();

        echo '</form>';
        echo '</div>';
    }



    private static function default_shipping_text() {
        return 'Los tiempos y costos de despacho dependen de la dirección de entrega y se informan durante el proceso de compra. Una vez confirmado el pedido, recibirás las actualizaciones correspondientes por correo electrónico.';
    }

    public static function register_store_content_settings_page() {
        add_submenu_page(
            'woocommerce',
            __('Ajustes de tienda', 'astro-headless-auth'),
            __('Ajustes de tienda', 'astro-headless-auth'),
            'manage_woocommerce',
            'astro-store-content-settings',
            [__CLASS__, 'render_store_content_settings_page']
        );
    }

    public static function register_store_content_settings() {
        register_setting('astro_store_content_settings_group', 'astro_recommendations_enabled', [
            'type' => 'boolean',
            'sanitize_callback' => 'rest_sanitize_boolean',
            'default' => true,
        ]);
        register_setting(
            'astro_store_content_settings_group',
            'astro_shipping_text',
            [
                'type' => 'string',
                'sanitize_callback' => [__CLASS__, 'sanitize_shipping_text'],
                'default' => self::default_shipping_text(),
            ]
        );
    }

    public static function sanitize_shipping_text($value) {
        return wp_kses_post((string) $value);
    }

    public static function render_shipping_metabox($post = null, $box = []) {
        $value = (string) get_option(
            'astro_shipping_text',
            self::default_shipping_text()
        );

        wp_editor(
            $value,
            'astro_shipping_text_editor',
            [
                'textarea_name' => 'astro_shipping_text',
                'media_buttons' => false,
                'textarea_rows' => 9,
                'teeny' => false,
                'quicktags' => true,
            ]
        );

        echo '<p class="description" style="margin-top:10px">';
        echo esc_html__(
            'Este contenido se muestra en el acordeón “Despacho” de la ficha de producto.',
            'astro-headless-auth'
        );
        echo '</p>';
    }

    public static function render_recommendations_metabox($post = null, $box = []) {
        echo '<input type="hidden" name="astro_recommendations_enabled" value="0">';
        echo '<label><input type="checkbox" name="astro_recommendations_enabled" value="1" ';
        checked((bool) get_option('astro_recommendations_enabled', true));
        echo '> ' . esc_html__('Mostrar la sección Recomendados en las fichas de producto', 'astro-headless-auth') . '</label>';
        echo '<p class="description">' . esc_html__('No afecta al carrusel de productos relacionados.', 'astro-headless-auth') . '</p>';
    }

    public static function render_store_content_settings_page() {
        if (!current_user_can('manage_woocommerce')) return;

        add_meta_box(
            'astro_shipping_metabox',
            __('Despacho', 'astro-headless-auth'),
            [__CLASS__, 'render_shipping_metabox'],
            'astro-store-content-settings',
            'normal',
            'high'
        );

        add_meta_box('astro_recommendations_metabox', __('Recomendados', 'astro-headless-auth'),
            [__CLASS__, 'render_recommendations_metabox'], 'astro-store-content-settings', 'normal', 'default');

        echo '<div class="wrap">';
        echo '<h1>' . esc_html__('Ajustes de tienda', 'astro-headless-auth') . '</h1>';
        echo '<p>' . esc_html__(
            'Administra contenido global utilizado por el frontend headless.',
            'astro-headless-auth'
        ) . '</p>';

        echo '<form method="post" action="options.php">';
        settings_fields('astro_store_content_settings_group');

        echo '<div id="poststuff">';
        echo '<div id="post-body" class="metabox-holder columns-1">';
        echo '<div id="post-body-content">';
        do_meta_boxes('astro-store-content-settings', 'normal', null);
        echo '</div>';
        echo '</div>';
        echo '</div>';

        submit_button(__('Guardar cambios', 'astro-headless-auth'));
        echo '</form>';
        echo '</div>';
    }



    public static function store_settings($request) {
        return [
            'recommendations_enabled' => (bool) get_option('astro_recommendations_enabled', true),
            'coupons_enabled' => get_option('woocommerce_enable_coupons', 'yes') === 'yes',
            'fiscal_document_mode' => self::sanitize_fiscal_document_mode(
                get_option('astro_fiscal_document_mode', 'boleta_factura')
            ),
            'shipping_text' => self::sanitize_shipping_text(
                get_option('astro_shipping_text', self::default_shipping_text())
            ),
        ];
    }


    private static function order_address_text($order, $type = 'billing') {
        if (!$order || !is_a($order, 'WC_Order')) return '';

        $address_1 = trim((string) $order->{"get_{$type}_address_1"}());
        $address_2 = trim((string) $order->{"get_{$type}_address_2"}());
        $city = trim((string) $order->{"get_{$type}_city"}());
        $state = trim((string) $order->{"get_{$type}_state"}());
        $country = trim((string) $order->{"get_{$type}_country"}());

        if ($country && $state && function_exists('WC')) {
            $states = WC()->countries ? WC()->countries->get_states($country) : [];
            if (is_array($states) && isset($states[$state])) {
                $state = (string) $states[$state];
            }
        }

        return implode(', ', array_values(array_filter([
            $address_1,
            $address_2,
            $city,
            $state,
        ])));
    }

    private static function fiscal_order_data($order) {
        if (!$order || !is_a($order, 'WC_Order')) {
            return null;
        }

        $type = sanitize_key((string) $order->get_meta('_astro_document_type', true));
        if (!in_array($type, ['boleta', 'factura'], true)) {
            return null;
        }

        $data = [
            'type' => $type,
            'label' => $type === 'factura' ? 'Factura' : 'Boleta',
            'rut' => '',
            'business_name' => '',
            'business_activity' => '',
            'address' => '',
            'use_shipping_as_billing' => null,
            'use_shipping_address' => null,
        ];

        if ($type === 'factura') {
            $data['rut'] = (string) $order->get_meta('_astro_invoice_rut', true);
            $data['business_name'] = (string) $order->get_meta('_astro_invoice_business_name', true);
            $data['business_activity'] = (string) $order->get_meta('_astro_invoice_business_activity', true);

            $legacy_address = (string) $order->get_meta('_astro_invoice_address', true);
            $data['address'] = self::order_address_text($order, 'billing') ?: $legacy_address;

            $use_shipping_meta = (string) $order->get_meta(
                '_astro_invoice_use_shipping_address',
                true
            );

            if ($use_shipping_meta === 'yes') {
                $data['use_shipping_as_billing'] = true;
                $data['use_shipping_address'] = true;
            } elseif ($use_shipping_meta === 'no') {
                $data['use_shipping_as_billing'] = false;
                $data['use_shipping_address'] = false;
            }
        }

        return $data;
    }

    public static function render_admin_fiscal_data($order) {
        $data = self::fiscal_order_data($order);
        if (!$data) return;

        echo '<div class="astro-order-fiscal-data" style="margin-top:16px;padding-top:14px;border-top:1px solid #ddd;">';
        echo '<h3 style="margin:0 0 10px;">' . esc_html__('Documento tributario', 'astro-headless-auth') . '</h3>';
        echo '<p><strong>' . esc_html__('Tipo:', 'astro-headless-auth') . '</strong> ' . esc_html($data['label']) . '</p>';

        if ($data['type'] === 'factura') {
            echo '<p><strong>' . esc_html__('RUT:', 'astro-headless-auth') . '</strong> ' . esc_html($data['rut']) . '</p>';
            echo '<p><strong>' . esc_html__('Nombre o razón social:', 'astro-headless-auth') . '</strong> ' . esc_html($data['business_name']) . '</p>';
            echo '<p><strong>' . esc_html__('Giro:', 'astro-headless-auth') . '</strong> ' . esc_html($data['business_activity']) . '</p>';
            echo '<p><strong>' . esc_html__('Dirección:', 'astro-headless-auth') . '</strong> ' . esc_html($data['address']) . '</p>';
        }

        echo '</div>';
    }

    public static function email_fiscal_styles($css, $email = null) {
        $css .= "
            .astro-email-fiscal-wrap {
                width: 100%;
                margin: 0 0 28px 0;
            }

            .astro-email-fiscal-box {
                width: 100%;
                border: 1px solid #e5e5e5;
                padding: 30px;
                box-sizing: border-box;
            }

            .astro-email-fiscal-title {
                display: block;
                color: #111;
                font-family: 'Helvetica Neue', Helvetica, Roboto, Arial, sans-serif;
                margin: 0 0 12px 0;
            }

            .astro-email-fiscal-content {
                color: #111;
                font-family: 'Helvetica Neue', Helvetica, Roboto, Arial, sans-serif;
                font-style: normal;
                line-height: 120%;
                margin: 0;
                word-break: break-word;
            }
        ";

        return $css;
    }

    public static function render_email_fiscal_data($order, $sent_to_admin = false, $plain_text = false, $email = null) {
        $data = self::fiscal_order_data($order);
        if (!$data) return;

        if ($plain_text) {
            echo "\n" . __('DOCUMENTO TRIBUTARIO', 'astro-headless-auth') . "\n";

            if ($data['type'] === 'boleta') {
                echo __('Boleta', 'astro-headless-auth') . "\n\n";
                return;
            }

            echo __('Factura', 'astro-headless-auth') . "\n";
            echo $data['business_name'] . "\n";
            echo __('RUT:', 'astro-headless-auth') . ' ' . $data['rut'] . "\n";
            echo __('Giro:', 'astro-headless-auth') . ' ' . $data['business_activity'] . "\n";
            echo $data['address'] . "\n\n";
            return;
        }

        echo '<div class="astro-email-fiscal-wrap">';
        echo '<div class="astro-email-fiscal-box">';
        echo '<b class="astro-email-fiscal-title">' . esc_html__('Documento tributario', 'astro-headless-auth') . '</b>';
        echo '<div class="astro-email-fiscal-content">';

        if ($data['type'] === 'boleta') {
            echo esc_html__('Boleta', 'astro-headless-auth');
        } else {
            echo '<b>' . esc_html__('Factura', 'astro-headless-auth') . '</b><br>';
            echo esc_html($data['business_name']) . '<br>';
            echo esc_html__('RUT:', 'astro-headless-auth') . ' ' . esc_html($data['rut']) . '<br>';
            echo esc_html__('Giro:', 'astro-headless-auth') . ' ' . esc_html($data['business_activity']) . '<br>';
            echo esc_html($data['address']);
        }

        echo '</div>';
        echo '</div>';
        echo '</div>';
    }


    private static function normalize_chilean_rut($rut) {
        $rut = strtoupper((string) $rut);
        $rut = preg_replace('/[^0-9K]/', '', $rut);

        if (strlen($rut) < 2) return '';

        $body = substr($rut, 0, -1);
        $dv = substr($rut, -1);

        $formatted = number_format((int) $body, 0, '', '.');

        return $formatted . '-' . $dv;
    }

    private static function validate_chilean_rut($rut) {
        $rut = strtoupper((string) $rut);
        $rut = preg_replace('/[^0-9K]/', '', $rut);

        if (strlen($rut) < 2) return false;

        $body = substr($rut, 0, -1);
        $dv = substr($rut, -1);

        if (!ctype_digit($body)) return false;

        $sum = 0;
        $multiplier = 2;

        for ($i = strlen($body) - 1; $i >= 0; $i--) {
            $sum += ((int) $body[$i]) * $multiplier;
            $multiplier = ($multiplier === 7) ? 2 : $multiplier + 1;
        }

        $remainder = 11 - ($sum % 11);

        if ($remainder === 11) {
            $expected = '0';
        } elseif ($remainder === 10) {
            $expected = 'K';
        } else {
            $expected = (string) $remainder;
        }

        return hash_equals($expected, $dv);
    }


    public static function save_order_fiscal_data($request) {
        if (!function_exists('wc_get_order')) {
            return new \WP_REST_Response(['ok' => false, 'message' => 'WooCommerce no está disponible.'], 500);
        }

        $params = $request->get_json_params();
        $order_id = absint($params['order_id'] ?? 0);
        $order_key = sanitize_text_field($params['order_key'] ?? '');
        $fiscal = is_array($params['fiscal_document'] ?? null) ? $params['fiscal_document'] : [];
        $billing_payload = is_array($params['billing_address'] ?? null)
            ? $params['billing_address']
            : [];
        $shipping_payload = is_array($params['shipping_address'] ?? null)
            ? $params['shipping_address']
            : [];

        $order = $order_id ? wc_get_order($order_id) : false;

        if (!$order || !$order_key || !hash_equals((string) $order->get_order_key(), (string) $order_key)) {
            return new \WP_REST_Response(['ok' => false, 'message' => 'Orden inválida.'], 403);
        }

        // Solo completa la orden recién creada o una que aún espera su pago. Después,
        // la clave de la orden no permite cambiar direcciones ni documento.
        $created = $order->get_date_created();
        $is_recent = $created && (time() - $created->getTimestamp()) <= 900;
        $has_document = (string) $order->get_meta('_astro_document_type', true) !== '';

        if (!self::order_can_retry_payment($order) && ($has_document || !$is_recent)) {
            return new \WP_REST_Response(['ok' => false, 'message' => 'Este pedido ya no admite cambios.'], 409);
        }

        $mode = self::sanitize_fiscal_document_mode(
            get_option('astro_fiscal_document_mode', 'boleta_factura')
        );

        $requested_type = sanitize_key($fiscal['type'] ?? 'boleta');

        if ($mode === 'boleta') {
            $type = 'boleta';
        } elseif ($mode === 'factura') {
            $type = 'factura';
        } else {
            $type = in_array($requested_type, ['boleta', 'factura'], true)
                ? $requested_type
                : 'boleta';
        }

        $fiscal['type'] = $type;

        // Para órdenes nuevas, este endpoint corre después de Store API y
        // antes de que el navegador salga al gateway. WordPress interpreta
        // aquí la intención del checkbox y deja la orden definitiva.
        $normalized = self::apply_order_addresses_for_document(
            $order,
            $billing_payload,
            $shipping_payload,
            $fiscal
        );

        if (is_wp_error($normalized)) {
            $error_data = $normalized->get_error_data();
            $status = is_array($error_data) && isset($error_data['status'])
                ? (int) $error_data['status']
                : 400;

            return new \WP_REST_Response(
                ['ok' => false, 'message' => $normalized->get_error_message()],
                $status
            );
        }

        $fiscal = $normalized['fiscal'];
        $result = self::update_order_fiscal_data($order, $fiscal);

        if (is_wp_error($result)) {
            $error_data = $result->get_error_data();
            $status = is_array($error_data) && isset($error_data['status'])
                ? (int) $error_data['status']
                : 400;

            return new \WP_REST_Response(
                ['ok' => false, 'message' => $result->get_error_message()],
                $status
            );
        }

        $order->save();

        return new \WP_REST_Response([
            'ok' => true,
            'order_id' => $order_id,
            'document_type' => $type
        ], 200);
    }

    private static function checkout_token($token = '') {
        $token = strtolower(preg_replace('/[^a-f0-9]/', '', (string)$token));
        if (strlen($token) === 64) return $token;
        return bin2hex(random_bytes(32));
    }

    private static function optional_session_user() {
        $user = self::current_user();
        return is_wp_error($user) ? null : $user;
    }

    public static function save_checkout_session($request) {
        global $wpdb;

        $b = self::json_body($request);
        $email = self::clean_email($b['email'] ?? '');
        if (!$email || !is_email($email)) {
            return new WP_Error('astro_checkout_email', 'Correo electrónico inválido.', ['status' => 400]);
        }

        $token = self::checkout_token($b['token'] ?? '');
        $cart = is_array($b['cart'] ?? null) ? $b['cart'] : [];
        $billing = is_array($b['billing'] ?? null) ? $b['billing'] : [];
        $user = self::optional_session_user();
        $user_id = $user ? (int)$user->ID : 0;
        $now = current_time('mysql');
        $table = self::checkout_table();

        $existing = $wpdb->get_row(
            $wpdb->prepare("SELECT * FROM {$table} WHERE token = %s LIMIT 1", $token)
        );

        $data = [
            'email' => $email,
            'user_id' => $user_id,
            'cart_json' => wp_json_encode($cart),
            'billing_json' => wp_json_encode($billing),
            'status' => 'active',
            'updated_at' => $now,
            'order_id' => 0,
            'abandoned_at' => null,
            'completed_at' => null,
        ];

        if ($existing) {
            // Una compra terminada no se reabre: el siguiente carrito usa otro token.
            if ($existing->status === 'completed') {
                $token = bin2hex(random_bytes(32));
                $existing = null;
            }
        }

        if ($existing) {
            // Si la persona volvió al checkout después de un correo, lo marcamos recuperado.
            if ($existing->recovery_email_sent_at && !$existing->recovered_at) {
                $data['recovered_at'] = $now;
            }

            $wpdb->update($table, $data, ['token' => $token]);
        } else {
            $data['token'] = $token;
            $data['created_at'] = $now;
            $data['recovered_at'] = null;
            $data['recovery_email_sent_at'] = null;
            $wpdb->insert($table, $data);
        }

        return [
            'success' => true,
            'token' => $token,
            'status' => 'active',
        ];
    }

    public static function submit_checkout_session($request) {
        global $wpdb;

        $b = self::json_body($request);
        $token = self::checkout_token($b['token'] ?? '');
        $order_id = (int)($b['order_id'] ?? 0);

        if (!$order_id) {
            return new WP_Error('astro_checkout_order', 'Pedido inválido.', ['status' => 400]);
        }

        $table = self::checkout_table();
        $existing = $wpdb->get_row(
            $wpdb->prepare("SELECT id FROM {$table} WHERE token = %s LIMIT 1", $token)
        );

        if (!$existing) {
            return new WP_Error('astro_checkout_session', 'Sesión de checkout no encontrada.', ['status' => 404]);
        }

        $wpdb->update(
            $table,
            [
                'status' => 'submitted',
                'order_id' => $order_id,
                'updated_at' => current_time('mysql'),
            ],
            ['token' => $token]
        );

        // Si el medio de pago ya dejó el pedido pagado, completamos inmediatamente.
        if (function_exists('wc_get_order')) {
            $order = wc_get_order($order_id);
            if ($order && $order->is_paid()) {
                self::mark_checkout_order_complete($order_id);
            }
        }

        return ['success' => true, 'status' => 'submitted'];
    }

    public static function recover_checkout_session($request) {
        global $wpdb;

        $token = self::checkout_token($request['token'] ?? '');
        $table = self::checkout_table();
        $row = $wpdb->get_row(
            $wpdb->prepare("SELECT * FROM {$table} WHERE token = %s LIMIT 1", $token)
        );

        if (!$row) {
            return new WP_Error('astro_checkout_not_found', 'Este checkout ya no está disponible.', ['status' => 404]);
        }

        if (in_array($row->status, ['completed', 'expired'], true)) {
            return new WP_Error('astro_checkout_closed', 'Este checkout ya fue completado o expiró.', ['status' => 410]);
        }

        $cart = json_decode((string)$row->cart_json, true);
        $billing = json_decode((string)$row->billing_json, true);
        if (!is_array($cart)) $cart = [];
        if (!is_array($billing)) $billing = [];

        $wpdb->update(
            $table,
            [
                'status' => 'active',
                'recovered_at' => current_time('mysql'),
                'updated_at' => current_time('mysql'),
            ],
            ['token' => $token]
        );

        return [
            'token' => $token,
            'email' => $row->email,
            'cart' => $cart,
            'billing' => $billing,
        ];
    }

    public static function process_abandoned_checkouts() {
        global $wpdb;

        $table = self::checkout_table();
        // updated_at se guarda en la hora local del sitio; el corte también.
        $cutoff = gmdate('Y-m-d H:i:s', current_time('timestamp') - HOUR_IN_SECONDS);

        $rows = $wpdb->get_results(
            $wpdb->prepare(
                "SELECT * FROM {$table}
                 WHERE status IN ('active','abandoned')
                   AND recovery_email_sent_at IS NULL
                   AND email <> ''
                   AND updated_at <= %s
                 ORDER BY updated_at ASC
                 LIMIT 50",
                $cutoff
            )
        );

        foreach ($rows as $row) {
            $cart = json_decode((string)$row->cart_json, true);
            $mail_key = 'astro_recovery_mail_' . hash('sha256', strtolower((string)$row->email));

            // Sin productos no hay nada que recordar, y cada dirección recibe como
            // máximo un recordatorio al día aunque existan varios carritos.
            if (!is_array($cart) || !$cart || get_transient($mail_key)) {
                $wpdb->update($table, [
                    'status' => 'abandoned',
                    'abandoned_at' => $row->abandoned_at ?: current_time('mysql'),
                    'recovery_email_sent_at' => current_time('mysql'),
                ], ['id' => (int)$row->id]);
                continue;
            }

            // El correo y el nombre de un invitado no están verificados: solo se
            // saluda por su nombre a quien tenía una sesión iniciada.
            $name = $row->user_id
                ? sanitize_text_field((string) get_user_meta((int)$row->user_id, 'first_name', true))
                : '';
            $subject = '¿Aún lo estás pensando? Tu carrito te espera';
            $recovery_url = rtrim(ASTRO_FRONTEND_URL, '/') . '/checkout/recover/' . rawurlencode($row->token);

            $greeting = $name ? 'Hola ' . esc_html($name) . ',' : 'Hola,';
            $message = '<html><body style="font-family:Arial,sans-serif;color:#111;line-height:1.6">'
                . '<p>' . $greeting . '</p>'
                . '<h2>Dejaste productos en tu carrito</h2>'
                . '<p>Guardamos tu carrito para que puedas continuar donde lo dejaste.</p>'
                . '<p><a href="' . esc_url($recovery_url) . '" style="display:inline-block;background:#111;color:#fff;padding:14px 22px;border-radius:8px;text-decoration:none;font-weight:700">Volver a mi carrito</a></p>'
                . '<p style="color:#666;font-size:13px">Si ya completaste tu compra, puedes ignorar este mensaje.</p>'
                . '</body></html>';

            $sent = wp_mail(
                $row->email,
                $subject,
                $message,
                ['Content-Type: text/html; charset=UTF-8']
            );

            $update = [
                'status' => 'abandoned',
                'abandoned_at' => $row->abandoned_at ?: current_time('mysql'),
            ];

            if ($sent) {
                $update['recovery_email_sent_at'] = current_time('mysql');
                set_transient($mail_key, 1, DAY_IN_SECONDS);
            }

            $wpdb->update($table, $update, ['id' => (int)$row->id]);
        }
    }

    public static function mark_checkout_order_complete($order_id) {
        global $wpdb;
        $order_id = (int)$order_id;
        if (!$order_id) return;

        $wpdb->update(
            self::checkout_table(),
            [
                'status' => 'completed',
                'completed_at' => current_time('mysql'),
                'updated_at' => current_time('mysql'),
            ],
            ['order_id' => $order_id]
        );
    }

    public static function mark_checkout_order_failed($order_id) {
        global $wpdb;
        $order_id = (int)$order_id;
        if (!$order_id) return;

        // Si el pago falló/canceló, habilitamos nuevamente el recordatorio, salvo
        // que la compra ya se hubiera completado (por ejemplo, una devolución).
        $wpdb->query($wpdb->prepare(
            'UPDATE ' . self::checkout_table() . "
                SET status = 'active', updated_at = %s,
                    recovery_email_sent_at = NULL, abandoned_at = NULL
              WHERE order_id = %d AND status <> 'completed'",
            current_time('mysql'),
            $order_id
        ));
    }

    private static function order_can_retry_payment($order) {
        if (!$order || !is_a($order, 'WC_Order')) {
            return false;
        }

        // Nunca reabrimos una orden que WooCommerce ya considera pagada.
        if ($order->is_paid()) {
            return false;
        }

        if ((float) $order->get_total() <= 0) {
            return false;
        }

        // WooCommerce acepta pending/failed en needs_payment().
        // En nuestro checkout headless permitimos además recuperar cancelled,
        // porque algunos gateways dejan el intento cancelado al volver atrás.
        return in_array(
            $order->get_status(),
            ['pending', 'failed', 'cancelled'],
            true
        );
    }

    private static function order_data($order) {
        $items=[];

        foreach($order->get_items() as $item){
            $product = $item->get_product();
            $image = '';

            if ($product && $product->get_image_id()) {
                $image = (string) wp_get_attachment_image_url($product->get_image_id(), 'woocommerce_thumbnail');
            }

            $items[]=[
                'id'=>$item->get_product_id(),
                'name'=>$item->get_name(),
                'quantity'=>$item->get_quantity(),
                'subtotal'=>$item->get_subtotal(),
                'total'=>$item->get_total(),
                'image'=>$image
            ];
        }

        $can_pay = self::order_can_retry_payment($order);

        $billing_address = $order->get_address('billing');
        $shipping_address = $order->get_address('shipping');

        // WooCommerce puede almacenar teléfono de entrega separado del billing.
        // Lo exponemos explícitamente para que el checkout de reintento lo recupere.
        $shipping_phone = '';
        if (is_callable([$order, 'get_shipping_phone'])) {
            $shipping_phone = (string) $order->get_shipping_phone();
        }
        if ($shipping_phone === '') {
            $shipping_phone = (string) $order->get_meta('_shipping_phone', true);
        }
        $shipping_address['phone'] = $shipping_phone;

        return [
            'id'=>$order->get_id(),
            'number'=>$order->get_order_number(),
            'status'=>$order->get_status(),
            'status_label'=>function_exists('wc_get_order_status_name') ? wc_get_order_status_name($order->get_status()) : $order->get_status(),
            'date'=>$order->get_date_created()?$order->get_date_created()->date('c'):null,
            'currency'=>$order->get_currency(),
            'subtotal'=>$order->get_subtotal(),
            'shipping_total'=>$order->get_shipping_total(),
            'tax_total'=>$order->get_total_tax(),
            'discount_total'=>$order->get_discount_total(),
            'total'=>$order->get_total(),
            'payment_method_id'=>$order->get_payment_method(),
            'payment_method'=>$order->get_payment_method_title(),
            'billing'=>$billing_address,
            'shipping'=>$shipping_address,
            'fiscal_document'=>self::fiscal_order_data($order),
            'items'=>$items,
            'can_pay'=>$can_pay
        ];
    }

    public static function orders($request) {
        $user=self::current_user();
        if(is_wp_error($user)) return $user;
        if(!function_exists('wc_get_orders')) return ['orders'=>[], 'pagination'=>['page'=>1,'per_page'=>10,'total'=>0,'total_pages'=>1]];

        $page=max(1, absint($request->get_param('page') ?: 1));
        $per_page=min(20, max(1, absint($request->get_param('per_page') ?: 10)));

        $result=wc_get_orders([
            'customer_id'=>$user->ID,
            'limit'=>$per_page,
            'page'=>$page,
            'paginate'=>true,
            'orderby'=>'date',
            'order'=>'DESC'
        ]);

        return [
            'orders'=>array_map([__CLASS__,'order_data'], $result->orders),
            'pagination'=>[
                'page'=>$page,
                'per_page'=>$per_page,
                'total'=>(int)$result->total,
                'total_pages'=>max(1,(int)$result->max_num_pages)
            ]
        ];
    }
    public static function order($request) { $user=self::current_user(); if(is_wp_error($user))return $user; $id=(int)$request['id']; $order=wc_get_order($id); if(!$order||((int)$order->get_customer_id()!== (int)$user->ID))return new WP_Error('astro_order_not_found','Pedido no encontrado.',['status'=>404]); return self::order_data($order); }

    private static function sanitize_order_address_payload($value, $shipping = false) {
        $value = is_array($value) ? $value : [];

        $address = [
            'first_name' => sanitize_text_field($value['first_name'] ?? ''),
            'last_name' => sanitize_text_field($value['last_name'] ?? ''),
            'company' => '',
            'address_1' => sanitize_text_field($value['address_1'] ?? ''),
            'address_2' => sanitize_text_field($value['address_2'] ?? ''),
            'city' => sanitize_text_field($value['city'] ?? ''),
            'state' => sanitize_text_field($value['state'] ?? ''),
            'postcode' => '',
            'country' => 'CL',
            'phone' => sanitize_text_field($value['phone'] ?? ''),
        ];

        if (!$shipping) {
            $address['email'] = sanitize_email($value['email'] ?? '');
        }

        return $address;
    }

    private static function fiscal_uses_shipping_as_billing($type, $fiscal) {
        if ($type === 'boleta') {
            return true;
        }

        if (is_array($fiscal) && array_key_exists('use_shipping_as_billing', $fiscal)) {
            return rest_sanitize_boolean($fiscal['use_shipping_as_billing']);
        }

        // Compatibilidad con V5.43-V5.51.
        return !empty($fiscal['use_shipping_address']);
    }

    private static function normalize_order_addresses_for_document($billing, $shipping, $fiscal) {
        $billing = self::sanitize_order_address_payload($billing, false);
        $shipping = self::sanitize_order_address_payload($shipping, true);
        $fiscal = is_array($fiscal) ? $fiscal : [];

        $type = sanitize_key($fiscal['type'] ?? 'boleta');
        if (!in_array($type, ['boleta', 'factura'], true)) {
            $type = 'boleta';
        }

        $use_shipping_as_billing = self::fiscal_uses_shipping_as_billing(
            $type,
            $fiscal
        );

        if ($use_shipping_as_billing) {
            // BOLETA o FACTURA con checkbox marcado:
            // billing toma los campos de Entrega. El email sigue siendo el
            // correo de Contacto porque shipping no posee email.
            $contact_email = sanitize_email($billing['email'] ?? '');

            $billing = [
                'first_name' => $shipping['first_name'] ?? '',
                'last_name' => $shipping['last_name'] ?? '',
                'company' => '',
                'address_1' => $shipping['address_1'] ?? '',
                'address_2' => $shipping['address_2'] ?? '',
                'city' => $shipping['city'] ?? '',
                'state' => $shipping['state'] ?? '',
                'postcode' => '',
                'country' => $shipping['country'] ?? 'CL',
                'phone' => $shipping['phone'] ?? '',
                'email' => $contact_email,
            ];
        }
        // FACTURA con checkbox desmarcado:
        // billing ya contiene los campos de Facturación y shipping permanece
        // intacto con los campos de Entrega.

        $fiscal['type'] = $type;
        $fiscal['use_shipping_as_billing'] = $use_shipping_as_billing;
        $fiscal['use_shipping_address'] = $use_shipping_as_billing;

        return [
            'billing' => $billing,
            'shipping' => $shipping,
            'fiscal' => $fiscal,
        ];
    }

    private static function validate_order_addresses($billing, $shipping) {
        foreach (['first_name', 'last_name', 'address_1', 'city', 'state'] as $key) {
            if (empty($shipping[$key])) {
                return new WP_Error(
                    'astro_shipping_address_missing',
                    'Revisa los datos de entrega antes de continuar.',
                    ['status' => 400]
                );
            }
        }

        foreach (['first_name', 'last_name', 'address_1', 'city', 'state'] as $key) {
            if (empty($billing[$key])) {
                return new WP_Error(
                    'astro_billing_address_missing',
                    'Revisa los datos de facturación antes de continuar.',
                    ['status' => 400]
                );
            }
        }

        if (empty($billing['email']) || !is_email($billing['email'])) {
            return new WP_Error(
                'astro_order_email_invalid',
                'Ingresa un correo electrónico válido.',
                ['status' => 400]
            );
        }

        return true;
    }

    private static function apply_order_addresses_for_document($order, $billing, $shipping, $fiscal) {
        if (!$order || !is_a($order, 'WC_Order')) {
            return new WP_Error(
                'astro_order_invalid',
                'Pedido inválido.',
                ['status' => 400]
            );
        }

        $normalized = self::normalize_order_addresses_for_document(
            $billing,
            $shipping,
            $fiscal
        );

        $valid = self::validate_order_addresses(
            $normalized['billing'],
            $normalized['shipping']
        );

        if (is_wp_error($valid)) {
            return $valid;
        }

        // ÚNICO punto donde el plugin decide billing/shipping.
        $order->set_address($normalized['billing'], 'billing');
        $order->set_address($normalized['shipping'], 'shipping');

        // Limpia metadatos defensivos de V5.51 si existieran.
        foreach ([
            '_astro_billing_address_intent',
            '_astro_shipping_address_intent',
            '_astro_address_mode',
            '_astro_address_intent_active',
        ] as $legacy_meta) {
            $order->delete_meta_data($legacy_meta);
        }

        return $normalized;
    }

    private static function update_order_fiscal_data($order, $fiscal) {
        $fiscal = is_array($fiscal) ? $fiscal : [];

        $type = sanitize_key($fiscal['type'] ?? 'boleta');
        if (!in_array($type, ['boleta', 'factura'], true)) {
            $type = 'boleta';
        }

        $order->update_meta_data('_astro_document_type', $type);

        if ($type === 'factura') {
            $rut = sanitize_text_field($fiscal['rut'] ?? '');
            $business_name = sanitize_text_field($fiscal['business_name'] ?? '');
            $business_activity = sanitize_text_field($fiscal['business_activity'] ?? '');
            $address = self::order_address_text($order, 'billing');

            if (!$rut || !$business_name || !$business_activity || !$address) {
                return new WP_Error(
                    'astro_invoice_missing',
                    'Completa todos los datos de factura.',
                    ['status' => 400]
                );
            }

            if (!self::validate_chilean_rut($rut)) {
                return new WP_Error(
                    'astro_invoice_rut',
                    'El RUT ingresado no es válido.',
                    ['status' => 400]
                );
            }

            $order->update_meta_data('_astro_invoice_rut', self::normalize_chilean_rut($rut));
            $order->update_meta_data('_astro_invoice_business_name', $business_name);
            $order->update_meta_data('_astro_invoice_business_activity', $business_activity);
            $order->update_meta_data(
                '_astro_invoice_use_shipping_address',
                !empty($fiscal['use_shipping_as_billing']) ? 'yes' : 'no'
            );

            // Compatibilidad con pedidos/versiones anteriores.
            $order->update_meta_data('_astro_invoice_address', $address);
        } else {
            $order->delete_meta_data('_astro_invoice_rut');
            $order->delete_meta_data('_astro_invoice_business_name');
            $order->delete_meta_data('_astro_invoice_business_activity');
            $order->delete_meta_data('_astro_invoice_address');
            $order->delete_meta_data('_astro_invoice_use_shipping_address');
        }

        return true;
    }

    private static function guest_order_from_request($request, $from_body = false) {
        if (!function_exists('wc_get_order')) {
            return new WP_Error('astro_payment_unavailable', 'WooCommerce no está disponible.', ['status' => 500]);
        }

        $id = (int) $request['id'];
        $order = $id ? wc_get_order($id) : false;
        $body = $from_body ? self::json_body($request) : [];
        $order_key = sanitize_text_field(
            $from_body ? ($body['order_key'] ?? '') : ($request->get_param('order_key') ?? '')
        );

        if (!$order || !$order_key || !hash_equals((string) $order->get_order_key(), (string) $order_key)) {
            return new WP_Error('astro_order_not_found', 'Pedido no encontrado.', ['status' => 404]);
        }

        if ((int) $order->get_customer_id() > 0) {
            return new WP_Error('astro_auth_required', 'No autenticado.', ['status' => 401]);
        }

        return $order;
    }

    public static function guest_order($request) {
        $order = self::guest_order_from_request($request, false);
        if (is_wp_error($order)) return $order;
        return self::order_data($order);
    }

    public static function pay_guest_order($request) {
        $order = self::guest_order_from_request($request, true);
        if (is_wp_error($order)) return $order;
        return self::process_existing_order_payment($request, $order);
    }

    public static function pay_order($request) {
        $user = self::current_user();
        if (is_wp_error($user)) return $user;

        if (!function_exists('wc_get_order')) {
            return new WP_Error('astro_payment_unavailable', 'WooCommerce no está disponible.', ['status' => 500]);
        }

        $id = (int) $request['id'];
        $order = wc_get_order($id);

        if (!$order || (int) $order->get_customer_id() !== (int) $user->ID) {
            return new WP_Error('astro_order_not_found', 'Pedido no encontrado.', ['status' => 404]);
        }

        return self::process_existing_order_payment($request, $order);
    }

    private static function process_existing_order_payment($request, $order) {
        if (!class_exists('WC_Payment_Gateways')) {
            return new WP_Error('astro_payment_unavailable', 'WooCommerce no está disponible.', ['status' => 500]);
        }

        $id = (int) $order->get_id();

        if (!self::order_can_retry_payment($order)) {
            return new WP_Error(
                'astro_order_not_payable',
                'Este pedido ya no está disponible para pago.',
                ['status' => 400]
            );
        }

        // WooCommerce no incluye "cancelled" entre los estados válidos de
        // needs_payment(). Si el cliente decidió reintentar un pedido cancelado
        // y nunca pagado, lo devolvemos a pending justo antes de iniciar un
        // nuevo intento con el mismo order_id.
        if ($order->has_status('cancelled')) {
            $order->update_status(
                'pending',
                'Pedido reactivado por el cliente para reintentar el pago.'
            );

            // Volvemos a leer la orden después de la transición para trabajar
            // con su estado persistido.
            $order = wc_get_order($id);

            if (!$order) {
                return new WP_Error(
                    'astro_order_reload_failed',
                    'No pudimos preparar el pedido para un nuevo intento de pago.',
                    ['status' => 500]
                );
            }
        }

        $body = self::json_body($request);
        $billing = self::sanitize_order_address_payload($body['billing_address'] ?? [], false);
        $shipping = self::sanitize_order_address_payload($body['shipping_address'] ?? [], true);
        $fiscal_payload = is_array($body['fiscal_document'] ?? null)
            ? $body['fiscal_document']
            : [];

        // Un pedido pendiente conserva el documento con el que fue creado,
        // aunque el administrador cambie posteriormente la configuración.
        $existing_document_type = sanitize_key((string) $order->get_meta('_astro_document_type', true));
        if (in_array($existing_document_type, ['boleta', 'factura'], true)) {
            $fiscal_payload['type'] = $existing_document_type;
        }

        $normalized = self::apply_order_addresses_for_document(
            $order,
            $billing,
            $shipping,
            $fiscal_payload
        );

        if (is_wp_error($normalized)) {
            return $normalized;
        }

        $billing = $normalized['billing'];
        $shipping = $normalized['shipping'];
        $fiscal_payload = $normalized['fiscal'];

        // En reintentos de pedidos pendientes/cancelados, exactamente la misma
        // regla se aplica ANTES de process_payment(). No se toca después.
        $fiscal_result = self::update_order_fiscal_data($order, $fiscal_payload);
        if (is_wp_error($fiscal_result)) {
            return $fiscal_result;
        }

        $requested_gateway = sanitize_key($body['payment_method'] ?? '');
        $gateway_id = $requested_gateway ?: (string) $order->get_payment_method();

        if (!$gateway_id) {
            return new WP_Error('astro_payment_method_missing', 'El pedido no tiene un medio de pago asociado.', ['status' => 400]);
        }

        // Solo medios habilitados: payment_gateways() incluye también los desactivados
        // y algunos (contra entrega) marcan el pedido como pagado sin cobrar.
        $gateways = WC_Payment_Gateways::instance()->get_available_payment_gateways();
        $gateway = $gateways[$gateway_id] ?? null;

        if (!$gateway || !is_object($gateway) || !method_exists($gateway, 'process_payment')) {
            return new WP_Error('astro_payment_gateway_missing', 'El medio de pago seleccionado no está disponible.', ['status' => 400]);
        }

        $order->set_payment_method($gateway);
        $order->save();

        try {
            $result = $gateway->process_payment($order->get_id());
        } catch (Throwable $e) {
            return new WP_Error('astro_payment_failed', $e->getMessage() ?: 'No fue posible iniciar el pago.', ['status' => 500]);
        }

        if (!is_array($result) || empty($result['redirect'])) {
            return new WP_Error('astro_payment_redirect_missing', 'El medio de pago no devolvió una URL de pago.', ['status' => 500]);
        }

        $redirect = esc_url_raw((string) $result['redirect']);

        if (!$redirect) {
            return new WP_Error('astro_payment_redirect_invalid', 'La URL de pago no es válida.', ['status' => 500]);
        }

        return [
            'ok' => true,
            'order_id' => $order->get_id(),
            'gateway' => $gateway_id,
            'redirect_url' => $redirect,
        ];
    }


    public static function claim_order($request) {
        $user=self::current_user(); if(is_wp_error($user))return $user; $b=self::json_body($request); $id=(int)($b['order_id']??0); $order=$id?wc_get_order($id):false;
        // La clave demuestra que quien reclama es quien creó el pedido.
        if(!$order||!hash_equals((string)$order->get_order_key(),(string)($b['order_key']??'')))return new WP_Error('astro_order_not_found','Pedido no encontrado.',['status'=>404]);
        if((int)$order->get_customer_id()===(int)$user->ID)return ['claimed'=>true];
        if((int)$order->get_customer_id()!==0)return new WP_Error('astro_order_owned','Ese pedido ya pertenece a otra cuenta.',['status'=>403]);
        $email=strtolower(trim($order->get_billing_email()));
        if($email!==strtolower(trim($user->user_email)))return new WP_Error('astro_order_mismatch','El email del pedido no coincide con tu cuenta.',['status'=>403]);
        $created=$order->get_date_created(); if(!$created || (time()-$created->getTimestamp())>900)return new WP_Error('astro_order_claim_expired','El plazo para asociar este pedido expiró.',['status'=>403]);
        $order->set_customer_id($user->ID); $order->save(); return ['claimed'=>true];
    }

}


register_activation_hook(__FILE__, ['Astro_Headless_Auth', 'activate']);
register_deactivation_hook(__FILE__, ['Astro_Headless_Auth', 'deactivate']);
Astro_Headless_Auth::init();
