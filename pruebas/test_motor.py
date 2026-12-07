from pathlib import Path
import hashlib
import json
import os
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

from motor import MAX_RANGOS, comparar, ficha, lectura

ROOT = Path(__file__).resolve().parents[1]

class MotorTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)

    def cli(self, *args):
        return subprocess.run([sys.executable, str(ROOT / "herramientas" / "motor.py"), *map(str, args)],
                              capture_output=True, text=True, encoding="utf-8", check=False)

    def test_hash_no_identifica(self):
        datos = bytes(range(100))
        f = ficha(datos)
        self.assertEqual(f["sha256"], hashlib.sha256(datos).hexdigest())
        self.assertEqual(f["firmware"], "No identificado")

    def test_igual_y_extremos(self):
        self.assertTrue(comparar(b"abc", b"abc")["identicas"])
        self.assertEqual(comparar(b"abcdef", b"xxcdex")["rangos_offsets_inclusivos"], [[0, 1], [5, 5]])

    def test_distinto_tamano(self):
        r = comparar(b"abc", b"abcd")
        self.assertFalse(r["alineadas"])
        self.assertNotIn("rangos_offsets_inclusivos", r)

    def test_limite_rangos(self):
        r = comparar(b"\x01\x00" * 100, b"\x00" * 200)
        self.assertEqual(r["total_rangos"], 100)
        self.assertEqual(len(r["rangos_offsets_inclusivos"]), MAX_RANGOS)
        self.assertTrue(r["rangos_truncados"])

    def test_patrones_constantes(self):
        self.assertTrue(ficha(b"\x00" * 5)["todo_00_o_ff"])
        self.assertTrue(ficha(b"\xff" * 5)["todo_00_o_ff"])
        self.assertFalse(ficha(b"\x00\xff")["todo_00_o_ff"])

    def test_rechazo_archivos(self):
        invalidos = {"vacio.bin":b"", "malo.zip":b"abc", "grande.bin":b"1234"}
        with patch("motor.MAX_BYTES", 3):
            for nombre, datos in invalidos.items():
                with self.subTest(nombre=nombre):
                    ruta = self.root / nombre
                    ruta.write_bytes(datos)
                    with self.assertRaises(ValueError):
                        lectura(ruta)

    def test_no_sigue_enlaces(self):
        origen = self.root / "origen.bin"
        origen.write_bytes(b"abc")
        enlace = self.root / "enlace.bin"
        try:
            enlace.symlink_to(origen)
        except (OSError, NotImplementedError):
            self.skipTest("Enlaces no habilitados en este equipo")
        with self.assertRaises(ValueError):
            lectura(enlace)

    @unittest.skipUnless(hasattr(os, "mkfifo"), "FIFO no disponible")
    def test_rechaza_dispositivos_y_fifos(self):
        fifo = self.root / "tuberia.bin"
        os.mkfifo(fifo)
        with self.assertRaises(ValueError):
            lectura(fifo)

    def test_cli_bin_eeprom_no_escribe(self):
        a,b = (self.root / x for x in ("a.bin","b.eep"))
        a.write_bytes(bytes(range(128)))
        b.write_bytes(bytes(range(127)) + b"\x01")
        anterior = [x.read_bytes() for x in (a,b)]
        p = self.cli("comparar", a, b)
        self.assertEqual(p.returncode, 0, p.stderr)
        self.assertEqual(json.loads(p.stdout)["bytes_distintos"], 1)
        self.assertEqual([x.read_bytes() for x in (a,b)], anterior)
        self.assertEqual(sorted(x.name for x in self.root.iterdir()), ["a.bin", "b.eep"])

    def test_cli_perfiles_y_rechaza_escritura(self):
        p = self.cli("perfiles")
        self.assertEqual(p.returncode, 0, p.stderr)
        self.assertEqual(len(json.loads(p.stdout)), 2)
        self.assertNotEqual(self.cli("escribir", "a.bin").returncode, 0)

if __name__ == "__main__":
    unittest.main()
