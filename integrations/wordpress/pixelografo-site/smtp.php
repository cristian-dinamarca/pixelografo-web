<?php
// Envío de correo por SMTP con variables del servidor (Coolify). La contraseña
// no se guarda en la base de datos. Sin SMTP_HOST no cambia nada, de modo que
// también se puede usar un plugin de correo.
if (!defined('ABSPATH')) exit;

add_action('wp_mail_failed', function ($error) {
    error_log('[Pixelógrafo] Falló el envío de correo: ' . $error->get_error_message());
});

if (!getenv('SMTP_HOST')) return;

function pixelografo_smtp_from() {
    $from = getenv('SMTP_FROM') ?: getenv('SMTP_USER');
    return is_email($from) ? $from : '';
}

add_action('phpmailer_init', function ($mailer) {
    $port = (int) (getenv('SMTP_PORT') ?: 465);
    $mailer->isSMTP();
    $mailer->Host = getenv('SMTP_HOST');
    $mailer->Port = $port;
    // Siempre cifrado: 465 usa TLS directo y los demás puertos, STARTTLS.
    $mailer->SMTPSecure = $port === 465 ? 'ssl' : 'tls';
    $mailer->SMTPAuth = (bool) getenv('SMTP_USER');
    $mailer->Username = (string) getenv('SMTP_USER');
    $mailer->Password = (string) getenv('SMTP_PASSWORD');
    $mailer->Timeout = 8; // Responde antes de que el sitio deje de esperar.
}, 20);

// Los servidores suelen rechazar remitentes distintos de la cuenta autenticada.
// Prioridad 20: después del remitente que propone WooCommerce.
add_filter('wp_mail_from', function ($from) {
    return pixelografo_smtp_from() ?: $from;
}, 20);
add_filter('wp_mail_from_name', function ($name) {
    return $name === 'WordPress' ? wp_specialchars_decode(get_option('blogname'), ENT_QUOTES) : $name;
}, 20);
