import importlib.util
import shutil
import os
import tempfile
import unittest
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("paquete", ROOT / "herramientas/preparar-zip.py")
pkg = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pkg)


class DistribucionTest(unittest.TestCase):
    def test_excluye_metadatos_dependencias_binarios_y_pruebas(self):
        with tempfile.TemporaryDirectory() as d:
            base = Path(d)
            source = base / "fuente"
            shutil.copytree(ROOT, source, ignore=shutil.ignore_patterns(".git", "__pycache__", "node_modules"))
            for rel in (".git/token.txt", "node_modules/mod.js", "docs/.git/a.md",
                        "ejemplos/node_modules/dato.json", "ejemplos/MS430DS0.PRG",
                        "media/tune.bin", "escritorio/otro.exe"):
                p = source / rel
                p.parent.mkdir(parents=True, exist_ok=True)
                p.write_text("valor ficticio")
            out = base / "paquete.zip"
            self.assertGreater(pkg.package(source, out), 10)
            with zipfile.ZipFile(out) as z:
                self.assertIsNone(z.testzip())
                names = z.namelist()
                self.assertIn("TITAN Windows/Instalar TITAN.cmd", names)
                self.assertIn("TITAN Windows/TITÁN.html", names)
                self.assertIn("TITAN Windows/escritorio/distribucion.json", names)
                self.assertFalse(any(".git/" in x or "node_modules/" in x or "/pruebas/" in x for x in names))
                self.assertFalse(any(x.lower().endswith((".exe", ".prg", ".bin")) for x in names))


    def test_hash_reproducible_con_fechas_y_saltos_de_linea_distintos(self):
        with tempfile.TemporaryDirectory() as d:
            base = Path(d)
            source = base / "fuente"
            shutil.copytree(ROOT, source, ignore=shutil.ignore_patterns(".git", "__pycache__", "node_modules"))
            a, b = base / "a.zip", base / "b.zip"
            pkg.package(source, a)
            for rel in ("TITÁN.html", "escritorio/instalar.ps1", "docs/IDENTIFICACION-LOCAL-MS43.md"):
                p = source / rel
                p.write_bytes(p.read_bytes().replace(b"\r\n", b"\n").replace(b"\n", b"\r\n"))
                os.utime(p, (1800000000, 1800000000))
            pkg.package(source, b)
            self.assertEqual(a.read_bytes(), b.read_bytes())
