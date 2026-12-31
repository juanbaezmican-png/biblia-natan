// =====================================================================
// sw.js — Que la app se abra también sin internet.
//
// La primera vez guarda en el dispositivo todos los archivos de la app,
// con la Reina-Valera 1909 y la NBV. Después se abre siempre desde ahí.
//
// AL PUBLICAR CAMBIOS hay que subir el número de VERSION (el mismo que
// llevan los "?v=" de index.html y app.js): así cada dispositivo descarga
// lo nuevo y lo usa la siguiente vez que se abra la app.
// =====================================================================
const VERSION = 27;
const CAJA = `biblia-${VERSION}`;
// El diccionario y el comentario van aparte (los guarda estudio.js), para no
// descargarlos otra vez con cada cambio. Si cambian, subir aquí y allí el número.
const CAJA_ESTUDIO = "biblia-estudio-1";
const ARCHIVOS = [
  "./", "estilos.css", "libros.js", "versiculo-dia.js", "modulos.js", "enlinea.js", "documentos.js", "libreria.js", "estudio.js", "sincro.js", "app.js",
  "manifest.webmanifest", "datos/rv1909.json", "datos/nbv.json", "datos/originales.json", "lib/sql-wasm.js", "lib/sql-wasm.wasm",
  "lib/pdf.js", "lib/pdf.worker.js",
  "iconos/icono-180.png", "iconos/icono-192.png", "iconos/icono-512.png",
];

self.addEventListener("install", (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CAJA).then((c) =>
    c.addAll(ARCHIVOS.map((a) => new Request(a, { cache: "reload" })))));
});

self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith("biblia-") && k !== CAJA && k !== CAJA_ESTUDIO) await caches.delete(k);
    await self.clients.claim();
  })());
});

// Solo se ocupa de los archivos de la app; la sincronización va aparte
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  e.respondWith((async () => {
    const caja = await caches.open(CAJA);
    const pedido = e.request.mode === "navigate" ? "./" : e.request;
    if (url.pathname.includes("/datos/estudio/")) {
      return await (await caches.open(CAJA_ESTUDIO)).match(pedido, { ignoreSearch: true }) || fetch(e.request);
    }
    return await caja.match(pedido, { ignoreSearch: true }) || fetch(e.request);
  })());
});
