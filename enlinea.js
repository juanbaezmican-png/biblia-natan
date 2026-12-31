// =====================================================================
// enlinea.js — Biblias con derechos de autor (NTV, LBLA…) desde API.Bible,
// el servicio oficial de la Sociedad Bíblica Americana.
//
// Hace falta una clave personal y gratuita (https://api.bible), que se
// escribe en Ajustes y se queda SOLO en este dispositivo. Nunca se pone en
// el código: este repositorio es público.
//
// Lo que piden sus condiciones, y dónde se cumple:
//  - Mostrar los derechos y un enlace a API.Bible: derechos(), que app.js
//    pone al final de cada capítulo.
//  - Contar cada lectura con su contador FUMS: contar().
//  - Guardar menos de 500 versículos seguidos de cada versión, y
//    renovarlos: podar() y las fechas RENOVAR y CADUCA.
//  - No cambiar el texto, ni convertirlo en audio. La app no tiene lectura
//    en voz alta propia: solo enseña texto, y VoiceOver lo lee.
// =====================================================================

const EnLinea = (() => {
  const SERVIDOR = "https://rest.api.bible/v1";
  const CONTADOR = "https://pkg.api.bible/fumsV3.min.js";
  const DIA = 24 * 60 * 60 * 1000;
  const RENOVAR = 14 * DIA;    // con más días se vuelve a pedir, si hay internet
  const CADUCA = 30 * DIA;     // con más días no se puede usar
  const MAX_SEGUIDOS = 499;
  const ESPERA = 15000;

  // Las que se ofrecen, si la clave tiene permiso para ellas
  const CONOCIDAS = {
    "826f63861180e056-01": { id: "api-ntv", nombre: "Nueva Traducción Viviente", abrev: "NTV" },
    "e3f420b9665abaeb-01": { id: "api-lbla", nombre: "La Biblia de las Américas", abrev: "LBLA" },
    "ce11b813f9a27e20-01": { id: "api-nbla", nombre: "Nueva Biblia de las Américas", abrev: "NBLA" },
  };
  // La RV1960 no estaba en su catálogo en diciembre de 2026. Si algún día
  // la añaden, aparecerá sola al volver a guardar la clave.
  const esRV1960 = (b) => /reina.?valera/i.test(b.name || "") && /1960/.test(b.name);

  // Los 66 libros, en el orden de libros.js
  const CODIGOS = ("GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST JOB PSA PRO ECC SNG ISA JER LAM " +
    "EZK DAN HOS JOL AMO OBA JON MIC NAM HAB ZEP HAG ZEC MAL MAT MRK LUK JHN ACT ROM 1CO 2CO GAL EPH PHP COL 1TH 2TH " +
    "1TI 2TI TIT PHM HEB JAS 1PE 2PE 1JN 2JN 3JN JUD REV").split(" ");

  const leerLocal = (k, porDefecto) => {
    try { return JSON.parse(localStorage.getItem("biblia." + k)) ?? porDefecto; } catch { return porDefecto; }
  };
  const escribirLocal = (k, v) => { try { localStorage.setItem("biblia." + k, JSON.stringify(v)); } catch {} };

  const clave = () => leerLocal("claveApi", "");
  const lista = () => (clave() ? leerLocal("enLinea", []) : []);
  const es = (id) => lista().some((v) => v.id === id);

  // ---------- Los capítulos leídos, en IndexedDB ----------
  function abrirBD() {
    return new Promise((ok, mal) => {
      const pet = indexedDB.open("biblia-enlinea", 1);
      pet.onupgradeneeded = () => pet.result.createObjectStore("capitulos");
      pet.onsuccess = () => ok(pet.result);
      pet.onerror = () => mal(pet.error);
    });
  }
  async function operar(modo, fn) {
    const bd = await abrirBD();
    try {
      return await new Promise((ok, mal) => {
        const tx = bd.transaction("capitulos", modo);
        const pet = fn(tx.objectStore("capitulos"));
        tx.oncomplete = () => ok(pet?.result);
        tx.onerror = tx.onabort = () => mal(tx.error);
      });
    } finally { bd.close(); }
  }
  const llave = (id, l, c) => `${id}/${l}.${c}`;

  // ---------- Pedir ----------
  class ErrorApi extends Error {}
  function explicar(estado, mensaje) {
    if (/limit exceeded/i.test(mensaje)) return "Se han gastado las consultas de este mes en API.Bible.";
    if (/not authorized/i.test(mensaje)) return "Tu cuenta de API.Bible no tiene elegida esta Biblia.";
    if (/application is/i.test(mensaje)) return "Tu cuenta de API.Bible no está activa.";
    if (/api key/i.test(mensaje) || estado === 401) return "La clave de API.Bible no es correcta.";
    if (estado === 404) return "Esta versión no tiene ese capítulo.";
    return "API.Bible no ha contestado bien. Prueba dentro de un rato.";
  }
  async function pedir(ruta, laClave = clave()) {
    let resp;
    const corte = new AbortController();
    const reloj = setTimeout(() => corte.abort(), ESPERA);
    try {
      resp = await fetch(SERVIDOR + ruta, { headers: { "api-key": laClave }, signal: corte.signal });
      const cuerpo = await resp.json().catch(() => null);
      if (resp.ok && cuerpo?.data) return cuerpo;
      throw new ErrorApi(explicar(resp.status, String(cuerpo?.message || "")));
    } catch (err) {
      if (err instanceof ErrorApi) throw err;
      throw new ErrorApi(navigator.onLine === false ? "No hay internet." : "No se ha podido conectar con API.Bible.");
    } finally { clearTimeout(reloj); }
  }

  // Los avisos de derechos pueden traer HTML: solo queremos el texto
  const soloTexto = (html) => new DOMParser().parseFromString(String(html || ""), "text/html")
    .body.textContent.replace(/\s+/g, " ").trim();

  // Comprueba la clave y apunta las Biblias que se pueden leer con ella
  async function guardarClave(nueva) {
    nueva = nueva.trim();
    const { data } = await pedir("/bibles?language=spa&include-full-details=true", nueva);
    const candidatas = data.map((b) => {
      const c = CONOCIDAS[b.id] || (esRV1960(b) && { id: "api-rv1960", nombre: "Reina-Valera 1960", abrev: "RVR1960" });
      return c && { ...c, api: b.id, derechos: soloTexto(b.copyright) };
    }).filter(Boolean);
    // Estar en la lista no garantiza el permiso: se prueba pidiendo sus libros
    const pruebas = await Promise.all(candidatas.map((v) =>
      pedir(`/bibles/${v.api}/books`, nueva).then(() => v, (err) => {
        if (/no tiene elegida/.test(err.message)) return null;
        throw err;
      })));
    const biblias = pruebas.filter(Boolean);
    if (clave() && clave() !== nueva) await olvidar();
    escribirLocal("claveApi", nueva);
    escribirLocal("enLinea", biblias);
    return biblias;
  }

  async function olvidar() {
    for (const k of ["claveApi", "enLinea", "fumsPendientes"]) localStorage.removeItem("biblia." + k);
    for (const id of Object.keys(abiertas)) delete abiertas[id];
    try { await operar("readwrite", (s) => s.clear()); } catch {}
  }

  // ---------- Del formato de API.Bible a nuestra lista de versículos ----------
  // Títulos y referencias que no son texto bíblico. El título de los salmos
  // ("d": "Salmo de David") sí lo es: va delante del versículo 1.
  const NO_ES_TEXTO = /^(m?t\d?|mte?\d?|m?s\d?|mr|r|sr|sp|sd\d?|qa|c[lpd]|i\w*|rem|toc\d?|h\d?)$/;
  function leerCapitulo(contenido) {
    const versos = [], juntos = {};
    let actual = 0, salmo = "";
    const sumar = (t) => {
      if (actual) versos[actual - 1] = (versos[actual - 1] || "") + t;
    };
    const recorrer = (nodos, enTituloDeSalmo) => {
      for (const n of nodos || []) {
        if (n.type === "text" || typeof n.text === "string") {
          if (enTituloDeSalmo && !actual) salmo += n.text; else sumar(n.text);
          continue;
        }
        const estilo = n.attrs?.style || "";
        if (n.name === "verse") {
          const m = /^(\d+)\D*(\d+)?/.exec(n.attrs?.number || "");
          if (!m) continue;
          const [desde, hasta] = [Number(m[1]), Number(m[2] || m[1])];
          sumar(" ");
          actual = desde;
          if (hasta > desde) juntos[desde] = hasta;
          while (versos.length < hasta) versos.push(null);
          continue;
        }
        if (n.name === "note" || n.name === "chapter" || (n.name !== "char" && NO_ES_TEXTO.test(estilo))) continue;
        const bloque = n.name === "para" || n.name === "row" || n.name === "cell" || n.name === "table";
        if (bloque) sumar(" ");
        recorrer(n.items, enTituloDeSalmo || estilo === "d");
      }
    };
    recorrer(contenido, false);
    const limpio = versos.map((t) => t?.replace(/\s+/g, " ").trim() || null);
    salmo = salmo.replace(/\s+/g, " ").trim();
    if (salmo && limpio[0]) limpio[0] = `${salmo}${/[.!?:]$/.test(salmo) ? "" : "."} ${limpio[0]}`;
    if (!limpio.some(Boolean)) throw new ErrorApi("API.Bible ha enviado este capítulo vacío.");
    return { versos: limpio, juntos };
  }

  // ---------- La versión que se está leyendo ----------
  // Tiene la misma forma que las demás, pero con los capítulos vacíos: se
  // van rellenando al abrirlos. `molde` es otra versión, para saber cuántos
  // capítulos tiene cada libro.
  const abiertas = {};
  const vacia = (molde) => molde.libros.map((caps) => caps.map(() => []));
  function version(id, molde) {
    const datos = lista().find((v) => v.id === id);
    if (!datos) return null;
    return abiertas[id] ||= { ...datos, enLinea: true, libros: vacia(molde), juntos: {}, derechosDe: {}, fums: {}, pedido: {} };
  }
  const caducado = (fecha, plazo) => !(Date.now() - fecha < plazo);
  const falta = (v, l, c) => !!v.enLinea && (!v.libros[l - 1][c - 1].length || caducado(v.pedido[`${l}.${c}`], RENOVAR));

  function quitarCapitulo(v, l, c) {
    v.libros[l - 1][c - 1] = [];
    for (const k of Object.keys(v.juntos)) if (k.startsWith(`${l}.${c}.`)) delete v.juntos[k];
  }
  function poner(v, l, c, cap) {
    quitarCapitulo(v, l, c);
    v.libros[l - 1][c - 1] = cap.versos;
    for (const [n, hasta] of Object.entries(cap.juntos)) v.juntos[`${l}.${c}.${n}`] = hasta;
    v.derechosDe[`${l}.${c}`] = cap.derechos;
    v.fums[`${l}.${c}`] = cap.fums;
    v.pedido[`${l}.${c}`] = cap.fecha;
  }

  // Deja el capítulo listo para leer: del dispositivo si está, o de internet
  const enCurso = {};
  function traer(v, l, c) {
    const k = llave(v.id, l, c);
    return enCurso[k] ||= traerUno(v, l, c, k).finally(() => { delete enCurso[k]; });
  }
  async function traerUno(v, l, c, k) {
    let cap = null;
    try { cap = await operar("readonly", (s) => s.get(k)); } catch {}
    if (cap && caducado(cap.fecha, CADUCA)) {
      cap = null;
      quitarCapitulo(v, l, c);
      try { await operar("readwrite", (s) => s.delete(k)); } catch {}
    }
    if (!cap || caducado(cap.fecha, RENOVAR)) {
      try {
        const { data, meta } = await pedir(`/bibles/${v.api}/chapters/${CODIGOS[l - 1]}.${c}` +
          "?content-type=json&include-notes=false&include-titles=true&include-chapter-numbers=false" +
          "&include-verse-numbers=true&include-verse-spans=false");
        cap = {
          ...leerCapitulo(data.content), derechos: soloTexto(data.copyright) || v.derechos,
          fums: meta?.fumsToken || "", fecha: Date.now(), l, c, version: v.id,
        };
      } catch (err) {
        if (!cap) throw err;    // si no, vale el guardado, que aún no ha caducado
      }
    }
    // Se quitó la clave mientras llegaba
    if (abiertas[v.id] !== v) throw new ErrorApi("Esta versión ya no está.");
    poner(v, l, c, cap);
    try {
      await operar("readwrite", (s) => s.put({ ...cap, uso: Date.now() }, k));
      await podar(v, k);
    } catch {}
  }

  // Que nunca queden 500 versículos seguidos de una versión: se quita el
  // capítulo que hace más que no se lee. Y fuera también lo caducado.
  async function podar(v, reciente) {
    const orden = [];
    v.libros.forEach((caps, i) => caps.forEach((_, j) => orden.push(llave(v.id, i + 1, j + 1))));
    const guardados = new Map((await operar("readonly", (s) => s.getAll()))
      .filter((x) => x.version === v.id).map((x) => [llave(x.version, x.l, x.c), x]));
    const quitar = async (k) => {
      const { l, c } = guardados.get(k);
      guardados.delete(k);
      quitarCapitulo(v, l, c);
      await operar("readwrite", (s) => s.delete(k));
    };
    for (const [k, x] of [...guardados]) if (caducado(x.fecha, CADUCA)) await quitar(k);
    for (;;) {
      let tramo = [], total = 0, pasado = null;
      for (const k of orden) {
        const x = guardados.get(k);
        if (!x) { tramo = []; total = 0; continue; }
        tramo.push(k);
        total += x.versos.length;
        if (total > MAX_SEGUIDOS) { pasado = tramo; break; }
      }
      if (!pasado) return;
      await quitar(pasado.filter((k) => k !== reciente)
        .sort((a, b) => guardados.get(a).uso - guardados.get(b).uso)[0]);
    }
  }

  // ---------- Contador de lecturas (FUMS) ----------
  // Es anónimo. Lo leído sin internet se apunta y se cuenta al volver.
  let contador = null;
  function contar(v, l, c) {
    const ficha = v.enLinea && v.fums[`${l}.${c}`];
    if (!ficha) return;
    escribirLocal("fumsPendientes", [...leerLocal("fumsPendientes", []), ficha].slice(-500));
    enviarCuenta();
  }
  function enviarCuenta() {
    if (navigator.onLine === false || !leerLocal("fumsPendientes", []).length) return;
    contador ||= new Promise((ok, mal) => {
      window.fumsData = window.fumsData || [];
      window.fums = window.fums || function () { window.fumsData.push(arguments); };
      const s = document.createElement("script");
      s.src = CONTADOR;
      s.onload = ok;
      s.onerror = () => { s.remove(); contador = null; mal(); };
      document.head.appendChild(s);
    });
    contador.then(() => {
      const fichas = leerLocal("fumsPendientes", []);
      if (!fichas.length) return;
      escribirLocal("fumsPendientes", []);
      window.fums("trackView", fichas);
    }).catch(() => {});
  }
  addEventListener("online", enviarCuenta);

  const derechos = (v, l, c) => v.derechosDe[`${l}.${c}`] || v.derechos || "";

  return { guardarClave, olvidar, clave, lista, es, version, falta, traer, contar, derechos };
})();
