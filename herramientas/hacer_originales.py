"""Genera datos/originales.json: el griego y el hebreo en español.

Fuentes (se descargan a la carpeta que se pasa como argumento):
  rv.usfx.xml  https://github.com/seven1m/open-bibles  spa-rv1909.usfx.xml
               Reina-Valera 1909 con números Strong, dominio público
  griego.js, hebreo.js  https://github.com/openscriptures/strongs
               Diccionarios de Strong, CC BY-SA. De ellos solo se toman la
               palabra original, su transliteración y de qué otra palabra
               viene. Las definiciones, que están en inglés, NO se usan.

Uso: python3 herramientas/hacer_originales.py CARPETA

Resultado:
  versos[libro][capítulo][versículo] = "1G1063 3G3779 1G25 …": cuántas
      palabras del texto de datos/rv1909.json van con cada número
  palabras["G25"] = [original, pronunciación, origen, [[traducción, veces], …]]
"""
import collections, difflib, json, re, sys, unicodedata
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
D = Path(sys.argv[1])
ORDEN = ("GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST JOB PSA PRO ECC SNG ISA JER "
         "LAM EZK DAN HOS JOL AMO OBA JON MIC NAM HAB ZEP HAG ZEC MAL MAT MRK LUK JHN ACT ROM 1CO 2CO GAL "
         "EPH PHP COL 1TH 2TH 1TI 2TI TIT PHM HEB JAS 1PE 2PE 1JN 2JN 3JN JUD REV").split()
trocear = lambda t: re.findall(r"\w+", t or "")


# ---------- 1. Qué número Strong lleva cada palabra ----------
def leer_fuente():
    """libro -> lista de [palabra, grupo, números], en orden"""
    xml = (D / "rv.usfx.xml").read_text(encoding="utf-8-sig")
    libros = {}
    for m in re.finditer(r'<book id="(\w+)">(.*?)</book>', xml, re.S):
        if m[1] not in ORDEN:
            continue
        palabras, grupo = [], 0
        for v in re.finditer(r"<v id=[^>]*/>(.*?)<ve\s*/>", m[2], re.S):
            t = re.sub(r"<f .*?</f>|<x .*?</x>", "", v[1], flags=re.S)
            for p in re.finditer(r'<w s="([^"]*)"[^>]*>(.*?)</w>|([^<]+)|<[^>]+>', t, re.S):
                nums = [n[0] + str(int(n[1:])) for n in re.findall(r"[HG]\d+", p[1] or "")]
                grupo += 1
                for w in trocear(re.sub(r"<[^>]+>", "", p[2] or p[3] or "")):
                    palabras.append((w, grupo, tuple(nums)))
        libros[ORDEN.index(m[1])] = palabras
    return libros


def repartir(app, fuente):
    """Pasa los números al texto de la app, aunque algún versículo se numere distinto"""
    versos, sin_numero, total = [], 0, 0
    for b, caps in enumerate(app):
        mias = [w.lower() for vs in caps for t in vs for w in trocear(t)]
        suyas = [w.lower() for w, _, _ in fuente[b]]
        datos = [None] * len(mias)
        if mias == suyas:
            datos = [x[1:] for x in fuente[b]]
        else:
            for i, j, n in difflib.SequenceMatcher(None, mias, suyas, autojunk=False).get_matching_blocks():
                for k in range(n):
                    datos[i + k] = fuente[b][j + k][1:]
        i, libro = 0, []
        for vs in caps:
            cap = []
            for t in vs:
                n = len(trocear(t))
                grupos = []
                for d in datos[i:i + n]:
                    if grupos and grupos[-1][1] == d:
                        grupos[-1][0] += 1
                    else:
                        grupos.append([1, d])
                i += n
                total += n
                sin_numero += sum(c for c, d in grupos if not d or not d[1])
                cap.append(" ".join(f"{c}{','.join(d[1]) if d else ''}" for c, d in grupos))
            libro.append(cap)
        versos.append(libro)
    print(f"{total} palabras, {sin_numero} sin número")
    return versos


# ---------- 2. Cómo se traduce cada palabra original ----------
SOBRAN = set("y é e á a al de del la el los las lo un una unos unas en con por para su sus mi mis tu tus "
             "que es oh como hay mas entonces ni ó este esta estos estas así vuestro vuestra nuestro nuestra era son soy".split())


def limpiar(frase):
    p = frase.split()
    while len(p) > 1 and p[0].lower() in SOBRAN:
        p = p[1:]
    while len(p) > 1 and p[-1].lower() in SOBRAN:
        p = p[:-1]
    return " ".join(p)


def traducciones(app, versos):
    usos = collections.defaultdict(lambda: collections.defaultdict(collections.Counter))
    for b, caps in enumerate(app):
        for c, vs in enumerate(caps):
            for v, t in enumerate(vs):
                palabras, i = trocear(t), 0
                for g in versos[b][c][v].split():
                    n, nums = re.match(r"(\d+)(.*)", g).groups()
                    # "7H1" son 7 palabras; los números Strong siempre llevan H o G
                    frase = limpiar(" ".join(palabras[i:i + int(n)]))
                    i += int(n)
                    if v == 0 and i <= 3 and frase.isupper():
                        frase = frase.capitalize()      # "EN el principio"
                    for num in filter(None, nums.split(",")):
                        usos[num][frase.lower()][frase] += 1
    res = {}
    for num, frases in usos.items():
        orden = sorted(frases.values(), key=lambda f: -sum(f.values()))
        varias = [f for f in orden if sum(f.values()) > 1] or orden
        elegidas = []
        for f in varias:
            texto = f.most_common(1)[0][0]
            # "contra Jehová" sobra si ya está "Jehová"
            if not any(f" {e.lower()} " in f" {texto.lower()} " for e, _ in elegidas):
                elegidas.append([texto, sum(f.values())])
        res[num] = elegidas[:8]
    return res


# ---------- 3. Pronunciación aproximada, escrita como en español ----------
def sin_marcas(t, conservar=""):
    t = unicodedata.normalize("NFD", t)
    return unicodedata.normalize("NFC", "".join(c for c in t if not unicodedata.combining(c) or c in conservar))


def suave(t):
    """La g siempre suena como en "gato" """
    return re.sub(r"g(?=[eiéí])", "gu", t)


def pronunciar_griego(t):
    t = unicodedata.normalize("NFD", t.lower()).replace("\u0302", "\u0301").replace("\u0342", "\u0301")
    t = sin_marcas(t, "\u0301").strip()
    for a, b in [("rh", "r"), ("ph", "f"), ("th", "z"), ("ch", "j"), ("ou", "u"), ("oú", "ú"), ("y", "u"), ("ý", "ú")]:
        t = t.replace(a, b)
    return suave(re.sub(r"\bh", "", t))


def pronunciar_hebreo(t, strong):
    """`strong` es la pronunciación de Strong ("to-raw'"): de ahí sale el acento"""
    t = re.sub(r"[ʼʻ’‘'`]", "", t.lower()).replace("ᵉ", "e").replace("ˢ", "s").replace("ç", "s")
    t = sin_marcas(t)
    t = re.sub(r"(?<![sckptbdg])h\b", "", t)     # la h final no suena
    for a, b in [("ow", "o"), ("uw", "u"), ("iy", "i"), ("ey", "ei"), ("sh", "§"), ("ch", "j"), ("kh", "j"),
                 ("ph", "f"), ("th", "t"), ("bh", "v"), ("gh", "g"), ("dh", "d"), ("h", "j"), ("w", "v"),
                 ("q", "k"), ("§", "sh")]:
        t = t.replace(a, b)
    # Acento: cuántas sílabas hay detrás de la acentuada
    if " " not in t and "-" not in t and "'" in strong:
        detras = len([s for s in re.split(r"[-']+", strong.split("'")[-1]) if s])
        vocales = [m.start() for m in re.finditer(r"[aeou]|(?<![aeo])i", t)]
        if len(vocales) > 1 and detras < len(vocales):
            k = vocales[-1 - detras]
            t = t[:k] + "áéíóú"["aeiou".index(t[k])] + t[k + 1:]
    return suave(t)


# ---------- 4. De dónde viene la palabra ----------
def origen(texto):
    """Traduce la derivación de Strong a una frase hecha, con los números tal cual"""
    t = (texto or "").lower()
    refs = list(dict.fromkeys(r[0].upper() + str(int(r[1:])) for r in re.findall(r"[hg]\d+", t)))
    refs = [r for r in refs if r[0] == "H" or int(r[1:]) <= 5624]     # los demás son códigos gramaticales
    duda = bool(re.search(r"probabl|apparent|perhaps|presum", t))
    if refs:
        antes = re.split(r"[hg]\d", t)[0]
        for patron, frase in [
            (r"compare", "Relacionada con"),
            (r"hebrew origin|chaldee origin|aramaic origin", "Tomada del hebreo o del arameo"),
            (r"patronym|patrial", "Nombre de familia o de pueblo, de"),
            (r"feminine", "Femenino, de"), (r"plural", "Plural de"), (r"neuter", "Neutro, de"),
            (r"participle", "Participio de"), (r"correspond", "Corresponde a"),
            (r"from the same as", "De la misma raíz que"), (r"^\W*(\(\w+\) )?the same as", "Es la misma palabra que"),
            (r"base of", "De la misma raíz que"), (r"from|of ", "Viene de"),
        ]:
            if re.search(patron, antes):
                return [frase, refs, duda]
        return ["Relacionada con", refs, duda]
    for patron, frase in [
        (r"primitive root", "Es una raíz: no viene de otra palabra"),
        (r"primitive|primary", "Es una palabra básica: no viene de otra"),
        (r"unused root", "Viene de una raíz que ya no se usa"),
        (r"latin", "De origen latino"), (r"persian", "De origen persa"), (r"egyptian", "De origen egipcio"),
        (r"hebrew", "De origen hebreo"), (r"chaldee|aramaic", "De origen arameo"),
        (r"foreign", "De origen extranjero"), (r"uncertain|unknown", "De origen incierto"),
    ]:
        if re.search(patron, t):
            return [frase, [], duda]
    return None


def leer_strong(archivo):
    t = (D / archivo).read_text(encoding="utf-8")
    t = t[re.search(r"=\s*\{", t).end() - 1:]
    return json.loads(t[:t.rindex("}") + 1])


app = json.loads((RAIZ / "datos/rv1909.json").read_text(encoding="utf-8"))["libros"]
versos = repartir(app, leer_fuente())
usos = traducciones(app, versos)
palabras = {}
for archivo in ["griego.js", "hebreo.js"]:
    for num, e in leer_strong(archivo).items():
        if e.get("lemma"):
            decir = pronunciar_griego(e.get("translit", "")) if num[0] == "G" else pronunciar_hebreo(e.get("xlit", ""), e.get("pron", ""))
            palabras[num] = [e["lemma"], decir, origen(e.get("derivation")), usos.get(num, [])]
print(len(palabras), "palabras originales;", len(set(usos) - set(palabras)), "números sin ficha")
(RAIZ / "datos/originales.json").write_text(
    json.dumps({"versos": versos, "palabras": palabras}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
