'use strict';
/* Sesión completa con un coche fingido: nada llega al cable. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { crearSesionCompleta } = require('../escritorio/sesion-completa.cjs');

const accion = (id) => ({ id });
const LECTURAS = ['identificar', 'leer-averias'].map(accion);
const catalogo = [
  { id: 'motor', nombre: 'Motor', acciones: LECTURAS },
  { id: 'confort', nombre: 'Confort', acciones: LECTURAS },
  { id: 'ews', nombre: 'Inmovilizador', acciones: LECTURAS },
];
function coche(t, { falla = {}, variante = 'MS430DS0', codifica, mapa } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'titan-sesion-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const pedidos = [];
  const sesion = crearSesionCompleta({
    root,
    catalogo,
    ejecutar: async (s) => {
      pedidos.push(s.modulo + ' ' + s.accion);
      if (falla[s.modulo]) throw Error(falla[s.modulo]);
      return {
        ...s,
        variante: s.modulo === 'motor' ? variante : 'ZKE5',
        identidad: { ID_BMW_NR: '7500255' },
        averias: s.modulo === 'motor' ? [{ codigo: '8', texto: 'Luftmassenmesser' }] : [],
        copia: { sha256: 'a'.repeat(64) },
      };
    },
    informes: {
      vehiculo: () => ({ html: 'a.html', pdf: 'a.pdf' }),
      leer: (n) => Buffer.from(n),
    },
    codificacion: {
      modulos: () => [
        { id: 'confort', nombre: 'Confort' },
        { id: 'aparcamiento', nombre: 'Aparcamiento' },
      ],
      leer: async ({ modulo }) => {
        pedidos.push('codificacion ' + modulo);
        if (codifica) return codifica(modulo, sesion);
        if (modulo === 'aparcamiento') throw Error('El módulo no responde.');
        return {
          referencia: '6901234',
          ficha: 'GM5.C04',
          copia: 'c.json',
          funciones: [
            { clave: 'LUZ', titulo: 'Luz', valorTexto: 'Sí' },
            { clave: 'FAHRGESTELL_NR', titulo: 'Bastidor', valorTexto: 'SECRETO' },
          ],
        };
      },
    },
    mapas: {
      leerCoche: async (p) => {
        pedidos.push('mapa ' + p.familia + ' ' + p.completo);
        if (mapa) await mapa(p, sesion);
        return { ...p, sesion: 'S1', version: '430069', sha256: 'b'.repeat(64) };
      },
      progreso: () => ({ activa: true, porcentaje: 40, quedan: 60 }),
      cancelar: () => pedidos.push('mapa cancelado'),
      nube: { sincronizar: async () => {} },
    },
  });
  const guardado = (r) =>
    JSON.parse(fs.readFileSync(path.join(root, r.carpeta, 'sesion completa.json'), 'utf8'));
  return { root, sesion, pedidos, guardado };
}
const estados = (r) => r.pasos.map((p) => p.estado);

test('lee módulos, codificación y mapa, sigue si uno falla y lo guarda todo sin bastidor', async (t) => {
  const { root, sesion, pedidos, guardado } = coche(t, { falla: { ews: 'El módulo no responde.' } });
  const r = await sesion.iniciar({ coche: ' 330 ' });
  assert.equal(r.error, null);
  assert.deepEqual(estados(r), ['con avisos', 'con avisos', 'hecho', 'hecho']);
  assert.equal(r.pasos[0].texto, '2 de 3 módulos · 1 avería');
  assert.ok(pedidos.every((p) => !/borrar|grabar|adaptar/.test(p)));
  assert.deepEqual(fs.readdirSync(path.join(root, r.carpeta)).sort(), [
    'informe.html',
    'informe.pdf',
    'sesion completa.json',
  ]);
  const g = guardado(r);
  assert.equal(g.coche, '330');
  assert.equal(g.modulos.length, 3);
  assert.equal(g.codificacion[0].opciones[0].valor, 'Sí');
  assert.equal(g.mapa.familia, 'MS43');
  assert.doesNotMatch(JSON.stringify(g), /SECRETO|FAHRGESTELL/);
  // Repetirla crea otra carpeta: no pisa la anterior.
  assert.notEqual((await sesion.iniciar({ mapa: 'no' })).carpeta, r.carpeta);
});
test('sin cable no insiste con los demás módulos ni crea carpeta', async (t) => {
  const falla = { motor: 'No se detecta el cable.' };
  const { root, sesion, pedidos } = coche(t, { falla });
  const r = await sesion.iniciar();
  assert.equal(r.error, 'No se detecta el cable.');
  assert.deepEqual(pedidos, ['motor identificar']);
  assert.equal(fs.existsSync(path.join(root, 'Sesiones')), false);
  assert.equal(r.activa, false);
});
test('si el cable se suelta a mitad, guarda lo leído y no sigue', async (t) => {
  const { sesion, pedidos, guardado } = coche(t, { falla: { confort: 'No se detecta el cable.' } });
  const r = await sesion.iniciar();
  assert.deepEqual(estados(r), ['con avisos', 'no hecho', 'no hecho', 'hecho']);
  assert.ok(!pedidos.some((p) => /ews|codificacion|mapa/.test(p)));
  assert.equal(guardado(r).modulos[0].averias.length, 1);
});
test('ningún módulo contesta: pide el contacto', async (t) => {
  const no = 'El módulo no responde.';
  const { sesion } = coche(t, { falla: { motor: no, confort: no, ews: no } });
  assert.match((await sesion.iniciar()).error, /Pon el contacto/);
});
test('el mapa solo se lee en MS42 o MS43 y, si la lectura entera se corta, salva los mapas', async (t) => {
  const otra = coche(t, { variante: 'BMS46DS0' });
  assert.equal((await otra.sesion.iniciar()).pasos[2].estado, 'no hecho');
  assert.ok(!otra.pedidos.some((p) => p.startsWith('mapa')));

  const corta = coche(t, {
    variante: 'MS420DS0',
    mapa: async ({ completo }) => {
      if (completo) throw Error('Se ha cortado la comunicación.');
    },
  });
  const r = await corta.sesion.iniciar();
  assert.deepEqual(
    corta.pedidos.filter((p) => p.startsWith('mapa')),
    ['mapa MS42 true', 'mapa MS42 false'],
  );
  assert.equal(r.pasos[2].estado, 'con avisos');
  assert.equal(r.mapa.completo, false);
});
test('cancelar para en el siguiente paso, no reintenta el mapa y guarda lo leído', async (t) => {
  const antes = coche(t, {
    codifica: (_, s) => {
      s.cancelar();
      throw Error('x');
    },
  });
  const r = await antes.sesion.iniciar();
  assert.deepEqual(estados(r), ['hecho', 'no hecho', 'no hecho', 'hecho']);
  assert.equal(antes.guardado(r).cancelada, true);

  const enMapa = coche(t, {
    mapa: async (_, s) => {
      assert.equal(s.progreso().pasos[2].porcentaje, 40);
      assert.throws(() => s.iniciar(), /en marcha/);
      s.cancelar();
      throw Error('Lectura cancelada.');
    },
  });
  const m = await enMapa.sesion.iniciar();
  assert.equal(enMapa.pedidos.filter((p) => p === 'mapa MS43 true').length, 1);
  assert.ok(!enMapa.pedidos.includes('mapa MS43 false'));
  assert.equal(m.pasos[2].texto, 'Lectura cancelada.');
  assert.throws(() => enMapa.sesion.iniciar({ mapa: 'borrar' }), /Elige/);
});
