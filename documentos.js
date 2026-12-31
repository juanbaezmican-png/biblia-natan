// =====================================================================
// documentos.js — Convertir un PDF en un libro que se lee bien con
// VoiceOver: párrafos enteros, títulos y páginas, en vez de renglones.
//
// Lo abre pdf.js (Mozilla, en lib/). Todo pasa en el propio dispositivo:
// los libros NO se suben a ningún sitio y quedan en IndexedDB.
//
// Un libro: { id, titulo, autor, paginas, rotulos, parrafos, indice }
//   parrafos: [{ t: texto, p: página donde empieza, h: 1 si es un título,
//                n: 1 si es una nota al pie, v: 1 si la página no trae texto }]
//   indice:   [{ t: título, nivel, i: número de párrafo }]
// Su ficha (lo que cambia): { id, titulo, autor, paginas, i: por dónde va,
//   leido, anadido, quitado, marcas: { i: { color, nota, notaFecha,
//   marcador, fecha, t: cómo empieza el párrafo } } }
// =====================================================================

const Documentos = (() => {
  // ---------- IndexedDB ----------
  function abrirBD() {
    return new Promise((ok, mal) => {
      const pet = indexedDB.open("biblia-documentos", 1);
      pet.onupgradeneeded = () => {
        pet.result.createObjectStore("libros", { keyPath: "id" });
        pet.result.createObjectStore("fichas", { keyPath: "id" });
      };
      pet.onsuccess = () => ok(pet.result);
      pet.onerror = () => mal(pet.error);
    });
  }
  async function operar(almacenes, modo, fn) {
    const bd = await abrirBD();
    try {
      return await new Promise((ok, mal) => {
        const tx = bd.transaction(almacenes, modo);
        const pet = fn((n) => tx.objectStore(n));
        tx.oncomplete = () => ok(pet?.result);
        tx.onerror = tx.onabort = () => mal(tx.error);
      });
    } finally { bd.close(); }
  }
  const fichas = async () => (await operar(["fichas"], "readonly", (s) => s("fichas").getAll())).filter((f) => !f.quitado);
  const leer = (id) => operar(["libros"], "readonly", (s) => s("libros").get(id));
  const guardarFicha = (f) => operar(["fichas"], "readwrite", (s) => s("fichas").put(f));
  // Las marcas se conservan: si se vuelve a añadir el mismo PDF, reaparecen
  const quitar = (f) => operar(["libros", "fichas"], "readwrite", (s) => {
    s("libros").delete(f.id);
    if (Object.keys(f.marcas).length) s("fichas").put({ ...f, quitado: true });
    else s("fichas").delete(f.id);
  });

  // ---------- Limpiar ----------
  const limpiar = (t) => t
    .replace(/[\uFB00-\uFB06]/g, (x) => x.normalize("NFKC"))   // "ﬁ" -> "fi"
    .replace(/[\u00AD\u200B-\u200D\uFEFF\u0000-\u0008]/g, "")
    .replace(/(\s*[.·…_]){4,}\s*/g, ", ")                       // puntos del índice: "Prólogo ........ 7"
    .replace(/\s+/g, " ").trim();
  const llano = (t) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const TITULO = /^(cap[ií]tulo|parte|secci[oó]n|lecci[oó]n|ap[eé]ndice|introducci[oó]n|pr[oó]logo|prefacio|conclusi[oó]n|ep[ií]logo|bibliograf[ií]a|[ií]ndice)(\s|$|[.:])/i;
  const acabada = (t) => /[.!?…:;»”"')\]]$/.test(t);

  // ---------- Una página: de trozos sueltos a renglones ----------
  function renglones(items, vista, Util) {
    const res = [];
    let r = null;
    for (const it of items) {
      if (typeof it.str !== "string") continue;
      const m = Util.transform(vista.transform, it.transform);
      const alto = Math.hypot(m[2], m[3]) || it.height || 1;
      if (Math.abs(m[1]) > Math.abs(m[0]) * 0.2) continue;       // texto girado: marcas de agua, márgenes
      const [x, y] = [m[4], m[5]];
      if (!it.str.trim()) { if (r && it.str) r.t += " "; continue; }
      // Una llamada de nota va algo más alta; una letra capital, mucho más grande
      const [chica, grande] = r ? [Math.min(alto, r.alto), Math.max(alto, r.alto)] : [0, 0];
      const mismo = r && Math.abs(y - r.y) < (grande > chica * 2 ? chica : grande) * 0.5 && x > r.fin - r.alto;
      if (mismo) {
        if (x - r.fin > alto * 0.2 && !/\s$/.test(r.t)) r.t += " ";
        r.t += it.str;
        r.fin = x + it.width;
        if (it.str.trim().length > r.peso) { r.peso = it.str.trim().length; r.alto = alto; r.y = y; }
      } else {
        r = { t: it.str, x, y, fin: x + it.width, alto, peso: it.str.trim().length };
        res.push(r);
      }
    }
    for (const x of res) x.t = limpiar(x.t);
    return res.filter((x) => x.t);
  }

  // ---------- Cabeceras, pies y números de página ----------
  // Lo que se repite arriba o abajo de las páginas cortaría la lectura
  function quitarRepetidos(paginas, cuerpo) {
    const numero = /^[-–—\s]*(p[aá]g(ina|\.)?\s*)?(\d{1,4}|[ivxlc]{1,7})(\s*(de|\/)\s*\d+)?[-–—\s]*$/i;
    const cuenta = new Map();
    const bordes = paginas.map(({ lineas, alto }) => lineas.filter((l) => l.y < alto * 0.12 || l.y > alto * 0.88));
    // Con los números cambiados por "#", salvo en "Capítulo 1", "Capítulo 2"…
    const clave = (l) => (TITULO.test(l.t) || l.alto > cuerpo * 1.15 ? l.t : l.t.replace(/^\d+\s|\s\d+$/g, "#")).toLowerCase();
    for (const b of bordes) for (const k of new Set(b.map(clave))) cuenta.set(k, (cuenta.get(k) || 0) + 1);
    paginas.forEach((p, n) => {
      const fuera = new Set(bordes[n].filter((l) => numero.test(l.t) || cuenta.get(clave(l)) >= 3));
      p.lineas = p.lineas.filter((l) => !fuera.has(l));
    });
  }

  const mediana = (l) => l.sort((a, b) => a - b)[Math.floor(l.length / 2)];

  // ---------- De renglones a párrafos ----------
  function juntar(antes, sigue) {
    // "pala-" + "bra" -> "palabra"
    if (/\p{L}-$/u.test(antes) && /^\p{Ll}/u.test(sigue)) return antes.slice(0, -1) + sigue;
    return `${antes} ${sigue}`;
  }
  function parrafosDe(lineas, pagina, cuerpo) {
    if (!lineas.length) return [];
    const normales = lineas.filter((l) => Math.abs(l.alto - cuerpo) < cuerpo * 0.12);
    const base = normales.length ? normales : lineas;
    const izq = mediana(base.map((l) => l.x));
    const der = Math.max(...base.map((l) => l.fin));
    const saltos = base.slice(1).map((l, i) => l.y - base[i].y).filter((d) => d > 0 && d < cuerpo * 3);
    const interlinea = saltos.length ? mediana(saltos) : cuerpo * 1.3;
    const res = [];
    let antes = null, capital = "";
    for (const l of lineas) {
      // Letra capital: la "E" grande de "En el principio"
      if (l.alto > cuerpo * 1.6 && /^[¿¡«“]?\p{Lu}$/u.test(l.t)) { capital += l.t; continue; }
      const texto = capital + l.t;
      const distinto = antes && Math.abs(l.alto - antes.alto) > cuerpo * 0.12;
      const salto = antes ? l.y - antes.y : 0;
      const nuevo = !antes || distinto || capital ||
        salto > Math.max(interlinea, l.alto * 1.1) * 1.35 ||
        (salto > 0 && l.x > antes.x + l.alto * 0.7 && l.x < antes.x + l.alto * 6 && l.x > izq + l.alto * 0.5) ||
        (acabada(antes.t) && antes.fin < der - (der - izq) * 0.12) ||
        (TITULO.test(texto) && texto.length < 60 && !/[,;]$/.test(antes.t) && acabada(antes.t));
      if (nuevo) {
        const h = (l.alto > cuerpo * 1.15 && l.alto) || (TITULO.test(texto) && texto.length < 80 && !/[.,;]$/.test(texto)) ? 1 : 0;
        // Nota al pie: letra pequeña, con su número, y sin más texto normal debajo
        const pie = !h && l.alto < cuerpo * 0.9 && (res[res.length - 1]?.n || /^[\d*†‡([]/.test(texto)) &&
          normales.length > 0 && !normales.some((x) => x.y > l.y);
        res.push({ t: texto, p: pagina, h, n: pie ? 1 : 0 });
      } else {
        const u = res[res.length - 1];
        u.t = juntar(u.t, texto);
      }
      capital = "";
      antes = l;
    }
    for (const x of res) if (x.h && (x.t.length > 160 || !/\p{L}/u.test(x.t))) x.h = 0;
    return res;
  }

  // Un párrafo que sigue en la página siguiente se deja entero, aunque
  // haya notas al pie en medio
  function unirPaginas(todas) {
    const res = [];
    for (const lista of todas) {
      const primero = lista[0];
      const abierto = res.findLast((x) => !x.n);
      const cerca = abierto && primero && primero.p - abierto.p <= 2;
      if (cerca && !abierto.h && !primero.h && !primero.n && !abierto.v && !acabada(abierto.t.replace(/\d+$/, "")) &&
          (/^\p{Ll}/u.test(primero.t) || /[\p{L}\d,-]$/u.test(abierto.t) && !/^[•\-–—]/.test(primero.t))) {
        abierto.t = juntar(abierto.t, primero.t);
        res.push(...lista.slice(1));
      } else res.push(...lista);
    }
    return res;
  }

  // ---------- Índice ----------
  async function leerIndice(pdf, parrafos) {
    const res = [];
    const primeroDe = (pag) => { const i = parrafos.findIndex((x) => x.p >= pag); return i < 0 ? parrafos.length - 1 : i; };
    const recorrer = async (nodos, nivel) => {
      for (const n of nodos || []) {
        try {
          const dest = typeof n.dest === "string" ? await pdf.getDestination(n.dest) : n.dest;
          const t = limpiar(n.title || "");
          if (dest && t) {
            const pag = (typeof dest[0] === "number" ? dest[0] : await pdf.getPageIndex(dest[0])) + 1;
            let i = primeroDe(pag);
            const buscado = llano(t);
            for (let j = i; j < parrafos.length && parrafos[j].p === pag; j++) {
              const texto = llano(parrafos[j].t);
              if (texto && (texto.startsWith(buscado) || (parrafos[j].h && buscado.includes(texto)))) {
                i = j;
                if (parrafos[j].t.length < 160) parrafos[j].h = 1;
                break;
              }
            }
            res.push({ t, nivel, i });
          }
        } catch {}
        await recorrer(n.items, nivel + 1);
      }
    };
    await recorrer(await pdf.getOutline().catch(() => null), 1);
    if (res.length) return res.sort((a, b) => a.i - b.i);
    // Si el PDF no lo trae, se hace con los títulos encontrados
    return parrafos.flatMap((x, i) => (x.h ? [{ t: x.t, nivel: 1, i }] : []));
  }

  // ---------- Añadir ----------
  let pdfjs = null;
  function cargarPdfjs() {
    pdfjs ||= import("./lib/pdf.js").then((m) => {
      m.GlobalWorkerOptions.workerSrc = new URL("lib/pdf.worker.js", document.baseURI).href;
      return m;
    });
    pdfjs.catch(() => { pdfjs = null; });
    return pdfjs;
  }

  class FaltaClave extends Error {}
  // `alProgresar(hechas, total)`. Lanza FaltaClave si pide contraseña.
  async function importar(archivo, { clave = "", alProgresar = () => {} } = {}) {
    const bytes = new Uint8Array(await archivo.arrayBuffer());
    // El mismo archivo tiene siempre el mismo nombre interno, en cualquier dispositivo
    const suma = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    const id = [...suma.slice(0, 12)].map((b) => b.toString(16).padStart(2, "0")).join("");
    const viejas = await operar(["fichas"], "readonly", (s) => s("fichas").get(id));
    if (viejas && !viejas.quitado) return { ficha: viejas, repetido: true };

    let m;
    try { m = await cargarPdfjs(); }
    catch { throw new Error("No se ha podido abrir el lector de PDF. Comprueba la conexión y prueba otra vez."); }
    const tarea = m.getDocument({ data: bytes, password: clave, isEvalSupported: false, disableFontFace: true, verbosity: 0 });
    let pdf;
    try { pdf = await tarea.promise; }
    catch (err) {
      if (err?.name === "PasswordException") throw new FaltaClave(clave ? "Esa contraseña no es correcta." : "Este PDF tiene contraseña.");
      throw new Error("Este archivo no es un PDF, o está dañado.");
    }
    try {
      const paginas = [];
      for (let n = 1; n <= pdf.numPages; n++) {
        const pag = await pdf.getPage(n);
        const vista = pag.getViewport({ scale: 1 });
        const { items } = await pag.getTextContent();
        paginas.push({ lineas: renglones(items, vista, m.Util), alto: vista.height });
        pag.cleanup();
        alProgresar(n, pdf.numPages);
      }
      const letras = paginas.reduce((s, p) => s + p.lineas.reduce((a, l) => a + l.t.length, 0), 0);
      if (letras < pdf.numPages * 15) {
        throw new Error("Este PDF son fotos de las páginas, sin texto que se pueda leer. Haría falta pasarlo antes por un programa de reconocimiento de texto (OCR).");
      }
      const muestra = paginas.flatMap((p) => p.lineas.map((l) => l.t)).join("").slice(0, 60000);
      const raros = muestra.replace(/[\p{L}\p{M}\p{N}\p{P}\p{S}\s]/gu, "").length + (muestra.match(/\uFFFD/g) || []).length;
      if (raros > muestra.length * 0.1) throw new Error("El texto de este PDF está codificado de forma que no se puede leer.");

      // El tamaño de letra normal es el que más se usa en el libro
      const tallas = new Map();
      for (const p of paginas) for (const l of p.lineas) {
        const k = Math.round(l.alto * 2) / 2;
        tallas.set(k, (tallas.get(k) || 0) + l.t.length);
      }
      const cuerpo = [...tallas].sort((a, b) => b[1] - a[1])[0][0];
      quitarRepetidos(paginas, cuerpo);
      const parrafos = unirPaginas(paginas.map((p, i) => {
        const lista = parrafosDe(p.lineas, i + 1, cuerpo);
        return lista.length ? lista : [{ t: "Esta página no tiene texto. Puede ser una imagen o estar en blanco.", p: i + 1, h: 0, n: 0, v: 1 }];
      }));
      const indice = await leerIndice(pdf, parrafos);
      const { info } = await pdf.getMetadata().catch(() => ({ info: {} }));
      const rotulos = await pdf.getPageLabels().catch(() => null);
      const deArchivo = archivo.name.replace(/\.pdf$/i, "").replace(/[_]+/g, " ").trim();
      // Muchos PDF traen de título "Microsoft Word - doc1.docx" y cosas así
      const suyo = limpiar(info?.Title || "");
      const titulo = suyo.length > 2 && !/^(microsoft|untitled|sin t[ií]tulo|documento?\s?\d*$)|\.(docx?|pdf|indd|qxd|rtf)$/i.test(suyo) ? suyo : deArchivo || "Libro sin título";
      const libro = {
        id, titulo, autor: limpiar(info?.Author || ""), paginas: pdf.numPages,
        rotulos: rotulos?.some((r, i) => r && r !== String(i + 1)) ? rotulos : null, parrafos, indice,
      };
      const ficha = {
        id, titulo: viejas?.titulo || titulo, autor: libro.autor, paginas: libro.paginas, anadido: Date.now(),
        i: viejas?.i || 0, leido: 0, marcas: recolocar(viejas?.marcas || {}, parrafos),
      };
      await operar(["libros", "fichas"], "readwrite", (s) => { s("libros").put(libro); s("fichas").put(ficha); });
      try { await navigator.storage?.persist?.(); } catch {}
      return { ficha, repetido: false };
    } finally { tarea.destroy(); }
  }

  // Si una versión futura de la app parte los párrafos de otra manera, cada
  // marca vuelve a su sitio por cómo empieza el texto
  const comienzo = (t) => t.slice(0, 60);
  function recolocar(marcas, parrafos) {
    const res = {};
    for (const [k, m] of Object.entries(marcas)) {
      let i = Number(k);
      if (m.t && comienzo(parrafos[i]?.t || "") !== m.t) {
        let mejor = -1;
        parrafos.forEach((x, j) => { if (comienzo(x.t) === m.t && (mejor < 0 || Math.abs(j - i) < Math.abs(mejor - i))) mejor = j; });
        if (mejor >= 0) i = mejor;
      }
      res[Math.min(i, parrafos.length - 1)] = m;
    }
    return res;
  }

  // ---------- Partes ----------
  // Se lee por capítulos. Si uno es muy largo, por sus apartados; y si no
  // los tiene (o el libro no trae índice), de diez en diez páginas.
  const PAGINAS_POR_PARTE = 10, MAXIMO = 30;
  function partes({ parrafos, indice }) {
    const res = [];
    const pag = (i) => parrafos[i].p;
    const trozos = (t, desde, hasta) => {
      while (desde < hasta) {
        let h = desde + 1;
        while (h < hasta && pag(h) < pag(desde) + PAGINAS_POR_PARTE) h++;
        res.push({ t, desde, hasta: h, trozo: true });
        desde = h;
      }
    };
    const dividir = (t, desde, hasta, nivel) => {
      if (t && pag(hasta - 1) - pag(desde) < MAXIMO) { res.push({ t, desde, hasta }); return; }
      const dentro = indice.filter((e) => e.nivel >= nivel && e.i >= desde && e.i < hasta);
      if (!dentro.length) { trozos(t, desde, hasta); return; }
      const este = Math.min(...dentro.map((e) => e.nivel));
      const cortes = [];
      for (const e of dentro.filter((x) => x.nivel === este)) {
        const u = cortes[cortes.length - 1];
        // Dos títulos en la misma página ("Capítulo 1" y "La fe") van juntos
        if (!u || pag(e.i) !== pag(u.i)) cortes.push(e);
      }
      if (cortes[0].i > desde) dividir(t || "Principio", desde, cortes[0].i, 99);
      cortes.forEach((c, k) => dividir(c.t, c.i, cortes[k + 1]?.i ?? hasta, este + 1));
    };
    dividir("", 0, parrafos.length, 1);
    return res;
  }

  return { importar, FaltaClave, fichas, leer, guardarFicha, quitar, partes, comienzo, llano };
})();
