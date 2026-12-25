# Detección de cuentas por correo

Aplicar `email-account-detection.patch` al plugin `astro-headless-auth` del backend WordPress. Se aplicó también al sitio Local `tienda`.

`POST /wp-json/astro/v1/auth/code/request` acepta `existing_only: true`: si el correo no tiene cuenta devuelve `exists: false` sin enviar código ni crear usuarios; si tiene cuenta envía el código y devuelve `exists: true`. La solicitud normal sigue permitiendo registro después de verificar el correo. Conserva validación, caducidad y límite de envío del plugin.

El frontend usa este modo al salir del campo de correo en checkout. El código se valida en el backend; el modal no muestra ni genera códigos.

## Correo de verificación

`verification-email-template.patch` aplica la cabecera, pie, estilos y remitente de WooCommerce al código de acceso mediante `WC()->mailer()`. Aplicado también al plugin local `astro-headless-auth`. Conserva el envío básico si WooCommerce no está disponible.
