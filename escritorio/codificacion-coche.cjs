'use strict';
/* Lee las opciones de un módulo, las explica y las graba cuando el usuario da permiso.
   Usa los ficheros de codificación de BMW (C_*.PRG) y sus fichas DATEN. De cada bloque solo
   cambian los bits de la opción elegida; el resto se devuelve tal como se leyó. */
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { abrirDaten } = require('./daten-ncs.cjs');
const { motivoSinDatos } = require('./lsz-lectura.cjs');
const textos = require('./codificacion-textos.cjs');

const DATOS = 'C:\\NCSEXPER\\DATEN\\E46';
class CodificacionError extends Error {
  constructor(mensaje, status = 422) {
    super(mensaje);
    this.status = status;
  }
}
const rechazar = (m, status) => {
  throw new CodificacionError(m, status);
};
// Kilómetros, calibración y protecciones contra atrapamiento o choque: se ven, no se cambian.
const PROTEGIDA =
  /WEGSTRECKE|KM_ZAEHLER|K_ZAHL|KALIBRIER|EINKLEMM|CRASH|KISI|CODIERUNG_ERFOLGT|DELTA_LIMIT|FEHLERZAEHLER|SCHLUESSEL_NR|FAHRGESTELL|CHECKSUM|PRUEFSTEMPEL|_KOMPL$/;
const entre = (a, b) => (i) => i >= a && i <= b;
/* Qué fichero de BMW lee cada índice de codificación. «ident» es el que pregunta el índice. */
const MODULOS = Object.freeze({
  confort: {
    nombre: 'Cierre, ventanillas y confort',
    ident: 'C_GM5',
    fichas: [
      { familia: 'GM5', sgbd: 'C_GM5', vale: entre('01', '02') },
      { familia: 'GM5', sgbd: 'ZKE5', vale: entre('04', '04') },
      { familia: 'GM5', sgbd: 'ZKE5_S12', vale: entre('05', '06') },
    ],
  },
  luces: {
    nombre: 'Luces',
    ident: 'C_LSZA',
    fichas: [
      {
        familia: 'LSZ',
        sgbd: 'C_LSZ',
        vale: entre('26', '29'),
        soloConsulta:
          'Este módulo de luces lleva una suma de control propia. TITÁN lee sus opciones, pero todavía no las graba.',
      },
      { familia: 'LSZ', sgbd: 'C_LSZA', vale: entre('31', '37') },
    ],
  },
  clima: {
    nombre: 'Climatización',
    ident: 'C_IHK',
    fichas: [
      { familia: 'IHK_E46', sgbd: 'C_IHK', variante: /^IHKA/, vale: entre('01', '17') },
      { familia: 'IHKR_E46', sgbd: 'C_IHK', variante: /^IHKR/, vale: entre('01', '14') },
    ],
  },
  cuadro: {
    nombre: 'Cuadro de instrumentos',
    ident: 'C_KMB46',
    fichas: [
      ['KMB_E46', 'C_KMB46', '02', '06'],
      ['KMB_E46', 'KOMBI46R', '07', '08'],
      ['KMBE46M3', 'C_KMB46', '20', '22'],
      ['KMBE46M3', 'KOMBI46R', '23', '24'],
    ].map(([familia, sgbd, a, b]) => ({
      familia,
      sgbd,
      vale: entre(a, b),
      soloConsulta:
        'Las opciones del cuadro se leen, pero TITÁN todavía no las graba: comparten memoria con la calibración.',
    })),
  },
  aparcamiento: {
    nombre: 'Ayuda al aparcamiento',
    ident: 'C_PDC',
    fichas: [{ familia: 'PDC', sgbd: 'C_PDC', vale: entre('01', '03') }],
  },
});
const CABECERA = 21;
const TROZO_PALABRAS = 32;

/* Bloque binario que piden los trabajos C_*: cabecera de 21 bytes, datos y 03 final. */
function bufer({ palabras, bloques, bloque, direccion, datos }) {
  const b = Buffer.alloc(CABECERA + datos.length + 1);
  b[0] = 1;
  b[1] = palabras ? 2 : 1;
  b[2] = palabras ? 1 : 0;
  b[3] = bloques ? 1 : 0;
  b.writeUInt16LE(datos.length, 13);
  b.writeUInt16LE(palabras ? datos.length / 2 : datos.length, 15);
  b.writeUInt16LE(bloques ? bloque << 8 : direccion, 17);
  datos.copy(b, CABECERA);
  b[b.length - 1] = 3;
  return b;
}
function extraer(respuesta, pedido) {
  const n = pedido.length - CABECERA - 1;
  if (
    respuesta.length !== pedido.length ||
    respuesta[respuesta.length - 1] !== 3 ||
    !respuesta.subarray(13, CABECERA).equals(pedido.subarray(13, CABECERA))
  )
    rechazar('El módulo ha contestado con un bloque que no corresponde. No se ha usado.', 502);
  return Buffer.from(respuesta.subarray(CABECERA, CABECERA + n));
}
const lugarDe = (z) => z.bloque + ':' + z.direccion;
/* Un trabajo por zona. En memoria corrida, solo la zona 0 usa el trabajo de cabecera (C_C). */
function trabajoZona(ficha, zona, datos, grabar) {
  const bloques = ficha.tipo === 'BLOCK',
    cabecera = bloques || (zona.direccion === 0 && ficha.estructura === 'BYTE');
  return {
    job: (cabecera ? 'C_C_' : 'C_S_') + (grabar ? 'AUFTRAG' : 'LESEN'),
    datos: bufer({ bloques, bloque: zona.bloque, direccion: zona.direccion, datos }),
  };
}
function zonasUtiles(ficha) {
  const vistas = new Set();
  return ficha.bloques.filter((z) => {
    const usada = ficha.funciones.some((f) => f.codificable && dentro(f, z));
    if (!z.codificable || !usada || vistas.has(lugarDe(z))) return false;
    vistas.add(lugarDe(z));
    return true;
  });
}
const dentro = (f, z) =>
  f.bloque === z.bloque &&
  f.direccion >= z.direccion &&
  f.direccion + f.longitud <= z.direccion + z.longitud;

/* Valor que tiene ahora cada función, según los bloques leídos. */
function valorDe(f, zonas) {
  const z = zonas.find((x) => dentro(f, x));
  if (!z) return null;
  const i = f.direccion - z.direccion,
    bits = Buffer.from(z.datos.subarray(i, i + f.longitud));
  for (let k = 0; k < bits.length; k++) bits[k] &= f.mascara[k];
  return { bits, opcion: f.opciones.find((o) => o.datos.equals(bits)) ?? null };
}
function explicar(ficha, zonas, soloConsulta) {
  const grupos = new Map();
  for (const f of ficha.funciones.filter((x) => x.codificable)) {
    const v = valorDe(f, zonas);
    if (!v) continue;
    if (!grupos.has(f.clave)) grupos.set(f.clave, []);
    grupos.get(f.clave).push({ f, v });
  }
  return [...grupos].map(([clave, sitios]) => {
    const [tema, titulo, ayuda] = textos.funciones[clave] ?? [],
      ids = new Set(sitios.map(({ v }) => v.opcion?.id ?? null)),
      valor = ids.size === 1 ? [...ids][0] : null,
      posibles = sitios[0].f.opciones
        .map((o) => o.id)
        .filter((id) => sitios.every(({ f }) => f.opciones.some((o) => o.id === id)));
    const editable =
      !soloConsulta &&
      valor !== null &&
      !PROTEGIDA.test(clave) &&
      posibles.length > 1 &&
      posibles.length <= 24;
    return {
      clave,
      tema: tema ?? null,
      titulo: titulo ?? clave,
      ayuda: ayuda ?? '',
      valor,
      valorTexto:
        valor === null
          ? 'Valor propio (' + sitios.map(({ v }) => v.bits.toString('hex')).join(', ') + ')'
          : textos.nombreValor(valor),
      editable,
      opciones: editable ? posibles.map((id) => ({ id, nombre: textos.nombreValor(id) })) : [],
    };
  });
}
/* Pone una opción en los bloques: toca solo los bits de su máscara. */
function aplicar(ficha, zonas, clave, id) {
  for (const f of ficha.funciones.filter((x) => x.codificable && x.clave === clave)) {
    const z = zonas.find((x) => dentro(f, x)),
      opcion = f.opciones.find((o) => o.id === id);
    if (!z || !opcion) rechazar('Valor no disponible para ' + clave + '.');
    const i = f.direccion - z.direccion;
    for (let k = 0; k < f.longitud; k++)
      z.datos[i + k] = (z.datos[i + k] & ~f.mascara[k]) | opcion.datos[k];
  }
}
const copiarZonas = (zonas) => zonas.map((z) => ({ ...z, datos: Buffer.from(z.datos) }));
const enTexto = (zonas) =>
  zonas.map(({ bloque, direccion, datos }) => ({
    bloque,
    direccion,
    datos: datos.toString('hex').toUpperCase(),
  }));

function crearCodificacionCoche({
  store,
  datos = DATOS,
  run = require('./ediabas-rev6.cjs').runCodificacion,
  runGrupo = require('./ediabas-rev6.cjs').runGrupo,
}) {
  let daten = null;
  const lecturas = new Map(),
    planes = new Map();
  let ocupado = false;

  function abrir() {
    try {
      daten ??= abrirDaten(datos);
    } catch {
      rechazar('No están los datos de BMW del E46 (' + path.normalize(datos) + ').', 503);
    }
    return daten;
  }
  async function enExclusiva(fn) {
    if (ocupado) rechazar('Hay otra lectura o grabación en curso.', 409);
    ocupado = true;
    try {
      return await fn();
    } finally {
      ocupado = false;
    }
  }
  const moduloValido = (id) => {
    if (typeof id !== 'string' || !Object.hasOwn(MODULOS, id))
      rechazar('Ese módulo no se codifica desde TITÁN.', 404);
    return MODULOS[id];
  };
  /* Devuelve los trabajos hechos, o dice por qué no se pudo. */
  async function pedir(sgbd, trabajos, opciones) {
    const r = await run(sgbd, trabajos, opciones);
    const fallo = r.exit === 0 ? r.trabajos.find((t) => t.estado !== 'OKAY') : null;
    const motivo = motivoSinDatos(
      fallo?.error ? { exit: 6, error: fallo.error } : r.exit === 0 ? {} : r,
    );
    if (motivo) rechazar(motivo, 502);
    if (r.exit === 7) rechazar('Un fichero de BMW no es el original. No se ha usado.', 503);
    if (r.exit !== 0 || fallo || r.trabajos.length !== trabajos.length)
      rechazar(
        'El módulo no completó la operación (' +
          (fallo ? fallo.estado + (fallo.error ? ' ' + fallo.error : '') : r.exit) +
          ').',
        502,
      );
    return r.trabajos;
  }
  function identidadDe(campos) {
    if (!/^\d{7,11}$/.test(campos.ID_BMW_NR ?? ''))
      rechazar('El módulo no ha dado su referencia BMW.', 502);
    return campos;
  }
  const indiceDe = (campos) => {
    const m = /^0*([0-9A-F]{1,2})$/i.exec(campos.ID_COD_INDEX ?? '');
    if (!m) rechazar('El módulo no ha dado su índice de codificación.', 502);
    return m[1].toUpperCase().padStart(2, '0');
  };
  async function elegirFicha(id) {
    const m = moduloValido(id);
    abrir();
    const [t] = await pedir(m.ident, [{ job: 'IDENT' }]);
    const identidad = identidadDe(t.campos),
      indice = indiceDe(identidad);
    let posibles = m.fichas.filter((f) => f.vale(indice));
    if (posibles.some((f) => f.variante)) {
      // El climatizador manual y el automático comparten índices: lo aclara su variante.
      const g = await runGrupo(id, 'identificar');
      const motivo = motivoSinDatos(g);
      if (motivo) rechazar(motivo, 502);
      posibles = posibles.filter((f) => f.variante.test(g.resolvedVariant ?? ''));
    }
    const ficha = posibles.length === 1 ? daten.ficha(posibles[0].familia, indice) : null;
    if (!ficha)
      rechazar('No hay ficha de BMW para este módulo (índice de codificación ' + indice + ').');
    return { ...posibles[0], ficha, identidad };
  }
  const leerZonas = (ficha, zonas) =>
    zonas.map((z) => trabajoZona(ficha, z, Buffer.alloc(z.longitud), false));
  /* El cuadro guarda palabras de 16 bits. Cada lectura se parte en trozos cortos. */
  function trozosCuadro(zonas, porPalabra) {
    return zonas.flatMap((z) => {
      const partes = [];
      for (let i = 0; i < z.longitud; i += TROZO_PALABRAS) {
        const n = Math.min(TROZO_PALABRAS, z.longitud - i),
          direccion = z.direccion + i;
        partes.push({
          zona: z,
          i,
          n,
          job: 'C_S_LESEN',
          datos: bufer({
            palabras: true,
            direccion: porPalabra ? direccion / 2 : direccion,
            datos: Buffer.alloc(n + (n % 2)),
          }),
        });
      }
      return partes;
    });
  }
  /* Dos constantes del cuadro se guardan junto a su complemento: así se sabe que se ha leído
     la dirección correcta y no otra zona de la memoria. */
  function cuadroCuadra(ficha, zonas) {
    const una = (clave) => {
      const f = ficha.funciones.find((x) => x.clave === clave);
      return f ? valorDe(f, zonas) : null;
    };
    return ['K_ZAHL_TACHO', 'K_ZAHL_WEG'].every((clave) => {
      const a = una(clave),
        b = una(clave + '_KOMPL');
      return a && b && a.bits.every((x, i) => (x ^ b.bits[i]) === 0xff);
    });
  }
  async function leerCuadro(sgbd, ficha, utiles) {
    for (const porPalabra of [true, false]) {
      const partes = trozosCuadro(utiles, porPalabra);
      const [ident, ...r] = await pedir(sgbd, [
        { job: 'IDENT' },
        ...partes.map(({ job, datos: d }) => ({ job, datos: d })),
      ]);
      const zonas = utiles.map((z) => ({ ...z, datos: Buffer.alloc(z.longitud) }));
      partes.forEach((p, k) =>
        extraer(r[k].datos, p.datos).copy(zonas[utiles.indexOf(p.zona)].datos, p.i, 0, p.n),
      );
      if (cuadroCuadra(ficha, zonas)) return { ident, zonas };
    }
    return rechazar(
      'La memoria del cuadro no coincide con su ficha de BMW. No se interpreta.',
      502,
    );
  }
  async function leerModulo(id, elegida) {
    const { sgbd, ficha, identidad, familia, soloConsulta } = elegida ?? (await elegirFicha(id));
    const utiles = zonasUtiles(ficha);
    let ident, zonas;
    if (ficha.estructura === 'WORDMSB') ({ ident, zonas } = await leerCuadro(sgbd, ficha, utiles));
    else {
      const pedidos = leerZonas(ficha, utiles);
      const [i, ...r] = await pedir(sgbd, [{ job: 'IDENT' }, ...pedidos]);
      ident = i;
      zonas = utiles.map((z, k) => ({ ...z, datos: extraer(r[k].datos, pedidos[k].datos) }));
    }
    if (!mismoModulo(identidadDe(ident.campos), identidad))
      rechazar('El módulo ha cambiado durante la lectura. Repítela.', 502);
    const l = {
      id: randomUUID(),
      modulo: id,
      fecha: new Date().toISOString(),
      sgbd,
      familia,
      ficha,
      identidad,
      soloConsulta: soloConsulta ?? null,
      zonas,
      copia: guardar(id, ficha, identidad, zonas),
    };
    lecturas.set(id, l);
    return l;
  }
  const CLAVES_IDENTIDAD = ['ID_BMW_NR', 'ID_HW_NR', 'ID_COD_INDEX', 'ID_DIAG_INDEX', 'ID_SW_NR'];
  const mismoModulo = (a, b) => CLAVES_IDENTIDAD.every((k) => a?.[k] === b?.[k]);
  /* Una copia por contenido distinto: leer dos veces lo mismo no llena la carpeta. */
  function guardar(modulo, ficha, identidad, zonas) {
    const bloques = enTexto(zonas),
      ultima = store.codificacionesGuardadas(modulo)[0];
    if (
      ultima &&
      mismoModulo(ultima.identidad, identidad) &&
      JSON.stringify(ultima.bloques) === JSON.stringify(bloques)
    )
      return ultima.archivo;
    return store.guardarCodificacion({ modulo, ficha: ficha.archivo, identidad, bloques }).archivo;
  }
  function publica(l) {
    return {
      lectura: l.id,
      modulo: { id: l.modulo, nombre: MODULOS[l.modulo].nombre },
      fecha: l.fecha,
      referencia: l.identidad.ID_BMW_NR,
      ficha: l.ficha.archivo,
      soloConsulta: l.soloConsulta,
      copia: l.copia,
      copias: copias(l.modulo).filter((c) => c.archivo !== l.copia),
      funciones: explicar(l.ficha, l.zonas, l.soloConsulta),
    };
  }
  function copias(modulo) {
    moduloValido(modulo);
    return store.codificacionesGuardadas(modulo).map(({ archivo, fecha, identidad }) => ({
      archivo,
      fecha,
      referencia: identidad.ID_BMW_NR,
    }));
  }
  const leer = ({ modulo }) => enExclusiva(async () => publica(await leerModulo(modulo)));

  /* Qué cambia de una lectura a otra, dicho con el nombre de cada opción. */
  function diferencias(l, zonas) {
    const antes = new Map(explicar(l.ficha, l.zonas, null).map((f) => [f.clave, f]));
    return explicar(l.ficha, zonas, null)
      .filter((f) => f.valorTexto !== antes.get(f.clave).valorTexto)
      .map((f) => ({
        clave: f.clave,
        titulo: f.titulo,
        antesTexto: antes.get(f.clave).valorTexto,
        despuesTexto: f.valorTexto,
      }));
  }
  function crearPlan(l, zonas, pedidas) {
    const cambios = diferencias(l, zonas),
      bloques = zonas.filter((z, i) => !z.datos.equals(l.zonas[i].datos));
    if (!bloques.length) rechazar('El módulo ya está así: no hay nada que grabar.');
    const plan = {
      id: randomUUID(),
      lectura: l,
      zonas,
      bloques,
      cambios,
      arrastrados: pedidas ? cambios.filter((c) => !pedidas.has(c.clave)) : [],
    };
    // Solo vale el último plan de cada módulo.
    for (const [k, p] of planes) if (p.lectura.modulo === l.modulo) planes.delete(k);
    planes.set(plan.id, plan);
    return {
      plan: plan.id,
      modulo: { id: l.modulo, nombre: MODULOS[l.modulo].nombre },
      cambios,
      tambienCambia: plan.arrastrados.map((c) => c.titulo),
      copia: l.copia,
    };
  }
  function lecturaVigente(modulo, id) {
    moduloValido(modulo);
    const l = lecturas.get(modulo);
    if (!l || (id !== undefined && l.id !== id))
      rechazar('Lee otra vez el módulo antes de cambiar nada.', 409);
    if (l.soloConsulta) rechazar(l.soloConsulta);
    return l;
  }
  function preparar({ modulo, lectura, cambios }) {
    const l = lecturaVigente(modulo, lectura);
    if (!Array.isArray(cambios) || !cambios.length || cambios.length > 40)
      rechazar('Elige al menos un cambio.');
    const funciones = explicar(l.ficha, l.zonas, null),
      zonas = copiarZonas(l.zonas),
      pedidas = new Set();
    for (const { clave, valor } of cambios) {
      const f = funciones.find((x) => x.clave === clave);
      if (!f?.editable || pedidas.has(clave)) rechazar('Opción no disponible: ' + String(clave));
      if (!f.opciones.some((o) => o.id === valor))
        rechazar('Valor no disponible para ' + f.titulo + '.');
      pedidas.add(clave);
      aplicar(l.ficha, zonas, clave, valor);
    }
    const finales = new Map(explicar(l.ficha, zonas, null).map((f) => [f.clave, f.valor]));
    if (cambios.some(({ clave, valor }) => finales.get(clave) !== valor))
      rechazar('Dos de los cambios elegidos se contradicen. Hazlos por separado.');
    const plan = crearPlan(l, zonas, pedidas);
    const protegida = planes.get(plan.plan).arrastrados.find((c) => PROTEGIDA.test(c.clave));
    if (protegida) {
      planes.delete(plan.plan);
      rechazar('Ese cambio alteraría ' + protegida.titulo + ', que está protegido.');
    }
    return plan;
  }
  /* Volver a una copia: mismos bloques y mismo módulo físico, byte por byte. */
  function prepararCopia({ modulo, copia }) {
    const l = lecturaVigente(modulo),
      c = store.codificacionesGuardadas(modulo).find((x) => x.archivo === copia);
    if (!c) rechazar('Esa copia no existe o está dañada.', 404);
    if (c.ficha !== l.ficha.archivo || !mismoModulo(c.identidad, l.identidad))
      rechazar('Esa copia es de otro módulo. No se puede grabar en este.');
    const zonas = copiarZonas(l.zonas);
    for (const z of zonas) {
      const b = c.bloques.find((x) => x.bloque === z.bloque && x.direccion === z.direccion);
      const d = Buffer.from(b?.datos ?? '', 'hex');
      if (d.length !== z.longitud) rechazar('La copia no tiene todos los bloques del módulo.');
      z.datos = d;
    }
    return crearPlan(l, zonas, null);
  }
  /* Comprueba que nada ha cambiado desde la lectura, graba, vuelve a leer y dice cómo queda. */
  const grabar = ({ plan: id, confirmado }) =>
    enExclusiva(async () => {
      const plan = planes.get(id);
      if (!plan) rechazar('Prepara otra vez el cambio.', 409);
      if (confirmado !== true) rechazar('Falta tu permiso para grabar.');
      planes.delete(id);
      const { lectura: l, bloques } = plan;
      store.leerCodificacion(l.copia);
      const pedidos = leerZonas(l.ficha, bloques);
      const [ident, ...ahora] = await pedir(l.sgbd, [{ job: 'IDENT' }, ...pedidos]);
      const originales = bloques.map((z) => l.zonas.find((x) => lugarDe(x) === lugarDe(z)));
      if (
        !mismoModulo(ident.campos, l.identidad) ||
        originales.some((z, k) => !extraer(ahora[k].datos, pedidos[k].datos).equals(z.datos))
      )
        rechazar(
          'El módulo no está como cuando se leyó. Léelo otra vez. No se ha grabado nada.',
          409,
        );
      const audit = { trabajo: 'codificar', modulo: l.modulo, variante: l.ficha.archivo };
      store.registrar({ fecha: new Date().toISOString(), ...audit, resultado: 'inicio' });
      let fallo = null;
      try {
        await pedir(
          l.sgbd,
          bloques.map((z) => trabajoZona(l.ficha, z, z.datos, true)),
          { grabar: true },
        );
      } catch (e) {
        fallo = e.message;
      }
      let despues;
      try {
        despues = await leerModulo(l.modulo, l);
      } catch (e) {
        lecturas.delete(l.modulo);
        store.registrar({
          fecha: new Date().toISOString(),
          ...audit,
          resultado: 'sin comprobar',
          archivo: l.copia,
        });
        rechazar(
          (fallo ? 'La grabación falló: ' + fallo : 'Se ha grabado') +
            ' No se ha podido volver a leer el módulo (' +
            e.message +
            ') Léelo de nuevo antes de usar el coche. La copia anterior está guardada.',
          502,
        );
      }
      const valores = new Map(
        explicar(l.ficha, despues.zonas, null).map((f) => [f.clave, f.valorTexto]),
      );
      const exacto = plan.zonas.every((z, i) => z.datos.equals(despues.zonas[i].datos));
      store.registrar({
        fecha: new Date().toISOString(),
        ...audit,
        resultado: exacto ? 'grabado y comprobado' : 'grabado con diferencias',
        archivo: l.copia,
      });
      return {
        grabado: exacto,
        fallo,
        cambios: plan.cambios.map((c) => ({
          ...c,
          ahoraTexto: valores.get(c.clave),
          hecho: valores.get(c.clave) === c.despuesTexto,
        })),
        copiaAnterior: l.copia,
        lectura: publica(despues),
      };
    });
  return {
    modulos: () => Object.entries(MODULOS).map(([id, { nombre }]) => ({ id, nombre })),
    leer,
    copias,
    preparar,
    prepararCopia,
    grabar,
  };
}
module.exports = { crearCodificacionCoche, CodificacionError, MODULOS, bufer, extraer };
