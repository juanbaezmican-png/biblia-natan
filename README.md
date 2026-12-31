# Biblia accesible

Lector de la Biblia pensado para usarse con **VoiceOver** en iPhone y Mac.

- Ir a cualquier pasaje escribiendo o dictando ("Juan 3:16", "primera de Corintios 13", "San Juan tres dieciséis").
- Versículo del día, con un botón para leer su capítulo entero.
- Subrayados, notas y etiquetas por versículo.
- Guardados, y notas que se buscan, se ordenan (Biblia, fecha, alfabético) y se filtran (fecha, color, etiqueta).
- Copiar y compartir uno o varios versículos, y leerlos en las otras versiones añadidas.
- Griego y hebreo en español: de cada palabra a su original, cómo suena, cómo se traduce, de dónde viene y dónde aparece.
- Libros en PDF: se leen por capítulos, con índice, búsqueda, notas, subrayados y marcadores.
- Comentario de cada capítulo y de cada versículo, e introducción a cada libro.
- Diccionario bíblico, con más de 6.500 artículos.
- Buscar palabras en toda la Biblia.
- Se abre sin internet después de la primera vez.

Copia para Natán, a partir de la app de cristiandurango18-sys.

## Archivos

| Archivo | Qué hace |
|---|---|
| `index.html` | La estructura de la página |
| `estilos.css` | El aspecto |
| `libros.js` | Los 66 libros y cómo se entienden los pasajes escritos |
| `versiculo-dia.js` | La lista de pasajes del versículo del día |
| `app.js` | Todo lo que la app hace |
| `modulos.js` | Añadir versiones desde módulos de e-Sword (.bbli, .bblx) |
| `enlinea.js` | NTV y LBLA, capítulo a capítulo, desde [API.Bible](https://api.bible) con una clave personal |
| `documentos.js` | Convierte un PDF en párrafos, títulos y páginas, y lo guarda en el dispositivo |
| `libreria.js` | La pestaña Libros |
| `estudio.js` | El diccionario bíblico y el comentario |
| `sincro.js` | Sincronizar las marcas entre dispositivos, con Firebase |
| `sw.js` | Guarda la app en el dispositivo. **Al publicar cambios, subir `VERSION` y los `?v=`** |
| `firebase/reglas.json` | Quién puede leer y escribir en la base de datos de Firebase |
| `lib/` | [sql.js](https://github.com/sql-js/sql.js) 1.13.0 (licencia MIT), para leer los módulos |
| `lib/pdf.js`, `lib/pdf.worker.js` | [pdf.js](https://github.com/mozilla/pdf.js) 4.10.38, edición «legacy» (licencia Apache 2.0) |
| `datos/nbv.json` | Biblica® Open Nueva Biblia Viva 2008, © 2006, 2008 Biblica, Inc., [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed.es). Hecho con `herramientas/hacer_nbv.py` |
| `datos/estudio/` | Diccionario y comentario, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed.es), de [Bible Aquifer](https://github.com/BibleAquifer): Aquifer Open Bible Dictionary y Aquifer Open Study Notes, © 2026 Mission Mutual, adaptados de Tyndale Open Bible Dictionary y Tyndale Open Study Notes, © 2023 Tyndale House Publishers; Biblica Study Notes y Biblica Bible Dictionary, © 2023 Biblica, Inc. Hecho con `herramientas/hacer_estudio.py`, que explica los cambios. **Si cambian, subir `CAJA_ESTUDIO` en `estudio.js` y `sw.js`** |
| `datos/originales.json` | Griego y hebreo, hecho con `herramientas/hacer_originales.py`. Licencia CC BY-SA, por incluir datos de [Open Scriptures](https://github.com/openscriptures/strongs) |
| `datos/rv1909.json` | Texto de la Reina-Valera 1909 (dominio público) |

## Derechos de autor

Este repositorio solo contiene textos de dominio público o con licencia libre. Las versiones con
derechos de autor (RVR1960, NTV, LBLA…) no se suben nunca aquí. La NTV y la
LBLA llegan desde API.Bible, con la clave que cada persona escribe en Ajustes;
otras se cargan desde un archivo en el propio dispositivo. Los textos y la clave
se guardan solo ahí. **No poner nunca la clave en el código.**

Texto de la RV1909 obtenido de [scrollmapper/bible_databases](https://github.com/scrollmapper/bible_databases).
En esa copia, 12 capítulos dejaban versículos vacíos al final porque su texto
estaba en el versículo o el capítulo de al lado (Jonás 1:17 aparecía como 2:1).
Aquí están repartidos con la numeración habitual, sin cambiar ninguna palabra.
