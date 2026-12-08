"""Genera un ZIP Windows desde la lista explícita de distribución."""
import argparse
import json
import re
import zipfile
from pathlib import Path

RE = re.compile(r"^[\w .()-]+$", re.UNICODE)


def permitted(rel):
    return not any(
        p.startswith(".") or p.lower() in {"node_modules", "__pycache__"} or not RE.fullmatch(p)
        for p in rel.parts
    )


def package(root, destination):
    root = root.resolve(strict=True)
    spec = json.loads((root / "escritorio/distribucion.json").read_text(encoding="utf-8"))
    files = set()
    for p in root.iterdir():
        if p.is_file() and (p.suffix.lower() in spec["raiz"]["extensiones"] or p.name in spec["raiz"]["archivos"]):
            files.add(p.relative_to(root))
    for group, ext in spec["carpetas"].items():
        folder = root / group
        for p in folder.rglob("*"):
            rel = p.relative_to(root)
            if permitted(rel) and p.is_file() and p.suffix.lower() in ext:
                files.add(rel)
    files.update(Path(name) for name in spec["archivos"])
    required = {Path(p) for p in ("Instalar TITAN.cmd", "TITÁN.html", "Performance.html", *spec["archivos"])}
    if not required <= files:
        raise ValueError("Faltan archivos de instalación.")
    # No timestamps from the checkout, platform flags or zlib version affect the bytes.
    with zipfile.ZipFile(destination, "w", zipfile.ZIP_STORED) as z:
        for rel in sorted(files, key=lambda x: x.as_posix().encode("utf-8")):
            p = root / rel
            if not permitted(rel) or not p.is_file() or any((root / a).is_symlink() for a in [rel, *rel.parents]):
                raise ValueError(f"No se admite en la distribución: {rel}")
            data = p.read_bytes()
            suffix = p.suffix.lower()
            if suffix in {".ps1", ".cmd", ".js", ".cjs", ".md", ".txt", ".json", ".html", ".svg", ".trc", ".csv"}:
                data = data.replace(b"\r\n", b"\n")
                if suffix in {".ps1", ".cmd"}:
                    data = data.replace(b"\n", b"\r\n")
            info = zipfile.ZipInfo("TITAN Windows/" + rel.as_posix(), date_time=(2020, 1, 1, 0, 0, 0))
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            z.writestr(info, data)
    with zipfile.ZipFile(destination) as z:
        if z.testzip() is not None or any(not permitted(Path(n)) for n in z.namelist()):
            raise ValueError("No se pudo verificar el ZIP final.")
    return len(files)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("destino", type=Path)
    cli.add_argument("--raiz", type=Path, default=Path(__file__).resolve().parents[1])
    opts = cli.parse_args()
    print(f"ZIP verificado: {package(opts.raiz, opts.destino)} archivos")
