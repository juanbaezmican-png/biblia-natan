"""Genera datos/nbv.json: Biblica® Open Nueva Biblia Viva 2008.

© 2006, 2008 Biblica, Inc. Licencia CC BY-SA 4.0. El original es gratis en
www.biblica.com y open.bible. Aquí solo se cambia el formato, no las palabras.
Se parte del paquete nbv-504ef1fff0b4.zip, descomprimido, de
https://github.com/Khang5687/bible-instead-packs (hecho con el de eBible.org).

Uso: python3 herramientas/hacer_nbv.py CARPETA

La NBV une a veces varios versículos ("6-7"): el texto va en el primero, los
demás quedan vacíos y `juntos` dice hasta cuál llega: {"43.1.6": 7}
"""
import json, sys
from pathlib import Path

D = Path(sys.argv[1])
ARCHIVOS = ("Gen Exod Lev Num Deut Josh Judg Ruth 1Sam 2Sam 1Kgs 2Kgs 1Chr 2Chr Ezra Neh Esth Job Ps Prov Eccl Song "
            "Isa Jer Lam Ezek Dan Hos Joel Amos Obad Jonah Mic Nah Hab Zeph Hag Zech Mal Matt Mark Luke John Acts Rom "
            "1Cor 2Cor Gal Eph Phil Col 1Thess 2Thess 1Tim 2Tim Titus Phlm Heb Jas 1Pet 2Pet 1John 2John 3John Jude Rev").split()
libros, juntos, total = [], {}, 0
for b, archivo in enumerate(ARCHIVOS, 1):
    datos = json.loads((D / f"{archivo}.dat").read_text(encoding="utf-8"))
    caps = []
    for c in range(1, max(map(int, datos)) + 1):
        vs = []
        for clave, v in datos[str(c)].items():
            desde, _, hasta = clave.partition("-")
            desde, hasta = int(desde), int(hasta or desde)
            vs += [None] * (hasta - len(vs))
            texto = " ".join(v[0].split())
            assert vs[desde - 1] is None and texto, (archivo, c, clave)
            vs[desde - 1] = texto
            total += 1
            if hasta > desde:
                juntos[f"{b}.{c}.{desde}"] = hasta
        caps.append(vs)
    libros.append(caps)
print(total, "versículos,", len(juntos), "grupos unidos")
salida = Path(__file__).resolve().parent.parent / "datos/nbv.json"
salida.write_text(json.dumps({"id": "nbv", "nombre": "Nueva Biblia Viva", "abrev": "NBV",
                              "libros": libros, "juntos": juntos}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
