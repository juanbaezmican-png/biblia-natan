// =====================================================================
// libreria.js — La pestaña Libros: la estantería y la lectura de los PDF
// que documentos.js ha convertido en texto.
//
// Los párrafos se tocan y se seleccionan igual que los versículos de Leer,
// y sus opciones salen también al final, dentro de la página.
// app.js le pasa sus herramientas (avisar, copiar, los colores…).
// =====================================================================

const Libreria = (() => {
  let H = null;                // las herramientas de app.js
  const $ = (id) => document.getElementById(id);

  let libro = null, ficha = null, partes = [], parte = 0;
  let seleccion = new Set();   // números de párrafo
  let abiertos = null;         // los párrafos cuyas opciones están abiertas
  let visible = false;

  const marca = (i) => ficha.marcas[i];
  const vacia = (m) => !m.color && !m.nota && !m.marcador;
  const rotulo = (pag) => libro.rotulos?.[pag - 1] || String(pag);
  const plural = (n, uno, varios) => (n === 1 ? uno : `${n} ${varios}`);

  // ---------- Guardar ----------
  let espera = null;
  function guardarPronto() {
    clearTimeout(espera);
    espera = setTimeout(guardarYa, 300);
  }
  function guardarYa() {
    clearTimeout(espera);
    if (!espera || !ficha) return;
    espera = null;
    Documentos.guardarFicha(ficha).catch(() => H.avisar("No se ha podido guardar. Puede que no quede espacio en el dispositivo."));
  }
  addEventListener("pagehide", guardarYa);
  document.addEventListener("visibilitychange", () => { if (document.hidden) guardarYa(); });

  function cambiarMarca(i, cambios) {
    const m = { color: "", nota: "", marcador: false, ...marca(i), ...cambios, fecha: Date.now(), t: Documentos.comienzo(libro.parrafos[i].t) };
    if ("nota" in cambios) m.notaFecha = m.nota ? Date.now() : 0;
    if (vacia(m)) delete ficha.marcas[i]; else ficha.marcas[i] = m;
    guardarPronto();
    repintar(i);
  }

  // ---------- La estantería ----------
  async function pintarEstante() {
    let lista = [];
    try { lista = await Documentos.fichas(); }
    catch { $("lib-estado").textContent = "Este navegador no deja guardar libros."; }
    lista.sort((a, b) => (b.leido || b.anadido) - (a.leido || a.anadido));
    $("lib-resumen").textContent = lista.length
      ? `${H.mayus(plural(lista.length, "un libro", "libros"))}. El último que leíste, primero.`
      : "Todavía no has añadido ningún libro.";
    $("lib-lista").innerHTML = lista.map((f) => {
      const n = Object.keys(f.marcas).length;
      const detalle = [f.autor, f.leido ? `Vas por la página ${f.pagina || 1} de ${f.paginas}` : `${plural(f.paginas, "una página", "páginas")}, sin empezar`,
        n ? plural(n, "una marca", "marcas") : ""].filter(Boolean).join(". ");
      return `<li><button type="button" data-libro="${H.esc(f.id)}"><span class="ref">${H.esc(f.titulo)}</span>
        <span class="detalle">${H.esc(detalle)}.</span></button></li>`;
    }).join("");
  }

  // ---------- Añadir ----------
  let pendiente = null;        // el archivo que espera contraseña
  async function anadir(archivo, clave = "") {
    const estado = $("lib-estado");
    const decir = (t) => { estado.textContent = t; };
    decir(`Abriendo ${archivo.name}…`);
    $("lib-anadir").disabled = true;
    let dicho = 0;
    try {
      const { ficha: f, repetido } = await Documentos.importar(archivo, {
        clave,
        // De cuarto en cuarto, para que VoiceOver no hable sin parar
        alProgresar(n, total) {
          const cuarto = Math.floor((n / total) * 4);
          if (total > 40 && cuarto > dicho && cuarto < 4) { dicho = cuarto; decir(`Preparando el libro: ${["", "un cuarto", "la mitad", "tres cuartos"][cuarto]}.`); }
        },
      });
      cerrarClave();
      await pintarEstante();
      decir(repetido ? `${f.titulo} ya estaba en tus libros.` : `${f.titulo}, añadido. ${H.mayus(plural(f.paginas, "una página", "páginas"))}.`);
      $("lib-lista").querySelector(`[data-libro="${f.id}"]`)?.focus();
    } catch (err) {
      if (err instanceof Documentos.FaltaClave) {
        pendiente = archivo;
        decir(`${err.message} Escríbela y pulsa Abrir.`);
        $("lib-form-clave").hidden = false;
        $("lib-clave").value = "";
        $("lib-clave").focus();
      } else {
        cerrarClave();
        decir(err?.name === "QuotaExceededError" ? "No queda espacio en el dispositivo para este libro." : `No se ha añadido. ${err.message}`);
        $("lib-anadir").disabled = false;
        $("lib-anadir").focus();
      }
    } finally { $("lib-anadir").disabled = false; }
  }
  function cerrarClave() { pendiente = null; $("lib-form-clave").hidden = true; $("lib-clave").value = ""; }

  // ---------- Abrir un libro ----------
  async function abrir(id) {
    const [datos, todas] = await Promise.all([Documentos.leer(id), Documentos.fichas()]);
    const f = todas.find((x) => x.id === id);
    if (!datos || !f) { H.avisar("No se ha podido abrir este libro"); return; }
    libro = datos; ficha = f;
    partes = Documentos.partes(libro);
    seleccion = new Set(); abiertos = null;
    $("lib-estante").hidden = true;
    $("lib-libro").hidden = false;
    $("lib-titulo").textContent = ficha.titulo;
    $("lib-buscar").value = "";
    $("lib-resultados").innerHTML = $("lib-resumen-buscar").textContent = "";
    $("lib-ver").value = "todo";
    abrirPanel(null);
    pintarIndice();
    const empezado = ficha.leido > 0;
    irA(empezado ? ficha.i : 0, { alTitulo: !empezado });
    if (empezado) H.avisar(`Sigues en la página ${rotulo(libro.parrafos[ficha.i].p)}`);
  }

  async function cerrar() {
    const id = ficha.id;
    guardarYa();
    libro = ficha = null;
    seleccion = new Set(); abiertos = null;
    $("lib-parrafos").innerHTML = "";
    actualizarBarra();
    $("lib-libro").hidden = true;
    $("lib-estante").hidden = false;
    $("titulo-libros").focus();
    await pintarEstante();
    const b = $("lib-lista").querySelector(`[data-libro="${id}"]`);
    if (document.activeElement === $("titulo-libros")) b?.focus();
  }

  // ---------- Pintar una parte ----------
  const paginasDe = ({ desde, hasta }) => {
    const [a, b] = [libro.parrafos[desde].p, libro.parrafos[hasta - 1].p];
    return a === b ? `página ${rotulo(a)}` : `páginas ${rotulo(a)} a ${rotulo(b)}`;
  };
  const nombreParte = (x) => (!x.t ? H.mayus(paginasDe(x)) : x.trozo ? `${x.t}, ${paginasDe(x)}` : x.t);

  function describir(m) {
    if (!m) return "";
    const partesDe = [m.marcador && "marcador", m.color, m.nota && "con nota"].filter(Boolean);
    return partesDe.length ? `${H.mayus(partesDe.join(", "))}.` : "";
  }

  function htmlParrafo(i) {
    const x = libro.parrafos[i], m = marca(i), elegido = seleccion.has(i);
    const detalles = H.ajustes().detalles !== false;
    const desc = detalles ? describir(m) : "";
    const aviso = desc ? `<span class="solo-lector">${H.esc(desc)} </span>` : "";
    const antes = H.ajustes().avisoPosicion !== "final";
    const visto = detalles && m ? [m.marcador && "marcador", m.nota && "nota"].filter(Boolean).join(" · ") : "";
    const rol = H.tactil ? `role="option" aria-selected="${elegido}" tabindex="-1"` : `role="text" tabindex="0"`;
    return `<li class="${[detalles && m?.color ? "c-" + m.color : "", elegido ? "elegido" : "", x.n ? "al-pie" : ""].join(" ").trim()}"${H.tactil ? ' role="presentation"' : ""}>
      <div ${rol} class="vers" data-i="${i}" id="p-${i}"${desc ? ' data-marcado=""' : ""}><span class="solo-lector sel-aviso">${!H.tactil && elegido ? "Seleccionado. " : ""}</span>${
        antes ? aviso : ""}${x.n ? '<span class="solo-lector">Nota al pie: </span>' : ""}<span class="txt">${H.esc(x.t)}</span>${
        visto ? `<span class="marca-nota" aria-hidden="true">· ${visto}</span>` : ""}${antes ? "" : " " + aviso}</div></li>`;
  }

  function pintarParte() {
    const { desde, hasta } = partes[parte];
    $("lib-parte").textContent = nombreParte(partes[parte]);
    let html = "", enLista = false, pag = 0;
    const cerrarLista = () => { if (enLista) html += "</ol>"; enLista = false; };
    for (let i = desde; i < hasta; i++) {
      const x = libro.parrafos[i];
      if (x.p !== pag) {
        cerrarLista();
        pag = x.p;
        html += `<h4 class="pagina" id="pag-${pag}" tabindex="-1">Página ${H.esc(rotulo(pag))}</h4>`;
      }
      if (x.h) {
        cerrarLista();
        // El título del capítulo ya está arriba: que no se oiga dos veces
        if (i === desde && Documentos.llano(x.t) === Documentos.llano(partes[parte].t)) continue;
        html += `<h3 class="titulo-pdf" id="p-${i}" data-i="${i}" tabindex="-1">${H.esc(x.t)}</h3>`;
        continue;
      }
      if (!enLista) {
        html += `<ol class="versiculos"${H.tactil ? ' role="listbox" aria-multiselectable="true" aria-label="Párrafos"' : ""}>`;
        enLista = true;
      }
      html += htmlParrafo(i);
    }
    cerrarLista();
    $("lib-parrafos").innerHTML = html;
    $("lib-parrafos").querySelectorAll(".vers").forEach(preparar);
    for (const [id, paso, texto] of [["lib-anterior", -1, "Anterior"], ["lib-siguiente", 1, "Siguiente"]]) {
      const x = partes[parte + paso], b = $(id);
      b.disabled = !x;
      b.innerHTML = x ? `<span class="pequeno">${texto}</span><span class="una-linea">${H.esc(nombreParte(x))}</span>` : texto;
      b.setAttribute("aria-label", x ? `${texto}: ${nombreParte(x)}` : paso > 0 ? "Fin del libro" : "Principio del libro");
    }
  }

  function preparar(el) {
    // Cada párrafo atiende su propio toque: ver mostrarCapitulo en app.js
    el.addEventListener("click", () => alternar(el));
    H.nombrar(el);
  }
  // Pone al día un párrafo sin cambiarlo por otro, para que VoiceOver no
  // pierda el sitio ni lo lea entero otra vez
  const porRenovar = new Set();
  function repintar(i) {
    const el = $("p-" + i);
    if (!el?.matches(".vers")) return;
    const molde = document.createElement("ol");
    molde.innerHTML = htmlParrafo(i);
    const nuevo = molde.querySelector(".vers");
    el.closest("li").className = nuevo.closest("li").className;
    el.toggleAttribute("data-marcado", nuevo.hasAttribute("data-marcado"));
    if (H.tactil) el.setAttribute("aria-selected", nuevo.getAttribute("aria-selected"));
    el.innerHTML = nuevo.innerHTML;
    H.nombrar(el);
    if (!H.tactil) porRenovar.add(i);
  }
  // En el Mac VoiceOver recuerda lo que decía: al salir de él se pone nuevo
  function renovar() {
    if (!libro) { porRenovar.clear(); return; }
    for (const i of [...porRenovar]) {
      const el = $("p-" + i);
      if (el && document.activeElement === el) continue;
      porRenovar.delete(i);
      if (!el?.matches(".vers")) continue;
      el.closest("li").outerHTML = htmlParrafo(i);
      preparar($("p-" + i));
    }
  }

  // Abre la parte donde está ese párrafo y pone allí el foco
  function irA(i, { alTitulo = false } = {}) {
    i = Math.min(Math.max(0, i), libro.parrafos.length - 1);
    const k = partes.findIndex((x) => i >= x.desde && i < x.hasta);
    parte = k < 0 ? 0 : k;
    seleccion = new Set();
    abiertos = null;
    $("lib-opciones").hidden = true;
    pintarParte();
    actualizarBarra();
    apuntar(i);
    if (alTitulo) { $("lib-parte").focus(); window.scrollTo(0, 0); return; }
    const el = $("p-" + i) || $("lib-parte");
    el.focus({ preventScroll: true });
    centrar(i);
  }
  const centrar = (i) => ($("p-" + i) || $("lib-parte")).scrollIntoView({ block: "center" });

  // ---------- Por dónde va ----------
  let sitio = null;
  function apuntar(i) {
    ficha.i = i;
    ficha.pagina = rotulo(libro.parrafos[i].p);
    ficha.leido = Date.now();
    guardarPronto();
  }
  // En el iPhone VoiceOver no mueve el foco, pero sí la página: vale el
  // primer párrafo que se ve
  addEventListener("scroll", () => {
    if (!libro || !visible) return;
    clearTimeout(sitio);
    sitio = setTimeout(() => {
      if (!libro || !visible || abiertos || document.activeElement?.closest?.("#lib-parrafos .vers")) return;
      const el = [...$("lib-parrafos").querySelectorAll("[data-i]")].find((x) => x.getBoundingClientRect().bottom > 40);
      if (el && el.getBoundingClientRect().top < innerHeight) apuntar(+el.dataset.i);
    }, 400);
  }, { passive: true });

  // ---------- Seleccionar ----------
  function alternar(el) {
    const i = +el.dataset.i;
    if (seleccion.has(i)) seleccion.delete(i); else seleccion.add(i);
    if (abiertos) cerrarOpciones();
    repintar(i);
    actualizarBarra();
    $("p-" + i).focus({ preventScroll: true });
    H.avisar(!seleccion.has(i) ? "No seleccionado" : seleccion.size === 1 ? "Seleccionado. Opciones, encima de las pestañas" : "Seleccionado");
  }
  function limpiarSeleccion() {
    const antes = [...seleccion];
    seleccion = new Set();
    antes.forEach(repintar);
    actualizarBarra();
  }
  let abriendo = false;
  function actualizarBarra() {
    const hay = !!libro && visible && seleccion.size > 0 && (!abiertos || abriendo);
    $("lib-barra").hidden = !hay;
    $("lib-pasar").hidden = !!libro && seleccion.size > 0;
    $("lib-cuenta").textContent = hay ? (seleccion.size === 1 ? "Un párrafo seleccionado" : `${seleccion.size} párrafos seleccionados`) : "";
    document.body.classList.toggle("con-seleccion-libro", hay);
  }

  // ---------- Opciones ----------
  const conPagina = (lista) => {
    const pags = [...new Set(lista.map((i) => rotulo(libro.parrafos[i].p)))];
    return pags.length === 1 ? `página ${pags[0]}` : `páginas ${pags[0]} a ${pags[pags.length - 1]}`;
  };
  function abrirOpciones() {
    abiertos = [...seleccion].sort((a, b) => a - b);
    const uno = abiertos.length === 1;
    const m = marca(abiertos[0]) || {};
    $("lib-op-titulo").textContent = `${uno ? "Un párrafo" : `${abiertos.length} párrafos`}, ${conPagina(abiertos)}`;
    const t = libro.parrafos[abiertos[0]].t;
    $("lib-op-texto").textContent = t.length > 200 ? t.slice(0, 200) + "…" : t;
    $("lib-op-nota").value = m.nota || "";
    $("lib-op-rotulo").textContent = uno ? "Nota" : "Nota en el primer párrafo";
    $("lib-op-nota").setAttribute("aria-label", uno ? "Nota, campo de texto" : "Nota en el primer párrafo, campo de texto");
    const colores = new Set(abiertos.map((i) => marca(i)?.color || ""));
    H.pintarColores("lib-op", [["", "Sin subrayar"], ...H.colores.map((c) => [c, H.mayus(c)])], colores.size === 1 ? [...colores][0] : "");
    nombrarMarcador();
    abriendo = true;
    $("lib-opciones").hidden = false;
    actualizarBarra();
    // Por pasos, como en Leer, para que VoiceOver no pierda el sitio
    setTimeout(() => { $("lib-op-titulo").focus({ preventScroll: true }); $("lib-opciones").scrollIntoView({ block: "start" }); }, 100);
    setTimeout(() => { abriendo = false; actualizarBarra(); }, 600);
  }
  const todosConMarcador = () => abiertos.every((i) => marca(i)?.marcador);
  const nombrarMarcador = () => { $("lib-op-marcador").textContent = todosConMarcador() ? "Quitar marcador" : "Poner marcador"; };
  function cerrarOpciones() { abiertos = null; $("lib-opciones").hidden = true; actualizarBarra(); }
  const textoCopiar = () => `${abiertos.map((i) => libro.parrafos[i].t).join("\n\n")}\n(${ficha.titulo}, ${conPagina(abiertos)})`;

  // ---------- Paneles: índice, buscar, marcas y más ----------
  const PANELES = ["indice", "buscador", "marcas", "mas"];
  function abrirPanel(cual) {
    for (const p of PANELES) {
      $("lib-panel-" + p).hidden = p !== cual;
      $("lib-btn-" + p).setAttribute("aria-expanded", p === cual);
    }
    if (cual === "marcas") pintarMarcas();
    if (cual === "mas") { $("lib-nombre").value = ficha.titulo; $("lib-seguro").hidden = true; }
  }

  function pintarIndice() {
    $("lib-resumen-indice").textContent = libro.indice.length ? "" : "Este libro no trae índice. Se lee de diez en diez páginas.";
    $("lib-indice").innerHTML = libro.indice.map((e) =>
      `<li class="nivel-${Math.min(e.nivel, 3)}"><button type="button" data-ir="${e.i}"><span class="ref">${H.esc(e.t)}</span>
        <span class="detalle">Página ${H.esc(rotulo(libro.parrafos[e.i].p))}</span></button></li>`).join("");
  }

  const MAX = 100;
  function buscar() {
    const que = Documentos.llano($("lib-buscar").value);
    if (!que) { H.avisar("Escribe una palabra"); $("lib-buscar").focus(); return; }
    const lista = libro.parrafos.flatMap((x, i) => (` ${Documentos.llano(x.t)} `.includes(` ${que} `) ? [i] : []));
    $("lib-resumen-buscar").textContent = !lista.length ? "No está en este libro."
      : `${H.mayus(plural(lista.length, "un párrafo", "párrafos"))}.${lista.length > MAX ? ` Se muestran los ${MAX} primeros.` : ""}`;
    $("lib-resultados").innerHTML = lista.slice(0, MAX).map((i) => {
      // El trozo de alrededor de la palabra
      const t = libro.parrafos[i].t, palabras = t.split(" ");
      const k = palabras.findIndex((_, j) => ` ${Documentos.llano(palabras.slice(j, j + 8).join(" "))} `.startsWith(` ${que} `));
      const a = Math.max(0, k - 10);
      return `<li><button type="button" data-ir="${i}"><span class="ref">Página ${H.esc(rotulo(libro.parrafos[i].p))}</span>
        <span class="extracto">${a ? "…" : ""}${H.esc(palabras.slice(a, a + 28).join(" "))}${a + 28 < palabras.length ? "…" : ""}</span></button></li>`;
    }).join("");
    $("lib-resumen-buscar").focus();
  }

  function marcasElegidas() {
    const ver = $("lib-ver").value, orden = $("lib-orden").value;
    const lista = Object.entries(ficha.marcas).map(([i, m]) => ({ i: +i, m })).filter(({ m }) =>
      ver === "todo" || (ver === "marcador" ? m.marcador : ver === "nota" ? m.nota : ver === "subrayado" ? m.color : m.color === ver));
    lista.sort((a, b) => a.i - b.i);
    if (orden === "recientes") lista.sort((a, b) => (b.m.fecha || 0) - (a.m.fecha || 0));
    if (orden === "alfabetico") lista.sort((a, b) => Documentos.llano(a.m.nota || libro.parrafos[a.i].t).localeCompare(Documentos.llano(b.m.nota || libro.parrafos[b.i].t), "es"));
    return lista;
  }
  function pintarMarcas() {
    const lista = marcasElegidas(), hay = Object.keys(ficha.marcas).length;
    $("lib-resumen-marcas").textContent = !hay ? "Todavía no has marcado nada en este libro. Toca un párrafo y abre Opciones."
      : lista.length ? `${H.mayus(plural(lista.length, "una marca", "marcas"))}. Toca una para ir a su párrafo.` : "No hay ninguna de ese tipo.";
    $("lib-lista-marcas").innerHTML = lista.map(({ i, m }) => {
      const t = libro.parrafos[i].t;
      return `<li class="${m.color ? "c-" + m.color : ""}"><button type="button" data-ir="${i}">
        <span class="ref">Página ${H.esc(rotulo(libro.parrafos[i].p))}. ${H.esc(describir(m))}</span>
        ${m.nota ? `<span class="principal-txt">Nota: ${H.esc(m.nota)}</span>` : ""}
        <span class="extracto"><span class="txt">${H.esc(t.length > 160 ? t.slice(0, 160) + "…" : t)}</span></span>
        ${m.fecha ? `<span class="detalle">${H.esc(H.fechaLarga(m.fecha))}</span>` : ""}</button></li>`;
    }).join("");
  }
  function marcasEnTexto() {
    return `${ficha.titulo}\n\n` + marcasElegidas().map(({ i, m }) =>
      `Página ${rotulo(libro.parrafos[i].p)}. ${describir(m)}\n${m.nota ? `Nota: ${m.nota}\n` : ""}${libro.parrafos[i].t}`).join("\n\n");
  }

  // ---------- Enlazar todo ----------
  function iniciar(herramientas) {
    H = herramientas;
    H.prepararSubrayado("lib-op");
    $("lib-anadir").addEventListener("click", () => $("lib-archivo").click());
    $("lib-archivo").addEventListener("change", async (e) => {
      const archivos = [...e.target.files];
      e.target.value = "";
      for (const a of archivos) { await anadir(a); if (pendiente) break; }
    });
    $("lib-form-clave").addEventListener("submit", (e) => { e.preventDefault(); if (pendiente) anadir(pendiente, $("lib-clave").value); });
    $("lib-clave-no").addEventListener("click", () => { cerrarClave(); $("lib-estado").textContent = ""; $("lib-anadir").focus(); });
    $("lib-lista").addEventListener("click", (e) => { const id = e.target.closest("[data-libro]")?.dataset.libro; if (id) abrir(id); });
    $("lib-volver").addEventListener("click", cerrar);
    $("lib-anterior").addEventListener("click", () => irA(partes[parte - 1].desde, { alTitulo: true }));
    $("lib-siguiente").addEventListener("click", () => irA(partes[parte + 1].desde, { alTitulo: true }));

    for (const p of PANELES) $("lib-btn-" + p).addEventListener("click", () => abrirPanel($("lib-panel-" + p).hidden ? p : null));
    for (const id of ["lib-indice", "lib-resultados", "lib-lista-marcas"]) {
      $(id).addEventListener("click", (e) => {
        const i = e.target.closest("[data-ir]")?.dataset.ir;
        if (i == null) return;
        irA(+i);              // primero el foco y después cerrar el panel
        abrirPanel(null);
        centrar(i);
      });
    }
    $("lib-form-pagina").addEventListener("submit", (e) => {
      e.preventDefault();
      const pedida = $("lib-pagina").value.trim().toLowerCase();
      let pag = libro.rotulos ? libro.rotulos.findIndex((r) => (r || "").toLowerCase() === pedida) + 1 : 0;
      if (!pag && /^\d+$/.test(pedida)) pag = +pedida;
      if (!pag || pag > libro.paginas) {
        H.avisar(`No hay página ${pedida || "sin número"}. El libro tiene ${libro.paginas}.`);
        $("lib-pagina").focus();
        return;
      }
      let i = libro.parrafos.findIndex((x) => x.p >= pag);
      // Si toda la página es la continuación de un párrafo, se va a ese
      if (i < 0) i = libro.parrafos.length - 1; else if (libro.parrafos[i].p > pag) i = Math.max(0, i - 1);
      $("lib-pagina").value = "";
      irA(i);
      abrirPanel(null);
      centrar(i);
    });
    $("lib-form-buscar").addEventListener("submit", (e) => { e.preventDefault(); buscar(); });
    for (const id of ["lib-ver", "lib-orden"]) $(id).addEventListener("change", pintarMarcas);
    $("lib-ver").insertAdjacentHTML("beforeend", H.colores.map((c) => `<option value="${c}">Subrayado ${c}</option>`).join(""));
    $("lib-compartir-marcas").addEventListener("click", () => {
      if (marcasElegidas().length) H.compartir(marcasEnTexto()); else H.avisar("No hay marcas que compartir");
    });

    $("lib-form-nombre").addEventListener("submit", (e) => {
      e.preventDefault();
      const n = $("lib-nombre").value.trim();
      if (!n) { H.avisar("Escribe un nombre"); return; }
      ficha.titulo = n;
      $("lib-titulo").textContent = n;
      guardarPronto();
      H.avisar("Nombre cambiado");
    });
    $("lib-quitar").addEventListener("click", () => { $("lib-seguro").hidden = false; $("lib-pregunta").textContent = `¿Quitar ${ficha.titulo}? Tus marcas se conservan por si lo vuelves a añadir.`; $("lib-pregunta").focus(); });
    $("lib-quitar-no").addEventListener("click", () => { $("lib-quitar").focus(); $("lib-seguro").hidden = true; });
    $("lib-quitar-si").addEventListener("click", async () => {
      const f = ficha;
      clearTimeout(espera); espera = null;
      await Documentos.quitar(f);
      await cerrar();
      $("lib-estado").textContent = `${f.titulo}, quitado.`;
    });

    $("lib-abrir-opciones").addEventListener("click", abrirOpciones);
    $("lib-quitar-seleccion").addEventListener("click", () => {
      const primero = Math.min(...seleccion);
      limpiarSeleccion();
      $("p-" + primero)?.focus();
      H.avisar("Selección quitada");
    });
    $("lib-op-form").addEventListener("submit", (e) => e.preventDefault());
    $("lib-op-nota").addEventListener("input", () => cambiarMarca(abiertos[0], { nota: $("lib-op-nota").value.trim() ? $("lib-op-nota").value : "" }));
    $("lib-op-colores").addEventListener("click", (e) => {
      const b = e.target.closest("[data-color]");
      if (!b) return;
      H.elegirColor("lib-op", b.dataset.color);
      b.focus();
      abiertos.forEach((i) => { if (b.dataset.color || marca(i)) cambiarMarca(i, { color: b.dataset.color }); });
      H.avisar(`Seleccionado, ${b.dataset.nombre}`);
    });
    $("lib-op-marcador").addEventListener("click", () => {
      const poner = !todosConMarcador();
      abiertos.forEach((i) => cambiarMarca(i, { marcador: poner }));
      nombrarMarcador();
      H.avisar(poner ? "Marcador puesto" : "Marcador quitado");
    });
    $("lib-op-copiar").addEventListener("click", () => H.copiar(textoCopiar()));
    $("lib-op-compartir").addEventListener("click", () => H.compartir(textoCopiar()));
    $("lib-op-listo").addEventListener("click", () => {
      const primero = abiertos[0];
      seleccion.forEach((i) => { seleccion.delete(i); repintar(i); });
      $("p-" + primero)?.focus();
      cerrarOpciones();
    });
    $("lib-parrafos").addEventListener("focusout", () => setTimeout(renovar));
    // Aviso al llegar a un párrafo marcado, y por dónde se va leyendo
    $("lib-parrafos").addEventListener("focusin", (e) => {
      const el = e.target.closest("[data-i]");
      if (!el || !libro) return;
      if (el.hasAttribute("data-marcado")) H.ding();
      apuntar(+el.dataset.i);
    });
  }

  // app.js avisa cada vez que se cambia de pestaña
  function alCambiarVista(cual) {
    visible = cual === "libros";
    if (visible && !libro) pintarEstante();
    if (visible && libro) pintarParte();      // por si han cambiado los ajustes de los avisos
    if (!visible) guardarYa();
    actualizarBarra();
  }
  const titulo = () => (libro ? $("lib-titulo") : $("titulo-libros"));

  return { iniciar, alCambiarVista, titulo };
})();
