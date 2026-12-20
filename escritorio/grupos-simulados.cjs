'use strict';
const { sgbd } = require('./config.cjs');

const grupos = Object.freeze({
  luces: Object.freeze({ nombre: 'd_00d0', variantes: Object.freeze(['LSZ', 'LSZ_2']) }),
  confort: Object.freeze({ nombre: 'd_zke_gm', variantes: Object.freeze(['ZKE5', 'ZKE5_S12']) }),
});
const muestras = Object.freeze({
  LSZ: Object.freeze({ pieza: '0001001', indice: '01', software: '17', semana: '24', ano: '2001' }),
  LSZ_2: Object.freeze({
    pieza: '0001002',
    indice: '02',
    software: '18',
    semana: '15',
    ano: '2002',
  }),
  ZKE5: Object.freeze({
    pieza: '0002001',
    indice: '01',
    equipo: 'ZKE5_LOW_LIN',
    software: '32',
    semana: '37',
    ano: '2001',
  }),
  ZKE5_S12: Object.freeze({
    pieza: '0002002',
    indice: '12',
    equipo: 'ZKE5_HIGH',
    software: '33',
    semana: '43',
    ano: '2002',
  }),
});
const esGrupoSimulado = (id) => Object.hasOwn(grupos, id);

function crearResolutorSimulado(elecciones = { d_00d0: 'LSZ', d_zke_gm: 'ZKE5' }) {
  // Contrato interno: el grupo llega como nombre, nunca como ruta de archivo.
  // Los únicos datos leídos son los ejemplos en memoria; no llama a EDIABAS.
  const eleccionesFijas = { ...elecciones };
  return async (grupo) => {
    if (!Object.values(grupos).some((g) => g.nombre === grupo)) return null;
    const variante = Object.hasOwn(eleccionesFijas, grupo) ? eleccionesFijas[grupo] : null;
    return Object.hasOwn(muestras, variante)
      ? { variante, huella: sgbd.variantes[variante], origen: 'sintetico' }
      : null;
  };
}

async function leerGrupoSimulado({ modulo, accion, modo, resolver, varianteAnterior }) {
  if (modo !== 'demo' || !esGrupoSimulado(modulo?.id)) return null;
  if (!['identificar', 'leer-averias'].includes(accion)) return null;
  const g = grupos[modulo.id],
    archivo = g.nombre + '.grp';
  if (
    !sgbd.grupos[archivo] ||
    modulo.grupo?.archivo !== archivo ||
    modulo.grupo?.sha256 !== sgbd.grupos[archivo]
  )
    return null;
  const resuelta = await resolver(g.nombre);
  const variante = resuelta?.variante;
  if (
    resuelta?.origen !== 'sintetico' ||
    !g.variantes.includes(variante) ||
    !Object.hasOwn(sgbd.variantes, variante) ||
    resuelta.huella !== sgbd.variantes[variante] ||
    !modulo.variantes.some((x) => x.sgbd === variante && x.sha256 === resuelta.huella) ||
    (accion !== 'identificar' && varianteAnterior && varianteAnterior !== variante)
  )
    return null;
  const ficha = muestras[variante];
  const rows = [
    { set: 0, campos: { VARIANTE: variante } },
    { set: 1, campos: { JOB_STATUS: 'OKAY' } },
  ];
  if (accion === 'identificar') {
    Object.assign(rows[1].campos, {
      ID_BMW_NR: ficha.pieza,
      ID_COD_INDEX: ficha.indice,
      ID_SW_NR: ficha.software,
      ID_DATUM_KW: ficha.semana,
      ID_DATUM_JAHR: ficha.ano,
      ...(ficha.equipo ? { ID_VARIANTE: ficha.equipo } : {}),
    });
  } else if (modulo.id === 'luces') {
    // Muestras deliberadamente distintas: cero en LSZ y una avería en LSZ_2.
    const unFallo = variante === 'LSZ_2';
    rows[1].campos.F_ZAHL = '0';
    for (let i = 1; i <= 8; i++)
      rows[1].campos['F_ZAHL_BLOCK_' + i] = unFallo && i === 5 ? '1' : '0';
    if (unFallo)
      rows.push({
        set: 2,
        campos: {
          F_ORT_NR: '10',
          F_ORT_TEXT: 'Lampe: Leitungsunterbrechung',
          F_HFK: '3',
          F_ART1_TEXT: 'sporadisch',
        },
      });
  } else {
    // Solo datos ficticios. La semana/año corresponde al último borrado registrado,
    // no a la fecha de aparición de cada fallo ni a cuándo se ejecutó esta lectura.
    rows.push({
      set: 2,
      campos: {
        F_ORT_NR: '41',
        F_ORT_TEXT: 'Zentralverriegelung: Leitungsunterbrechung',
        F_HFK: '2',
        F_ART1_TEXT: 'sporadisch',
        F_LOESCHDATUM_KW: '5',
        F_LOESCHDATUM_JAHR: '2024',
      },
    });
  }
  return {
    job: 'SIM ' + accion,
    unit: variante,
    origin: 'sintetico',
    exit: 0,
    error: 0,
    complete: true,
    rows,
    lastSet: rows.length - 1,
    statuses: [{ set: 1, valor: 'OKAY' }],
    resolvedVariant: variante,
    grupo: g.nombre,
    variantSource: 'grupo-simulado',
  };
}

function metaAveriasGrupo(data) {
  const values = (campo) =>
    data.rows.flatMap(({ campos }) => (Object.hasOwn(campos, campo) ? [campos[campo]] : []));
  const semanas = values('F_LOESCHDATUM_KW'),
    anos = values('F_LOESCHDATUM_JAHR');
  const normalizar = (seq, rx) =>
    seq.length &&
    seq.every((v) => typeof v === 'string' && rx.test(v)) &&
    new Set(seq.map(Number)).size === 1
      ? Number(seq[0])
      : null;
  const semana = normalizar(semanas, /^\d{1,2}$/),
    ano = normalizar(anos, /^\d{4}$/);
  if (!(semana >= 1 && semana <= 53) || !(ano >= 1900 && ano <= 2099)) return null;
  return { semana, ano };
}

module.exports = { leerGrupoSimulado, crearResolutorSimulado, esGrupoSimulado, metaAveriasGrupo };
