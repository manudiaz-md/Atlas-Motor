"""Inspección offline de copias locales. No interpreta ni escribe firmware."""
from __future__ import annotations

import argparse
import hashlib
import json
import os
from pathlib import Path
import stat
import sys

MAX_BYTES = 16 * 1024 * 1024
MAX_RANGOS = 64
EXTENSIONES = {".bin", ".eep", ".eeprom"}


def lectura(ruta: Path) -> bytes:
    if ruta.suffix.lower() not in EXTENSIONES:
        raise ValueError("Solo se admiten .bin, .eep y .eeprom sin comprimir.")
    previo = ruta.lstat()
    if not stat.S_ISREG(previo.st_mode):
        raise ValueError("Se necesita un archivo regular; no se admiten enlaces.")
    flags = os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0) | getattr(os, "O_NONBLOCK", 0) | getattr(os, "O_BINARY", 0)
    fd = os.open(ruta, flags)
    with os.fdopen(fd, "rb") as f:
        antes = os.fstat(f.fileno())
        identidad = lambda s: (s.st_dev, s.st_ino, s.st_size, s.st_mtime_ns, s.st_ctime_ns)
        if not stat.S_ISREG(antes.st_mode) or identidad(previo) != identidad(antes):
            raise ValueError("El archivo cambió antes de la lectura.")
        if not 0 < antes.st_size <= MAX_BYTES:
            raise ValueError("El archivo debe tener entre 1 byte y 16 MiB.")
        datos = f.read(MAX_BYTES + 1)
        if len(datos) != antes.st_size or identidad(antes) != identidad(os.fstat(f.fileno())):
            raise ValueError("El archivo cambió durante la lectura.")
    return datos


def ficha(datos: bytes) -> dict:
    return {"bytes": len(datos), "sha256": hashlib.sha256(datos).hexdigest(),
            "todo_00_o_ff": datos.count(b"\x00") == len(datos) or datos.count(b"\xff") == len(datos),
            "firmware": "No identificado", "compatibilidad": "No verificada",
            "escritura": "No disponible"}


def comparar(a: bytes, b: bytes) -> dict:
    salida = {"primera": ficha(a), "segunda": ficha(b), "identicas": a == b}
    if len(a) != len(b):
        return salida | {"alineadas": False, "mensaje": "Distinto tamaño: no se comparan offsets."}
    rangos, inicio, diferencias, total = [], None, 0, 0
    for i, (x, y) in enumerate(zip(a, b)):
        if x != y:
            diferencias += 1
            if inicio is None:
                inicio = i
        elif inicio is not None:
            if total < MAX_RANGOS:
                rangos.append([inicio, i - 1])
            total += 1
            inicio = None
    if inicio is not None:
        if total < MAX_RANGOS:
            rangos.append([inicio, len(a) - 1])
        total += 1
    return salida | {"alineadas": True, "bytes_distintos": diferencias,
                     "rangos_offsets_inclusivos": rangos, "total_rangos": total,
                     "rangos_truncados": total > MAX_RANGOS,
                     "mensaje": "Igual longitud no implica mismo firmware ni compatibilidad."}


def main() -> int:
    p = argparse.ArgumentParser(description=__doc__, add_help=False)
    p.add_argument("-h", "--ayuda", action="help", help="Muestra esta ayuda.")
    p.add_argument("--version", "--versión", action="version", version="TITÁN (Atlas Motor) 0.6.5 · analizador BIN/EEPROM")
    sub = p.add_subparsers(dest="accion", required=True, title="Operaciones")
    ver = sub.add_parser("inspeccionar", help="Calcula tamaño y SHA-256.")
    ver.add_argument("archivo", type=Path)
    diff = sub.add_parser("comparar", help="Compara dos lecturas del mismo módulo.")
    diff.add_argument("primera", type=Path)
    diff.add_argument("segunda", type=Path)
    sub.add_parser("perfiles", help="Muestra perfiles de trabajo sin datos identificativos.")
    args = p.parse_args()
    try:
        if args.accion == "inspeccionar":
            info = ficha(lectura(args.archivo))
        elif args.accion == "comparar":
            info = comparar(lectura(args.primera), lectura(args.segunda))
        else:
            info = json.loads(Path(__file__).with_name("perfiles.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        print("Error: no se pudo leer un archivo local regular y válido.", file=sys.stderr)
        return 2
    print(json.dumps(info, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
