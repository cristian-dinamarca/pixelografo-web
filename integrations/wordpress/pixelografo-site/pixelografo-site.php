<?php
/**
 * Plugin Name: Pixelógrafo · Sitio web
 * Description: Contenido editorial para el sitio Astro de Pixelógrafo. Edita en Ajustes → Pixelógrafo.
 * Version: 1.1.0
 */
if (!defined('ABSPATH')) exit;
require_once __DIR__ . '/smtp.php';
function pixelografo_site_defaults() {
    return json_decode(file_get_contents(__DIR__ . '/defaults.json'), true) ?: [];
}
function pixelografo_site_sanitize($input) {
    $result = [];
    foreach (pixelografo_site_defaults() as $key => $default) {
        $value = isset($input[$key]) && is_string($input[$key]) ? $input[$key] : $default;
        if (str_ends_with($key, '_color')) {
            $result[$key] = sanitize_hex_color($value) ?: $default;
        } elseif (str_ends_with($key, '_url') || str_ends_with($key, '_image')) {
            // Allow Astro-relative paths or HTTP(S), never executable URL schemes.
            if (preg_match('#^/(?![/\\\\])[^\s\\\\]*$#', $value)) {
                $result[$key] = $value;
            } else {
                $result[$key] = esc_url_raw($value, ['http', 'https']) ?: $default;
            }
        } else {
            $result[$key] = sanitize_text_field($value);
        }
    }
    return $result;
}
function pixelografo_site_content() {
    return pixelografo_site_sanitize(array_merge(pixelografo_site_defaults(), (array) get_option('pixelografo_site', [])));
}
add_action('rest_api_init', function () {
    register_rest_route('pixelografo/v1', '/site', [
        'methods' => 'GET',
        'permission_callback' => '__return_true',
        'callback' => function () {
            $response = new WP_REST_Response(pixelografo_site_content());
            $response->header('Cache-Control', 'no-store');
            return $response;
        },
    ]);
});
add_action('admin_init', function () {
    register_setting('pixelografo_site', 'pixelografo_site', [
        'type' => 'array', 'sanitize_callback' => 'pixelografo_site_sanitize',
        'default' => pixelografo_site_defaults(),
    ]);
});
add_action('admin_menu', function () {
    add_options_page('Pixelógrafo · Sitio web', 'Pixelógrafo', 'manage_options', 'pixelografo-site', 'pixelografo_site_admin');
});
function pixelografo_site_admin() {
    if (!current_user_can('manage_options')) return;
    wp_enqueue_media();
    $values = pixelografo_site_content();
    $groups = [
        'Cabecera y campaña' => ['announcement'=>'Anuncio superior', 'campaign_title'=>'Título de campaña', 'campaign_label'=>'Texto secundario', 'campaign_url'=>'Enlace de campaña'],
        'Portada' => ['hero_eyebrow'=>'Texto de entrada', 'hero_title'=>'Título principal', 'hero_description'=>'Descripción', 'hero_image'=>'Imagen principal', 'hero_alt'=>'Descripción de la imagen', 'hero_button'=>'Texto del botón', 'hero_url'=>'Enlace del botón', 'hero_color'=>'Fondo de portada y superficies de apoyo', 'accent_color'=>'Color principal de botones y enlaces', 'products_title'=>'Título de productos recientes'],
    ];
    for ($i=1; $i<=3; $i++) $groups['Colección ' . $i] = ["collection_{$i}_title"=>'Título', "collection_{$i}_image"=>'Imagen', "collection_{$i}_button"=>'Texto del botón', "collection_{$i}_url"=>'Enlace'];
    $groups['Inspiración y pie'] = ['feature_title'=>'Título de inspiración', 'feature_text'=>'Texto de inspiración', 'feature_image'=>'Imagen de inspiración', 'feature_button'=>'Texto del botón', 'feature_url'=>'Enlace', 'about_title'=>'Título de presentación', 'about_text'=>'Texto de presentación', 'footer_text'=>'Texto del pie', 'footer_title'=>'Título de la franja del pie', 'footer_intro'=>'Descripción de la franja del pie', 'footer_button'=>'Botón de la franja del pie', 'footer_url'=>'Enlace del botón del pie'];
    echo '<div class="wrap"><h1>Pixelógrafo · Sitio web</h1><p>Los cambios guardados se muestran al volver a cargar Astro. Productos, precios, imágenes de producto y categorías se editan en WooCommerce.</p><p>Los enlaces pueden ser rutas de Astro, por ejemplo <code>/tienda?category=desarrollo-web</code>. Selecciona las imágenes desde la biblioteca de WordPress.</p><form method="post" action="options.php">';
    settings_fields('pixelografo_site');
    foreach ($groups as $group=>$fields) {
        echo '<h2>'.esc_html($group).'</h2><table class="form-table" role="presentation">';
        foreach ($fields as $key=>$label) {
            $image = str_ends_with($key, '_image');
            $type = str_ends_with($key, '_color') ? 'color' : 'text';
            echo '<tr><th><label for="'.esc_attr($key).'">'.esc_html($label).'</label></th><td><input class="regular-text" id="'.esc_attr($key).'" name="pixelografo_site['.esc_attr($key).']" type="'.$type.'" value="'.esc_attr($values[$key]).'">';
            if ($image) echo ' <button type="button" class="button pixelografo-media" data-field="'.esc_attr($key).'">Elegir imagen</button>';
            echo '</td></tr>';
        }
        echo '</table>';
    }
    submit_button('Guardar cambios');
    echo '</form></div>';
    ?>
    <script>
    document.querySelectorAll('.pixelografo-media').forEach(button => button.addEventListener('click', () => {
        const frame = wp.media({title:'Elegir imagen', library:{type:'image'}, multiple:false});
        frame.on('select', () => { document.getElementById(button.dataset.field).value = frame.state().get('selection').first().toJSON().url; });
        frame.open();
    }));
    </script>
    <?php
}
