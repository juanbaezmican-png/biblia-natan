// =====================================================================
// estudio.js — El diccionario bíblico y el comentario.
//
// Los textos están en datos/estudio/ (se hacen con
// herramientas/hacer_estudio.py, que explica cómo son los archivos).
//
// Cada párrafo es un solo elemento, sin enlaces en medio: así VoiceOver lo
// lee de un tirón. Las citas y los artículos relacionados van al final, en
// dos desplegables.
// =====================================================================
const Estudio = (() => {
  // Al cambiar los datos, subir este número aquí y en sw.js
  const CAJA_ESTUDIO = "biblia-estudio-1";
  const $ = (id) => document.getElementById(id);
  let h;                    // lo que presta app.js

  // ---------- Los archivos ----------
  const cargados = {};
  function traer(nombre) {
    cargados[nombre] ||= fetch(`datos/estudio/${nombre}.json`).then((r) => {
      if (!r.ok) throw new Error("No se pudo descargar");
      return r.json();
    }).catch((err) => { delete cargados[nombre]; throw err; });
    return cargados[nombre];
  }

  // Los guarda en el dispositivo para usarlos sin internet. Son unos 6 MB:
  // se hace aparte, sin que haya que esperar para leer la Biblia.
  async function guardar() {
    const indice = await traer("indice");
    const nombres = ["indice", ...new Set(indice.map((f) => f[1])), ...LIBROS.map((l) => "c" + l.num)];
    const caja = await caches.open(CAJA_ESTUDIO);
    const tiene = new Set((await caja.keys()).map((p) => p.url.split("/").pop()));
    const faltan = nombres.filter((n) => !tiene.has(n + ".json"));
    while (faltan.length) await caja.addAll(faltan.splice(0, 4).map((n) => `datos/estudio/${n}.json`));
  }

  // ---------- Citas y artículos relacionados ----------
  const orden = (r) => r.split("-")[0].split(".").reduce((n, x) => n * 1000 + +x, 0);

  function pintarCitas(caja, textos) {
    const citas = [...new Set(textos.join(" ").split(" ").filter(Boolean))].sort((a, b) => orden(a) - orden(b));
    pintarDesplegable(caja, "Citas bíblicas", citas.map((r) => {
      const [[l, c, v], hasta] = r.split("-").map((x) => x.split(".").map(Number));
      const fin = hasta ? ` a ${hasta[1] === c ? "" : hasta[1] + ":"}${hasta[2]}` : "";
      return `<li><button type="button" data-ir="${r}" aria-label="${h.esc(h.referenciaHablada(l, c, v) + fin)}">${h.esc(h.referencia(l, c, v) + fin)}</button></li>`;
    }));
  }

  async function pintarRelacionados(caja, rotulo, numeros) {
    const indice = numeros.length ? await traer("indice") : [];
    pintarDesplegable(caja, rotulo, [...new Set(numeros)].map((n) =>
      `<li><button type="button" data-articulo="${n}">${h.esc(nombreDe(indice[n]))}</button></li>`));
  }

  function pintarDesplegable(caja, rotulo, items) {
    caja.hidden = !items.length;
    caja.open = false;
    caja.querySelector("summary").textContent = `${rotulo}, ${items.length}`;
    caja.querySelector("ul").innerHTML = items.join("");
  }

  function alPulsarCita(vista, e) {
    const r = e.target.closest("[data-ir]")?.dataset.ir;
    if (!r) return;
    const [l, c, v] = r.split("-")[0].split(".").map(Number);
    h.irA(l, c, v, { vista, clave: r });
  }

  // El texto de lo que se ve, para copiarlo y compartirlo
  const textoDe = (caja) => [...caja.querySelectorAll("h3, h4, h5, p, li")]
    .filter((el) => !el.querySelector("p, li")).map((el) => el.textContent.trim()).join("\n\n");

  // ---------- El diccionario ----------
  const TIPOS = ["", "personaje", "definición breve"];
  const FUENTES = [
    "Aquifer Open Bible Dictionary, de Mission Mutual, adaptado de Tyndale Open Bible Dictionary",
    "Aquifer Open Study Notes, de Mission Mutual, adaptado de Tyndale Open Study Notes",
    "Biblica Bible Dictionary, de Biblica",
  ];
  const nombreDe = (f) => f[0] + (f[3] ? `, ${TIPOS[f[3]]}` : "");
  const POR_VEZ = 50;
  let titulos = null;       // los títulos sin tildes, para buscar
  let encontrados = [], visibles = 0, palabra = "";
  let abierta = null, anteriores = [];

  async function cargarIndice() {
    const indice = await traer("indice");
    titulos ||= indice.map((f) => ` ${h.quitarTildes(f[0].replace(/\(.*?\)/g, "")).trim().replace(/\s+/g, " ")} `);
    return indice;
  }

  // Cuántas letras cambian entre dos palabras, hasta `tope`
  function distancia(a, b, tope) {
    if (Math.abs(a.length - b.length) > tope) return tope + 1;
    let fila = [...Array(b.length + 1).keys()];
    for (let i = 1; i <= a.length; i++) {
      const nueva = [i];
      for (let j = 1; j <= b.length; j++) {
        nueva[j] = Math.min(fila[j] + 1, nueva[j - 1] + 1, fila[j - 1] + (a[i - 1] !== b[j - 1]));
      }
      fila = nueva;
    }
    return fila[b.length];
  }

  function buscarTitulos(q) {
    const puntos = (w) => titulos.flatMap((t, i) => {
      const p = t === ` ${w} ` ? 0 : t.startsWith(` ${w} `) ? 1 : t.startsWith(` ${w}`) ? 2 : t.includes(` ${w}`) ? 3 : 9;
      return p < 9 ? [[i, p]] : [];
    });
    let res = puntos(q);
    // "profetas" también encuentra "Profeta"
    if (!res.length && /s$/.test(q)) res = puntos(q.replace(/e?s$/, ""));
    let parecidos = false;
    if (!res.length && q.length > 3) {
      // Los nombres se escriben de varias maneras: Absalón, Absalóm
      const tope = q.length > 6 ? 2 : 1;
      parecidos = true;
      res = titulos.flatMap((t, i) => {
        const d = Math.min(...t.trim().split(" ").map((w) => distancia(q, w, tope)));
        return d <= tope ? [[i, d]] : [];
      });
    }
    return { parecidos, lista: res.sort((a, b) => a[1] - b[1] || a[0] - b[0]).map(([n]) => ({ n })) };
  }

  async function buscar() {
    const escrito = $("campo-bib").value.trim();
    const q = h.quitarTildes(escrito).trim().replace(/\s+/g, " ");
    if (!q) { h.avisar("Escribe lo que quieres buscar"); $("campo-bib").focus(); return; }
    try { await cargarIndice(); } catch { sinCargar("el diccionario"); return; }
    palabra = q;
    anteriores = [];
    const { parecidos, lista } = buscarTitulos(q);
    if (lista.length === 1 && !parecidos) { pintarLista([], ""); abrir(lista[0].n); return; }
    pintarLista(lista, !lista.length ? `No hay ningún artículo que se llame "${escrito}".`
      : parecidos ? `No hay "${escrito}". ${h.plural(lista.length, "Un título parecido", "títulos parecidos")}.`
        : `${h.plural(lista.length, "Un artículo", "artículos")}.`);
    $("bib-dentro").hidden = q.length < 3;
    $("bib-resumen").focus();
  }

  // Busca en el texto de todos los artículos
  async function buscarDentro() {
    const q = palabra;
    const tarda = setTimeout(() => h.avisar("Buscando"), 700);
    try {
      const indice = await cargarIndice();
      const nombres = [...new Set(indice.map((f) => f[1]))];
      const archivos = Object.fromEntries(await Promise.all(nombres.map(async (n) => [n, await traer(n)])));
      if (q !== palabra) return;
      const patron = new RegExp(`(^|[^a-z0-9])${q.split(" ").join("[^a-z0-9]+")}`, "g");
      const lista = [];
      indice.forEach((f, n) => {
        const texto = archivos[f[1]][f[2]][0].replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
        const veces = [...sinTildes(texto).matchAll(patron)];
        if (!veces.length) return;
        const i = Math.max(0, texto.lastIndexOf(" ", Math.max(0, veces[0].index - 40)));
        lista.push({ n, veces: veces.length, extracto: `…${texto.slice(i, i + 130).trim()}…` });
      });
      lista.sort((a, b) => b.veces - a.veces || a.n - b.n);
      pintarLista(lista, lista.length ? `${h.plural(lista.length, "Un artículo lo menciona", "artículos lo mencionan")}. Primero, los que más.` : "Ningún artículo lo menciona.");
      $("bib-dentro").hidden = true;
      $("bib-resumen").focus();
    } catch { sinCargar("el diccionario"); }
    finally { clearTimeout(tarda); }
  }
  // Letra a letra, para que cada una siga en su sitio
  const SIN = {};
  const sinTildes = (t) => t.toLowerCase().replace(/[^\x00-\x7f]/g, (c) => SIN[c] ??= c.normalize("NFD")[0]);

  function pintarLista(lista, resumen) {
    encontrados = lista;
    visibles = 0;
    $("bib-entrada").hidden = true;
    $("bib-dentro").hidden = true;
    $("bib-resumen").textContent = resumen;
    $("bib-resultados").innerHTML = "";
    masResultados();
  }

  async function masResultados() {
    const indice = await traer("indice");
    const nuevos = encontrados.slice(visibles, visibles + POR_VEZ);
    $("bib-resultados").insertAdjacentHTML("beforeend", nuevos.map(({ n, extracto }) => {
      const f = indice[n];
      const detalle = extracto || f[4];
      return `<li><button type="button" data-articulo="${n}"><span class="ref">${h.esc(nombreDe(f))}</span>${
        detalle ? ` <span class="extracto">${h.esc(detalle)}</span>` : ""}</button></li>`;
    }).join(""));
    const primero = visibles;
    visibles += nuevos.length;
    $("bib-mas").hidden = visibles >= encontrados.length;
    if (primero) $("bib-resultados").children[primero].firstElementChild.focus();
  }

  // Abre un artículo. Con `recordar`, se podrá volver al que estaba abierto.
  async function abrir(n, { recordar = false } = {}) {
    let ficha, articulo;
    try {
      ficha = (await cargarIndice())[n];
      articulo = (await traer(ficha[1]))[ficha[2]];
      await pintarRelacionados($("bib-ver"), "Ver también", articulo[2]);
    } catch { sinCargar("el artículo"); return; }
    if (recordar && abierta) anteriores.push(abierta);
    abierta = { n, nombre: ficha[0] };
    $("bib-titulo").textContent = nombreDe(ficha);
    $("bib-cuerpo").innerHTML = articulo[0];
    pintarCitas($("bib-citas"), [articulo[1]]);
    $("bib-fuente").textContent = `Fuente: ${FUENTES[ficha[3]]}.`;
    const ultimo = anteriores[anteriores.length - 1];
    $("bib-volver").hidden = !ultimo && !encontrados.length;
    $("bib-volver").textContent = ultimo ? `Volver a ${ultimo.nombre}` : "Volver a los resultados";
    $("bib-entrada").hidden = false;
    $("bib-titulo").focus();   // antes de esconder la lista, donde estaba el foco
    $("bib-lista").hidden = true;
    $("bib-titulo").scrollIntoView();
  }

  function volverEnDiccionario() {
    const ultimo = anteriores.pop();
    if (ultimo?.comentario) { abierta = null; h.mostrarVista("comentario", false); enfocar($("titulo-comentario")); cerrarArticulo(); return; }
    if (ultimo) { abrir(ultimo.n); return; }
    cerrarArticulo($("bib-resultados").querySelector(`[data-articulo="${abierta?.n}"]`) || $("bib-resumen"));
  }
  function cerrarArticulo(foco) {
    abierta = null;
    $("bib-lista").hidden = false;
    foco?.focus();
    $("bib-entrada").hidden = true;
  }

  // ---------- El comentario ----------
  let com = null;           // { libro, capitulo, versiculo } o { libro, intro: true }
  const num = (c, v) => c * 1000 + v;

  function rotulo([desde, hasta, tipo], capitulo) {
    const [c1, v1, c2, v2] = [Math.floor(desde / 1000), desde % 1000, Math.floor(hasta / 1000), hasta % 1000];
    const texto = c1 !== c2 ? `Del ${c1}:${v1} al ${c2}:${v2}`
      : c1 !== capitulo ? `Capítulo ${c1}, versículos ${v1} a ${v2}`
        : v1 === v2 ? `Versículo ${v1}` : `Versículos ${v1} a ${v2}`;
    return texto + (tipo ? "" : ", resumen");
  }

  function notasDe({ notas }, { capitulo, versiculo }) {
    if (versiculo) {
      const v = num(capitulo, versiculo);
      // Primero lo que habla solo de este versículo; al final, lo general
      return notas.filter((n) => n[0] <= v && v <= n[1]).sort((a, b) => (a[1] - a[0]) - (b[1] - b[0]) || b[2] - a[2]);
    }
    const delCapitulo = notas.filter((n) => n[0] < num(capitulo + 1, 0) && n[1] > num(capitulo, 0));
    // Lo que abarca muchos capítulos sale solo en el primero, salvo que en
    // este no haya otro resumen
    const corta = (n) => Math.floor(n[0] / 1000) === capitulo || Math.floor(n[1] / 1000) - Math.floor(n[0] / 1000) < 3;
    const hayResumen = delCapitulo.some((n) => !n[2] && corta(n));
    return delCapitulo.filter((n) => corta(n) || (!n[2] && !hayResumen));
  }

  async function comentar(donde, { enfocarlo = true } = {}) {
    let datos, notas;
    try {
      datos = await traer("c" + donde.libro);
      notas = donde.intro ? [] : notasDe(datos, donde);
      await pintarRelacionados($("com-palabras"), "Palabras explicadas", notas.flatMap((n) => n[5]));
    } catch { sinCargar("el comentario"); return; }
    com = donde;
    const { libro, capitulo, versiculo, intro } = donde;
    const lugar = intro ? h.nombreLibro(libro) : h.referencia(libro, capitulo, versiculo);
    const hablado = intro ? h.habladoLibro(libro) : h.referenciaHablada(libro, capitulo, versiculo);
    $("titulo-comentario").textContent = intro ? `Introducción a ${lugar}` : `Comentario de ${lugar}`;
    $("titulo-comentario").setAttribute("aria-label", intro ? `Introducción a ${hablado}` : `Comentario de ${hablado}`);
    $("com-volver").textContent = `Volver a ${intro ? h.referencia(libro, com.capitulo) : lugar}`;
    $("com-volver").setAttribute("aria-label", `Volver a ${intro ? h.referenciaHablada(libro, com.capitulo) : hablado}`);
    $("com-capitulo").hidden = !versiculo && !intro;
    $("com-intro").hidden = !!intro;
    $("com-intro").textContent = `Introducción a ${h.nombreLibro(libro)}`;
    $("com-intro").setAttribute("aria-label", `Introducción a ${h.habladoLibro(libro)}`);
    $("com-cuerpo").innerHTML = intro ? datos.intro[0]
      : notas.map((n) => `<h3>${rotulo(n, capitulo)}</h3>${n[3]}`).join("") || "<p>No hay comentario de este versículo.</p>";
    pintarCitas($("com-citas"), intro ? [datos.intro[1]] : notas.map((n) => n[4]));
    const tipos = new Set(intro ? [1] : notas.map((n) => n[2]));
    $("com-fuente").textContent = (!intro && !datos.notas.some((n) => n[2])
      ? "De este libro solo hay, de momento, comentario por secciones. " : "") +
      `Fuente: ${[tipos.has(0) && "Biblica Study Notes, de Biblica", tipos.has(1) && FUENTES[1]].filter(Boolean).join("; y ")}.`;
    $("com-pasar").hidden = !!(versiculo || intro);
    for (const [id, paso] of [["com-anterior", -1], ["com-siguiente", 1]]) {
      const d = h.capituloVecino(paso, { libro, capitulo });
      $(id).disabled = !d;
      $(id).innerHTML = `<span class="pequeno">${paso < 0 ? "Anterior" : "Siguiente"}</span>${d ? `<span>${h.esc(h.referencia(d.libro, d.capitulo))}</span>` : ""}`;
      if (d) $(id).setAttribute("aria-label", `Comentario ${paso < 0 ? "anterior" : "siguiente"}, ${h.referenciaHablada(d.libro, d.capitulo)}`);
    }
    if (h.vistaActual() !== "comentario") h.mostrarVista("comentario", false);
    if (enfocarlo) enfocar($("titulo-comentario"));
  }
  const enfocar = (el) => { el.focus(); window.scrollTo(0, 0); };
  const sinCargar = (que) => h.avisar(`No se ha podido cargar ${que}. Comprueba la conexión.`);

  function iniciar(herramientas) {
    h = herramientas;
    $("form-bib").addEventListener("submit", (e) => { e.preventDefault(); buscar(); });
    $("bib-dentro").addEventListener("click", buscarDentro);
    $("bib-mas").addEventListener("click", masResultados);
    $("bib-resultados").addEventListener("click", (e) => {
      const n = e.target.closest("[data-articulo]")?.dataset.articulo;
      if (n) { anteriores = []; abrir(+n); }
    });
    $("bib-ver").addEventListener("click", (e) => {
      const n = e.target.closest("[data-articulo]")?.dataset.articulo;
      if (n) abrir(+n, { recordar: true });
    });
    $("bib-citas").addEventListener("click", (e) => alPulsarCita("biblico", e));
    $("bib-volver").addEventListener("click", volverEnDiccionario);
    $("bib-otra").addEventListener("click", () => { $("campo-bib").value = ""; cerrarArticulo($("campo-bib")); pintarLista([], ""); });
    const articulo = () => `${$("bib-titulo").textContent}\n\n${textoDe($("bib-cuerpo"))}\n\n${$("bib-fuente").textContent}`;
    $("bib-copiar").addEventListener("click", () => h.copiar(articulo()));
    $("bib-compartir").addEventListener("click", () => h.compartir(articulo()));
    $("btn-ir-strong").addEventListener("click", () => h.mostrarVista("diccionario"));
    $("btn-ir-biblico").addEventListener("click", () => h.mostrarVista("biblico"));

    $("btn-comentario").addEventListener("click", () => comentar({ ...h.pos() }));
    $("com-volver").addEventListener("click", () => h.irA(com.libro, com.capitulo, com.versiculo));
    $("com-capitulo").addEventListener("click", () => comentar({ libro: com.libro, capitulo: com.capitulo }));
    $("com-intro").addEventListener("click", () => comentar({ libro: com.libro, capitulo: com.capitulo, intro: true }));
    $("com-anterior").addEventListener("click", () => comentar(h.capituloVecino(-1, com)));
    $("com-siguiente").addEventListener("click", () => comentar(h.capituloVecino(1, com)));
    $("com-citas").addEventListener("click", (e) => alPulsarCita("comentario", e));
    $("com-palabras").addEventListener("click", async (e) => {
      const n = e.target.closest("[data-articulo]")?.dataset.articulo;
      if (!n) return;
      anteriores = [{ comentario: true, nombre: $("titulo-comentario").textContent }];
      abierta = null;
      h.mostrarVista("biblico", false);
      await abrir(+n);
    });
    const comentario = () => `${$("titulo-comentario").textContent}\n\n${textoDe($("com-cuerpo"))}\n\n${$("com-fuente").textContent}`;
    $("com-copiar").addEventListener("click", () => h.copiar(comentario()));
    $("com-compartir").addEventListener("click", () => h.compartir(comentario()));
  }

  // Al recargar la página con el comentario abierto, el del capítulo actual
  function alMostrar(cual) {
    if (cual === "comentario" && !com) comentar({ ...h.pos() }, { enfocarlo: false });
    if (cual === "biblico") cargarIndice().catch(() => sinCargar("el diccionario"));
  }

  return { iniciar, alMostrar, comentar, guardar };
})();
