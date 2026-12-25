# Protección de datos — Pixelógrafo

Estado: adecuación técnica parcial. Este documento no certifica cumplimiento integral ni sustituye la revisión jurídica y operativa. No se han revisado el servidor WordPress en producción, sus plugins activos, los contratos ni el buzón de correo.

## Responsable confirmado por la empresa

Pixelógrafo SpA · RUT 78.560.519-5. Giro: venta al por menor por correo, internet y vía telefónica. Antonio Bellet 193, oficina 1210, Providencia, Santiago. Canal para derechos: datos@pixelografo.cl. La entrega real de mensajes a ese buzón debe comprobarla el administrador; este trabajo no envía correos de prueba.

## Cambios implementados

- `/privacidad`: identificación, contacto, finalidades de compra/cuenta/reseñas, destinatarios conocidos, almacenamiento y derechos.
- `/cookies`: inventario real del navegador y control para borrar datos locales de compra. Se explica que no elimina pedidos del servidor ni cierra la sesión.
- Avisos junto a los formularios de acceso, checkout, perfil, dirección y reseñas.
- Guardado de dirección/perfil para compras futuras desmarcado por defecto. La compra no se condiciona a autorizar marketing.
- Dirección local con vencimiento de 90 días; borrador temporal con vigencia de 6 horas validada al recuperarlo. Se rechazan borradores antiguos sin fecha.
- Identificador de recuperación del checkout en sessionStorage en lugar de localStorage. Eliminación del identificador persistente antiguo al entrar al checkout y del temporal al confirmar el pago.
- Borrado de la dirección local al desmarcar la opción de guardado.
- Rechazo de mutaciones API con Origin ajeno o Sec-Fetch-Site cross-site. Las integraciones servidor a servidor sin Origin conservan su funcionamiento; la autenticación/autorización de cada endpoint sigue siendo necesaria.
- API sin caché; cabeceras nosniff, política de permisos y referrer restrictivo. Checkout/cuenta/pago/API no transmiten Referrer ni se indexan mediante X-Robots-Tag.

No se instaló un banner decorativo ni categorías de consentimiento vacías: el código revisado no integra Google Analytics, Meta Pixel, publicidad o newsletter. Esto no demuestra que el CDN, WordPress o servicios externos no agreguen otros tratamientos. Si se incorpora analítica/marketing/embeds opcionales, se debe bloquear su carga antes de elegir; aceptar/rechazar/configurar deben tener igual accesibilidad, poder revocarse y generar evidencia persistente. Un valor en localStorage por sí solo no es un registro auditable de consentimiento del servidor.

Los favoritos se guardan por acción del usuario en `pixelografo_favorites_v1` (localStorage): identificador, nombre, enlace e imagen del producto. Se eliminan al quitar el favorito o borrar los datos del sitio y no se sincronizan con la cuenta. Documentados en `/cookies` y `/privacidad`.

## Inventario técnico inicial

| Actividad | Datos y origen | Uso | Sistemas/destinatarios observados | Conservación comprobada / pendiente |
| --- | --- | --- | --- | --- |
| Cuenta por código | Correo proporcionado por el cliente; código de acceso | Identificación y consulta de cuenta/pedidos | Astro, API auth de WordPress, proveedor de correo por identificar | Cookie de cuenta: máximo 365 días; validez del token/código y retención del cliente en servidor pendientes |
| Carrito | Productos, cantidades, token | Preparar compra | Astro y WooCommerce Store API | Cookie cart token: 30 días; nonce: 1 día; purga de carritos/respaldos del backend pendiente |
| Checkout/pedido | Nombre, correo, teléfono opcional, dirección; datos de factura cuando se elige | Contrato, pago, entrega, documentos tributarios | WordPress/WooCommerce, Webpay; operador de despacho y correo por confirmar | Borrador local utilizable 6 horas. Pedidos/tributación/backups: aprobar plazos y excepciones con asesoría; no inventar ni aplicar una purga masiva |
| Recuperación de checkout | Email, billing, snapshot de carrito, token | Continuar un intento de compra | Endpoint `/astro/v1/checkout-session` y enlace de recuperación | Token local: pestaña. Servidor recibe datos durante el ingreso del formulario; TTL, purga y eventual automatización de correo pendientes de revisar |
| Guardar dirección opcional | Dirección elegida por el cliente | Facilitar próxima compra | localStorage en invitados; perfil de WordPress en cuenta | Dirección local caduca a los 90 días, se elimina al detectar expiración o por control manual; no equivale a eliminación del servidor |
| Opiniones | Nombre del autor, texto, valoración, imágenes/video voluntarios | Publicar opinión | API reviews, WordPress y biblioteca de medios | Revisar moderación, retiro, metadatos EXIF y conservación de contenido/archivos/consentimientos en backend |
| Recursos externos | IP y metadatos técnicos del navegador | Cargar imágenes | Medios de WooCommerce y Unsplash | Identificar entidad, país, subencargados y transferencias; revisar cabeceras/cache del proveedor |
| Infraestructura | Logs y direcciones IP según configuración | Operación/seguridad | Adaptador Cloudflare en build; proveedor real de hosting por confirmar | Verificar despliegue, acceso a logs, región, backups y eliminación |

## Obligaciones de la empresa antes de declarar cumplimiento completo

| Pendiente | Evidencia que debe conservarse |
| --- | --- |
| Revisar la versión vigente de la Ley 19.628 modificada por la 21.719 y sus transitorios/reglamentos | Informe jurídico con fecha, texto consultado y obligaciones aplicables. El checklist comercial enlazado puede estar desactualizado |
| Aprobar la política pública, bases de licitud y tabla de conservación de cada tratamiento | Versión aprobada, fecha, responsable, fundamento y criterios de eliminación; actualizar `/privacidad` con plazos reales del servidor |
| Activar y probar `datos@pixelografo.cl`, asignar titular y suplente | Prueba de recepción/entrega; control de ausencias y procedimiento de escalamiento |
| Identificar todos los encargados/proveedores y transferencias internacionales | Contratos de encargo, entidades, países, subencargados y garantías que correspondan |
| Auditar WordPress y automatizaciones | Inventario de plugins, marketing, checkout recovery, roles, versiones y permisos; desactivar campañas sin base válida |
| Implementar retención del servidor y copias de seguridad | Configuración/ejecuciones de purga, períodos aprobados, restauración ensayada y restricciones de acceso |
| Mantener seguridad y respuesta a incidentes | HTTPS real, actualización de plugins, MFA de administradores, revisión de roles, logs sin PII innecesaria, alertas, procedimiento y evaluación de notificación |
| Documentar evidencia de autorizaciones opcionales | Fecha, versión de aviso, finalidad, acción afirmativa y retiro; comprobar persistencia backend para guardado de perfil y publicación de reseñas |
| Evaluar riesgos según tratamientos reales | Registro de actividades y evaluación de riesgos; determinar si procede evaluación de impacto o medidas reforzadas, sin asumir obligaciones generales de delegado |
| Confirmar que datos de menores/sensibles no se recopilan sin medidas apropiadas | Revisión de reseñas, adjuntos y operaciones; procedimiento de moderación |

## Procedimiento propuesto para solicitudes de derechos

1. Recibir solicitudes en datos@pixelografo.cl; registrar número interno, fecha, derecho solicitado y responsable. No pedir copia de cédula por defecto.
2. Verificar identidad de forma proporcional: preferir el correo de compra y mecanismos seguros existentes; no solicitar códigos de acceso ni contraseñas por correo.
3. Localizar datos en WordPress, pedidos, medios, correos, logs y encargados; el borrado local del navegador no sustituye esta búsqueda.
4. Evaluar alcance, conservación obligatoria y derechos de terceros. No borrar pedidos/documentos tributarios de forma automática sin analizar las excepciones aplicables.
5. Responder dentro del plazo legal aplicable a la norma vigente; registrar prórroga si corresponde, su fundamento y comunicación al titular. No adoptar el plazo de un artículo comercial sin verificarlo.
6. Ejecutar corrección/supresión/bloqueo u oposición autorizados. Para acceso/portabilidad, preparar datos pertinentes y entregar por canal seguro; evitar adjuntos abiertos con información de terceros.
7. Registrar resultado, fecha, fundamento si se rechaza y vías de reclamación; comunicar instrucciones a encargados cuando proceda.

Registro mínimo: ID, recepción, derecho, canal, verificación, sistemas revisados, encargado, fecha límite calculada, acciones, respuesta, fecha de cierre. Restringir acceso y establecer conservación del propio registro.

## Fuentes

- Checklist proporcionado: https://protecciondatosweb.cl/checklist-cumplimiento-ley-21719/
- Texto oficial para revisión de versiones: https://www.bcn.cl/leychile/Navegar?idNorma=1209272
- Ley de protección de la vida privada: https://www.bcn.cl/leychile/navegar?idNorma=141599

## Verificación reproducible

`node tests/privacy-controls.mjs` comprueba rechazo de orígenes ajenos, caducidad de borradores, borrado local selectivo y guardado opcional. `npm run check` y `npm run build` verifican integración/tipos. La comprobación de correo, HTTPS, operación backend y contratos requiere el entorno real y responsables de la empresa.
