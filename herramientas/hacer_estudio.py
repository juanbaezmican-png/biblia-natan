"""Genera datos/estudio/: el diccionario bíblico y el comentario.

Fuentes, todas en español y con licencia CC BY-SA 4.0. Son repositorios de
https://github.com/BibleAquifer y de cada uno se usa la carpeta spa/json:
  AquiferOpenBibleDictionary       el diccionario
  AquiferOpenStudyNotesProfiles    personajes
  BiblicaStudyNotesKeyTerms        definiciones breves
  AquiferOpenStudyNotes            notas versículo a versículo
  AquiferOpenStudyNotesBookIntros  introducciones a los libros
  BiblicaStudyNotes                comentario por secciones

Uso: python3 -I herramientas/hacer_estudio.py CARPETA

No se cambia el contenido, solo la forma, para que VoiceOver lo lea bien:
las abreviaturas se escriben enteras ("Gn 1:1–3" es "Génesis 1:1 a 3"), se
quitan las negritas y los enlaces de en medio de las frases (cortan la
lectura) y las citas se dan aparte, en una lista.

Resultado:
  indice.json       [[título, archivo, posición, tipo, principio?], …]
                    tipo: 0 artículo, 1 personaje, 2 definición breve
  a.json, b.json…   [[html, citas, [otros artículos: su número en el índice]], …]
  c1.json … c66.json  { intro: [html, citas],
                        notas: [[desde, hasta, tipo, html, citas, artículos], …] }
                    desde y hasta: capítulo * 1000 + versículo
                    tipo: 0 sección, 1 nota
  Las citas van en un texto: "1.22.24 10.3.3-10.3.5"
"""
import collections, html, json, re, sys, unicodedata
from html.parser import HTMLParser
from pathlib import Path

D = Path(sys.argv[1])
RAIZ = Path(__file__).resolve().parent.parent
SALIDA = RAIZ / "datos/estudio"
LIBROS = re.findall(r'^  \["([^"]+)", "', (RAIZ / "libros.js").read_text(encoding="utf-8"), re.M)
assert len(LIBROS) == 66


def leer(nombre):
    return [x for f in sorted((D / nombre / "spa/json").glob("*.json")) for x in json.loads(f.read_text(encoding="utf-8"))]


def llano(t):
    t = unicodedata.normalize("NFD", t.lower())
    return " ".join(re.sub(r"[^a-z0-9 ]+", " ", "".join(c for c in t if not unicodedata.combining(c))).split())


# ---------- Las abreviaturas ----------
SIGLAS = """Gn Gen Ge|Ex Éx Exo|Lv Lev Lév|Nm Num Núm|Dt Deut|Jos Js|Jc Jue|Rt Ru|1 Sam/Sm|2 Sam/Sm|1 Re/Rey|2 Re/Rey
|1 Cro/Cró/Cr/Cron|2 Cro/Cró/Cr/Cron|Esd|Ne Nh Neh|Est|Jb|Sal Salm Sl|Pr Prov Pro Prv|Ec Ecl|Cant Cnt|Is Isa|Jr Jer|Lm Lam|Ez Ezeq
|Dn Dan|Os|Jl|Am|Ab Abd|Jon|Mi Mic Miq|Na|Ha Hab|So Sof|Hg Ag Hag Ageo|Za Zc Zac|Ml Mal|Mt Mat|Mc Mar Mr|Lc|Jn|Hc Hch Hec|Ro Rm Rom
|1 Co/Cor|2 Co/Cor|Ga Gál Gal Gl|Ef|Fil Flp|Col|1 Ts/Tes|2 Ts/Tes|1 Tm/Tim/Ti|2 Tm/Tim/Ti|Tt|Flm|Hb Heb|St Stg Sant|1 Pe/Pt/Pd|2 Pe/Pt/Pd
|1 Jn|2 Jn|3 Jn|Jd|Ap Apo""".replace("\n", "").split("|")
assert len(SIGLAS) == 66
LIBRO_DE = {}
for b, s in enumerate(SIGLAS, 1):
    if s[0].isdigit():
        for a in s[2:].split("/"):
            LIBRO_DE[f"{s[0]} {a}"] = b
    else:
        for a in s.split():
            LIBRO_DE[a] = b
SUELTA = re.compile(r"(?<![\w])(" + "|".join(sorted(map(re.escape, LIBRO_DE), key=len, reverse=True)) + r")\.? (?=\d+(?:[:.–,;)\s]|$))")
# El nombre de un libro al principio de una cita, bien o mal escrito
NOMBRE = re.compile(r"^(\(?(?:(?:ver|cp\.|cf\.|el|los|El|Los) )*)((?:[123] ?|Primer[oa] (?:de )?|Segund[oa] (?:de )?)?[^\W\d]+(?: de (?:los )?[^\W\d]+)?)[.:,]? ?(?=\d)")
NO_LIBRO = re.compile(r"^(cap|vers|vv?$|c$|y$|t[ií]tulo|Eclo)", re.I)
APOCRIFOS = {"Mac": "Macabeos", "Jdt": "Judit", "Tb": "Tobías", "Eclo": "Eclesiástico", "Sb": "Sabiduría", "Ba": "Baruc"}
corregidas = collections.Counter()


def nombre_de(b, texto_ref):
    if b == 19 and not re.search(r"\d\D+\d+:", texto_ref):
        return "Salmo"
    return LIBROS[b - 1]


def cita(texto, desde):
    """'Gn 22:24' -> 'Génesis 22:24', según la referencia numérica."""
    b = int(desde[:2])
    texto = re.sub(r"(?<=\d)\.(?=\d)", ":", texto)
    texto = re.sub(r"(?<=\d),(?=\d)", ", ", texto)
    m = NOMBRE.match(texto)
    if m and not NO_LIBRO.match(m[2]):
        dice = LIBRO_DE.get(m[2]) or next((i for i, n in enumerate(LIBROS, 1) if llano(n) == llano(m[2])), None)
        if dice and dice != b:
            corregidas[(m[2], LIBROS[b - 1])] += 1
        return m[1] + nombre_de(b, texto) + " " + texto[m.end():]
    return texto


def arreglar(t):
    t = re.sub(r"[\u200b\ufeff\u00ad]", "", t)
    t = re.sub(r"[\s\u00a0\u202f]+", " ", t)
    t = SUELTA.sub(lambda m: LIBROS[LIBRO_DE[m[1]] - 1] + " ", t)
    t = re.sub(r"(\d+)\.(\d+)(?=\s?–\s?\d+[:.]\d|\s?–\s?\d+\))", r"\1:\2", t)
    t = re.sub(r"(?<=\d)\s?–\s?(?=\d)", " a ", t)
    # "Primera de Samuel" suena mejor que "uno Samuel"
    t = re.sub(r"(?<![\d:,.–])\b([123]) (Samuel|Reyes|Crónicas|Corintios|Tesalonicenses|Timoteo|Pedro|Juan|Mac(?:abeos)?)\b",
               lambda m: ("Primera", "Segunda", "Tercera")[int(m[1]) - 1] + " de " + ("Macabeos" if m[2] == "Mac" else m[2]), t)
    t = re.sub(r"\b(Mac|Jdt|Tb|Eclo|Sb|Ba)\.? (?=\d+:\d)", lambda m: APOCRIFOS[m[1]] + " ", t)
    for sigla, entero in (("a", "antes de Cristo"), ("d", "después de Cristo")):
        t = re.sub(rf"\b{sigla}\. ?C\.(?=\s+[«“\"¿¡(]?[A-ZÁÉÍÓÚÑ]|\s*$)", entero + ".", t)
        t = re.sub(rf"\b{sigla}\. ?C\b\.?", entero, t)
    for de, a in ((r"\bp\. ?ej\.", "por ejemplo"), (r"\b[Cc]f\.|\bcp\.", "compárese"), (r"\bvv\. ?(?=\d)", "versículos "),
                  (r"\bv\. ?(?=\d)", "versículo "), (r"\bcaps\.? ?(?=\d)", "capítulos "), (r"\bcap\.? ?(?=\d)", "capítulo "),
                  (r"\bc\. ?(?=\d{2})", "hacia "), (r"\bAT\b", "Antiguo Testamento"), (r"\bNT\b", "Nuevo Testamento"),
                  (r"\bLXX\b", "Septuaginta"), (r"(?<=\d) km\b", " kilómetros"), (r"(?<=\d) cm\b", " centímetros")):
        t = re.sub(de, a, t)
    t = re.sub(r"\s+([,;.:)])", r"\1", t)
    return re.sub(r"\(\s+", "(", t).strip()


# ---------- De su HTML al nuestro ----------
class Lector(HTMLParser):
    """Un árbol muy sencillo: solo párrafos, títulos, listas y tablas."""
    BLOQUES = {"p", "h1", "h2", "h3", "h4", "ul", "ol", "li", "table", "tr", "th", "td", "blockquote", "tbody"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.raiz = ["raiz", []]
        self.pila = [self.raiz]
        self.citas, self.otros, self.ref, self.nota = [], [], None, False

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag in self.BLOQUES:
            n = [tag, []]
            self.pila[-1][1].append(n)
            self.pila.append(n)
        elif tag == "br":
            self.handle_data(" ")
        elif tag == "data" and a.get("class") == "bible-ref":
            self.ref = [a["data-start-ref"], a["data-end-ref"], ""]
        elif tag == "data" and a.get("class") == "resource-ref":
            self.otros.append(a.get("data-content-id"))
            self.nota = True

    def handle_endtag(self, tag):
        if tag in self.BLOQUES:
            while len(self.pila) > 1:
                if self.pila.pop()[0] == tag:
                    break
        elif tag == "data" and self.nota:
            self.nota = False
        elif tag == "data" and self.ref:
            desde, hasta, texto = self.ref
            self.ref = None
            b, c, v = int(desde[:2]), int(desde[2:5]), int(desde[5:])
            if 1 <= b <= 66 and c:
                r = f"{b}.{c}.{v or 1}"
                if hasta != desde and hasta[:2] == desde[:2]:
                    r += f"-{int(hasta[:2])}.{int(hasta[2:5])}.{int(hasta[5:])}"
                if r not in self.citas:
                    self.citas.append(r)
            self.handle_data(cita(re.sub(r"[\s\u00a0\u202f]+", " ", texto), desde))

    def handle_data(self, t):
        if self.ref:
            self.ref[2] += t
        else:
            # "ver nota de estudio en 1.24"
            self.pila[-1][1].append(re.sub(r"(?<=\d)\.(?=\d)", ":", t) if self.nota else t)


def texto(n):
    return arreglar(todo(n).replace("•", " "))


def todo(n):
    return n if isinstance(n, str) else "".join(todo(h) + ("" if isinstance(h, str) else " ") for h in n[1])


def filas(n):
    return [n] if n[0] == "tr" else [f for h in n[1] if not isinstance(h, str) for f in filas(h)]


def pintar(n, dentro=False):
    """HTML con un solo elemento por párrafo y nada dentro de él."""
    e = lambda t: html.escape(t, quote=False)
    if n[0] in ("ul", "ol"):
        res = ""
        for li in (h for h in n[1] if not isinstance(h, str)):
            trozos = partes(li) if li[0] == "li" else [pintar(li)]
            if len(trozos) == 1:
                trozos = [re.sub(r"^<p>([^<]*)</p>$", r"\1", trozos[0])]
            if trozos and trozos != [""]:
                res += f"<li>{''.join(trozos)}</li>"
        return f"<{n[0]}>{res}</{n[0]}>" if res else ""
    if n[0] == "table":
        # Cada fila, una frase: "Mes: Nisán. Calendario actual: marzo."
        cabeza, res = None, ""
        for f in filas(n):
            celdas = [(h[0], texto(h)) for h in f[1] if not isinstance(h, str)]
            if cabeza is None and all(k == "th" for k, _ in celdas):
                cabeza = [t for _, t in celdas]
                continue
            res += "<li>" + e(" ".join((f"{cabeza[i]}: " if cabeza and i < len(cabeza) and cabeza[i] else "") + t.rstrip(".") + "."
                                       for i, (_, t) in enumerate(celdas) if t)) + "</li>"
        return f"<ul>{res}</ul>"
    if n[0] in ("h1", "h2", "h3", "h4"):
        t = texto(n)
        nivel = "h4" if n[0] in ("h1", "h2") else "h5"
        return f"<{nivel}>{e(t)}</{nivel}>" if t else ""
    if any(not isinstance(h, str) for h in n[1]):
        return "".join(partes(n))
    return parrafos(todo(n))


def parrafos(t):
    """Las viñetas de en medio de un párrafo lo separan en varios."""
    return "".join(f"<p>{html.escape(x, quote=False)}</p>" for x in map(arreglar, re.split(r"[•●▪]", t)) if x)


def partes(n):
    res, suelto = [], []
    def soltar():
        t = parrafos("".join(suelto))
        suelto.clear()
        if t:
            res.append(t)
    for h in n[1]:
        if isinstance(h, str):
            suelto.append(h)
        else:
            soltar()
            p = pintar(h)
            if p:
                res.append(p)
    soltar()
    return res


def convertir(x, sin_titulo=False):
    l = Lector()
    l.feed(x["content"])
    l.close()
    hijos = l.raiz[1]
    if sin_titulo and hijos and hijos[0][0] == "h1":
        hijos.pop(0)   # repite el título del artículo
    return "".join(partes(l.raiz)), " ".join(l.citas), l.otros


def escribir(nombre, datos):
    (SALIDA / f"{nombre}.json").write_text(json.dumps(datos, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


SALIDA.mkdir(parents=True, exist_ok=True)

# ---------- El diccionario ----------
entradas = []
for tipo, nombre in enumerate(("AquiferOpenBibleDictionary", "AquiferOpenStudyNotesProfiles", "BiblicaStudyNotesKeyTerms")):
    for x in leer(nombre):
        t = arreglar(x["title"])
        letra = llano(t)[:1]
        entradas.append((llano(t), tipo, t, x, ("personajes", "breves")[tipo - 1] if tipo else letra if letra.isalpha() else "otros"))
entradas.sort(key=lambda e: e[:2])
numero = {e[3]["content_id"]: i for i, e in enumerate(entradas)}
sin_parentesis = lambda t: llano(re.sub(r"\(.*?\)", "", t))
iguales, antes_de_coma = collections.defaultdict(list), collections.defaultdict(list)
for i, e in enumerate(entradas):
    iguales[sin_parentesis(e[2])].append(i)
    antes_de_coma[llano(e[2].split(",")[0])].append(i)
archivos, indice = collections.defaultdict(list), []
for i, (_, tipo, t, x, archivo) in enumerate(entradas):
    cuerpo, citas, otros = convertir(x, sin_titulo=True)
    assert cuerpo, t
    ver = list(dict.fromkeys([numero[o] for o in otros if o in numero and numero[o] != i] +
                             [k for k in iguales[sin_parentesis(t)] if k != i] +
                             # De "Pedro" (personaje) a "Pedro, el apóstol"
                             ([k for k in antes_de_coma[sin_parentesis(t)] if k != i] if tipo else [])))
    ficha = [t, archivo, len(archivos[archivo]), tipo]
    # Dos artículos con el mismo título se distinguen por cómo empiezan
    if sum(entradas[k][2] == t and entradas[k][1] == tipo for k in iguales[sin_parentesis(t)]) > 1:
        ficha.append(re.sub(r"\s+\S*$", "", re.sub("<[^>]+>", " ", html.unescape(cuerpo)).strip()[:90]) + "…")
    indice.append(ficha)
    archivos[archivo].append([cuerpo, citas, ver])
escribir("indice", indice)
for a, lista in archivos.items():
    escribir(a, lista)

# ---------- El comentario ----------
libros = {b: {"intro": None, "notas": []} for b in range(1, 67)}
for x in leer("AquiferOpenStudyNotesBookIntros"):
    libros[int(x["index_reference"][:2])]["intro"] = convertir(x)[:2]
for tipo, nombre in enumerate(("BiblicaStudyNotes", "AquiferOpenStudyNotes")):
    for x in leer(nombre):
        cuerpo, citas, otros = convertir(x)
        # Sin las citas de los propios versículos que se comentan
        a, z = (int(x["associations"]["passage"][k][r]) for k, r in ((0, "start_ref"), (-1, "end_ref")))
        fuera = lambda r: not a <= sum(int(n) * f for n, f in zip(r.split("-")[0].split("."), (10**6, 1000, 1))) <= z
        citas = " ".join(filter(fuera, citas.split()))
        for p in x["associations"]["passage"]:
            a, z = p["start_ref"], p["end_ref"]
            assert a[:2] == z[:2] and a <= z, x["title"]
            libros[int(a[:2])]["notas"].append([int(a[2:]), int(z[2:]), tipo, cuerpo, citas, list(dict.fromkeys(numero[o] for o in otros if o in numero))])
for b, d in libros.items():
    d["notas"].sort(key=lambda n: (n[0], -n[1], n[2]))
    escribir(f"c{b}", d)
print(len(indice), "artículos;", sum(len(d["notas"]) for d in libros.values()), "notas")
print("Libros corregidos en las citas:", corregidas.most_common(25))
