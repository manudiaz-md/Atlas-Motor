'use strict';
/* Qué sabe hacer cada fichero de BMW: se lee del propio PRG, sin cable y sin abrir Tool32.
   Aquí se decide qué trabajo es una lectura, cuál mueve algo y cuál no se hace nunca. */
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const config = require('./config.cjs');
const { modules } = require('./catalogo-rev6.cjs');

const CABECERA = '@EDIABAS OBJECT',
  CLAVE = 0xf7,
  FICHA = 0x44;

class TrabajoError extends Error {
  constructor(mensaje, status = 422) {
    super(mensaje);
    this.status = status;
  }
}

/* Kilómetros, bastidor, secretos del inmovilizador, airbag disparado y memoria en bruto. */
const PROHIBIDO =
  /(?:^|_)(?:VIN|FG|FGNR|FGSTNR|FAHRGESTELL\w*|ISN|ZCS|GM|SA|KM|KILOMETER\w*|GWSZ|GESAMTWEG\w*|WEGSTRECKE\w*|SEED|KEY|AUTHENT\w*|LOGIN|PASSWOR[TD]|SYNC\w*|WECHSELCODE\w*|RANDOMCODE|EEPROM\w*|RAM|ROM|FLASH\w*|SPEICHER|PHYS|HEX\w*|DATA|TELEGRAMM?|CALID|CVN|ZUENDKREIS\w*|CRASH\w*|FIRE|SPERREN|ENTSPERREN|VERRIEGELN|PRUEFSTEMPEL|AIF|UIF|PROG\w*|DOWNLOAD|SK|SCHL|SCHLUESSEL|SERIENNUMMER|DPRAM|ECEEPR)(?:_|$)|^C_\w+_LESEN$/;
const LEE =
  /^(?:INFO|IDENT\w*|STATUS(?:_\w+)?|FS_(?:LESEN|QUICK|SHADOW|LESEN_\w+)|IS_LESEN|HS_LESEN|\w+_LESEN|LESEN_\w+|READ_\w+|MESSWERT\w*)$/;
const MUEVE = /^(?:STEUERN|START|STOP|TEST|ANSTEUERN|SELBSTTEST|DIAGNOSE_ENDE)(?:_\w+)?$/;
// Lo que se queda grabado tiene su propio botón, con copia y comprobación.
/* Ajustes de taller que INPA también ofrece: puesta a cero del servicio y calibrados tras una
   reparación. Cambian un valor del módulo, así que piden permiso. */
const AJUSTA = new Set([
  'SIA_RESET',
  'RPA_RESET',
  'DDS_RESET',
  'LENKWINKEL_DSC_ABGLEICHEN',
  'DRUCKSENSOR_DSC_ABGLEICHEN',
  'QUERBESCHLEUNIGUNG_DSC_ABGLEICHEN',
  'QUERBESCHLEUNIGUNGSSENSOR_DSC_ABGLEICHEN',
  'ABGLEICH_DSC_SENSOREN',
  'ABGLEICH_LWS_AQ_SENSOREN',
  // En el DSC 5.7 se llaman «test», pero guardan el valor aprendido.
  'TEST_LENKWINKEL',
  'TEST_QUERBESCHLEUNIGUNG',
  'TEST_DREHRATE',
  'TEST_DRUCK',
]);
// Airbag e inmovilizador: solo se leen.
const SOLO_LECTURA = new Set(['airbag', 'ews']);
const GRABA = /SCHREIB|LOESCH|AUFTRAG|WRITE|CODIER|ADAPT|RESET|ABGLEICH|C_[CS]_|PROGRAMM/;

function claseDe(nombre) {
  if (nombre.startsWith('_') || nombre === 'INITIALISIERUNG' || nombre === 'ENDE') return null;
  if (PROHIBIDO.test(nombre)) return 'protegido';
  if (AJUSTA.has(nombre)) return 'ajuste';
  if (LEE.test(nombre)) return 'lectura';
  if (GRABA.test(nombre)) return 'graba';
  if (MUEVE.test(nombre)) return 'actuador';
  return 'sin clasificar';
}

function interpretar(b) {
  if (b.length < 0xa0 || b.subarray(0, 15).toString('latin1') !== CABECERA)
    throw new TrabajoError('No es un fichero de BMW válido.');
  const texto = (desde, largo) =>
    Buffer.from(b.subarray(desde, desde + largo).map((v) => v ^ CLAVE)).toString('latin1');
  const inicio = b.readInt32LE(0x88),
    n = b.readInt32LE(inicio);
  if (n < 1 || n > 4096 || inicio + 4 + n * FICHA > b.length)
    throw new TrabajoError('Lista de trabajos ilegible.');
  const trabajos = new Map();
  for (let i = 0; i < n; i++) {
    const nombre = texto(inicio + 4 + i * FICHA, 0x40)
      .split('\0')[0]
      .toUpperCase();
    trabajos.set(nombre, { trabajo: nombre, texto: [], argumentos: [], resultados: [] });
  }
  const d = b.readInt32LE(0x90);
  if (d > 0 && d + 4 < b.length) {
    let t = null,
      ultimo = null;
    for (const linea of texto(d + 4, b.readInt32LE(d)).split(/\r?\n/)) {
      const k = linea.indexOf(':'),
        etiqueta = linea.slice(0, k),
        valor = linea.slice(k + 1).trim();
      if (etiqueta === 'JOBNAME') t = trabajos.get(valor.toUpperCase()) ?? null;
      else if (!t || !valor) continue;
      else if (etiqueta === 'JOBCOMMENT') t.texto.push(valor);
      else if (etiqueta === 'ARG') t.argumentos.push((ultimo = { nombre: valor, texto: [] }));
      else if (etiqueta === 'RESULT') t.resultados.push((ultimo = { nombre: valor, texto: [] }));
      else if (/^(?:ARG|RESULT)COMMENT$/.test(etiqueta)) ultimo?.texto.push(valor);
      else if (/^(?:ARG|RESULT)TYPE$/.test(etiqueta) && ultimo) ultimo.tipo = valor;
    }
  }
  /* Tablas del fichero: nombres de componentes y su texto, para saber qué se puede pedir. */
  const tablas = [];
  const claro = Buffer.from(b.map((v) => v ^ CLAVE)),
    enClaro = (en) => claro.readInt32LE(en),
    lugar = b.readInt32LE(0x84);
  if (lugar > 0 && lugar + 4 < b.length)
    for (let i = 0, cuantas = Math.min(enClaro(lugar), 256); i < cuantas; i++) {
      const s = lugar + 4 + i * 0x50;
      if (s + 0x50 > b.length) break;
      const columnas = enClaro(s + 0x48),
        filas = enClaro(s + 0x4c);
      if (columnas < 1 || columnas > 64 || filas < 0 || filas > 4096) continue;
      const celdas = [];
      for (let k = enClaro(s + 0x40); celdas.length < columnas * (filas + 1); ) {
        const fin = claro.indexOf(0, k);
        if (k < 0 || fin < 0) break;
        celdas.push(claro.toString('latin1', k, fin));
        k = fin + 1;
      }
      if (celdas.length === columnas * (filas + 1))
        tablas.push({
          nombre: claro.toString('latin1', s, s + 0x40).split('\0')[0],
          filas: Array.from({ length: filas }, (_, f) =>
            Object.fromEntries(
              celdas.slice(0, columnas).map((c, j) => [c, celdas[(f + 1) * columnas + j]]),
            ),
          ),
        });
    }
  const unir = (x) => ({ ...x, texto: x.texto.join(' ') });
  return {
    tablas,
    trabajos: [...trabajos.values()].map((t) => ({
      ...unir(t),
      clase: claseDe(t.trabajo),
      argumentos: t.argumentos.map(unir),
      resultados: t.resultados.map(unir),
    })),
  };
}

const leidos = new Map();
function fichero(sgbd, carpeta = config.bmw.ediabas.ecu) {
  if (!Object.hasOwn(config.sgbd.variantes, sgbd))
    throw new TrabajoError('Ese fichero no está en la lista de TITÁN.', 404);
  const clave = path.join(carpeta, sgbd + '.PRG');
  if (!leidos.has(clave)) {
    let b;
    try {
      b = fs.readFileSync(clave);
    } catch {
      throw new TrabajoError('Falta el fichero de BMW ' + sgbd + '.PRG.', 503);
    }
    if (createHash('sha256').update(b).digest('hex').toUpperCase() !== config.sgbd.variantes[sgbd])
      throw new TrabajoError('El fichero ' + sgbd + '.PRG no es el original. No se ha usado.', 503);
    leidos.set(clave, interpretar(b));
  }
  return leidos.get(clave);
}
const trabajosDe = (sgbd) => fichero(sgbd).trabajos;
/* Las tablas que nombran componentes: son las que un argumento «ORT» o «NAME» puede llevar. */
const componentesDe = (sgbd) =>
  fichero(sgbd).tablas.filter(
    (t) =>
      t.filas.length &&
      ('NAME' in t.filas[0] || /KOMPONENT|STELL|BITS|DIGITAL|ANALOG/i.test(t.nombre)),
  );
function ficherosDe(modulo) {
  if (!Object.hasOwn(modules, modulo)) throw new TrabajoError('Ese módulo no existe.', 404);
  return modules[modulo].variantes.map((v) => v.sgbd);
}

/* Comprueba el pedido y dice de qué clase es. Todo lo que no está claro, se rechaza. */
function comprobar({ modulo, sgbd, trabajo, argumentos = '' }) {
  if (!ficherosDe(modulo).includes(sgbd))
    throw new TrabajoError('El fichero ' + sgbd + ' no es de ese módulo.');
  const t = trabajosDe(sgbd).find((x) => x.trabajo === String(trabajo).toUpperCase());
  if (!t || !t.clase) throw new TrabajoError('Ese trabajo no existe en ' + sgbd + '.', 404);
  if (typeof argumentos !== 'string' || !/^[A-Za-z0-9 ;:+.,_-]{0,192}$/.test(argumentos))
    throw new TrabajoError('Argumentos no válidos.');
  if (t.clase === 'protegido')
    throw new TrabajoError(
      'Ese trabajo toca kilómetros, bastidor, llaves o memoria protegida. TITÁN no lo hace.',
      403,
    );
  if (t.clase === 'graba')
    throw new TrabajoError(
      'Ese trabajo graba en el módulo. Hazlo con su función de TITÁN, que guarda copia antes: borrar averías, adaptaciones o codificar.',
      403,
    );
  if (t.clase !== 'lectura' && SOLO_LECTURA.has(modulo))
    throw new TrabajoError('En el airbag y el inmovilizador TITÁN solo lee.', 403);
  if (t.clase === 'sin clasificar')
    throw new TrabajoError('No está claro si ese trabajo solo lee. TITÁN no lo ejecuta.', 403);
  return { ...t, sgbd, argumentosPedidos: argumentos };
}

module.exports = {
  trabajosDe,
  componentesDe,
  ficherosDe,
  comprobar,
  claseDe,
  interpretar,
  TrabajoError,
};
