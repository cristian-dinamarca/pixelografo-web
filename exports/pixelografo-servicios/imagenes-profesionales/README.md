# Imágenes del catálogo: interfaces y fotografía real

Esta es la versión vigente. No utiliza los mockups fotorealistas generados con IA que se probaron y descartaron.

Las 19 interfaces se diseñaron expresamente con texto real en español y se rasterizaron desde SVG. Son conceptos visuales de servicios; no capturas de proyectos entregados ni de software ya operativo. Los tres servicios fotográficos usan fotografías reales de referencia de Pexels, no trabajos de Pixelógrafo.

Cada JPG mide 1100 × 1467 px y pesa menos de 205 KB. `manifest.json` vincula cada imagen con su SKU. `../actualizar-imagenes.csv` actualiza únicamente las imágenes de los 22 productos existentes.

## Fuentes fotográficas

Se conservan los originales descargados en `fuentes/`. Licencia: https://www.pexels.com/license/

- Eventos: https://www.pexels.com/photo/people-having-a-conversation-8761648/
- Book: https://www.pexels.com/photo/brunette-woman-posing-in-a-studio-18422257/
- Retrato: https://www.pexels.com/photo/headshot-of-an-afro-haired-woman-in-black-top-7623670/
- Arquitectura del ejemplo web: https://www.pexels.com/photo/a-modern-concrete-construction-in-city-18006824/
- Paisaje del blog: https://www.pexels.com/photo/beautiful-landscape-of-mountains-and-mountain-meadows-6153129/
- Equipo del sitio corporativo: https://www.pexels.com/photo/a-people-having-conference-together-8344905/
- Cerámica: https://www.pexels.com/photo/ceramic-vase-on-table-8767273/
- Cerámica: https://www.pexels.com/photo/ceramic-vase-on-the-concrete-box-6944986/
- Cerámica: https://www.pexels.com/photo/gray-ceramic-vase-in-close-up-shot-4611227/
- Cerámica: https://www.pexels.com/photo/dried-flowers-in-white-ceramic-vase-4612458/

## Regeneración

Desde la raíz del repositorio: `node exports/pixelografo-servicios/imagenes-profesionales/render.cjs`.

El script usa `sharp`, los originales de Pexels guardados y los datos del catálogo. No llama a un modelo generativo.

Publicación comprobada: los 22 productos usan las nuevas imágenes. Book digital usa `px-real-foto-book-v2.jpg`. La portada y las tres colecciones también se actualizaron en WordPress. El ajuste CSS elimina el margen interior y la mezcla de color únicamente para las imágenes `px-real-`; requiere desplegar el código.
