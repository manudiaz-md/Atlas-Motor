'use strict';
const ProyectoE46 = (() => {
  const node = typeof module !== 'undefined';
  const ncs = node ? require('./trazas-ncs.js') : TitanTrazasNCS;
  const tablas = node ? require('./mapas.js') : Mapas;
  const firmware = node ? require('./firmware-ms43.js') : FirmwareMS43;
  const integridad = node ? require('./checksums-ms43.js') : ChecksumsMS43;
  function plan(antes, despues) {
    const a = ncs.parsearOrden(antes),
      b = ncs.parsearOrden(despues);
    if (a.modelo !== b.modelo || !/^E46(?:\b|$)/i.test(a.modelo) || a.formato !== b.formato)
      throw Error('Comprueba modelo E46 y formato de las dos órdenes.');
    if (!/^autom[aá]tica$/i.test(a.caja) || !/^manual$/i.test(b.caja))
      throw Error('Se requiere una orden automática y una propuesta manual.');
    const cambios = ncs.compararOpciones(a, b);
    const pendientes = [];
    if (a.omitidas || b.omitidas) pendientes.push('Hay opciones omitidas en la importación.');
    const caja = /^(GETRIEBE|GETRIEBEART|GETRIEBE_TYP|AUTOMATIKGETRIEBE|SCHALTGETRIEBE)$/i;
    if (!cambios.some((x) => caja.test(x.nombre)))
      pendientes.push(
        'El texto de la caja cambia sin una variación reconocida en las opciones de transmisión.',
      );
    if (cambios.some((x) => !caja.test(x.nombre)))
      pendientes.push('Hay cambios adicionales. Separa los ajustes ajenos a la caja.');
    if (
      b.opciones.some(
        (x) =>
          caja.test(x.nombre) &&
          (/automatik/i.test(x.valor) ||
            (/^AUTOMATIKGETRIEBE$/i.test(x.nombre) && /^aktiv$/i.test(x.valor))),
      )
    )
      pendientes.push('La propuesta conserva indicios de cambio automático.');
    return {
      formato: 'titan-plan-manual/1',
      modelo: a.modelo,
      orden: a.formato,
      cambios,
      pendientes,
      grabable: false,
      verificar: [
        'DME · Identificar hardware, software y variante de caja. Conservar lectura original.',
        'EGS · Documentar presencia física y respuesta antes y después. No deducir retirada de un fallo de comunicación.',
        'Cuadro · Identificar la referencia instalada, revisar indicación de marchas y testigos.',
        'DSC · Registrar averías y señales de velocidad. Revisar comunicación tras la conversión.',
        'Vehículo · Verificar montaje, interruptores de embrague y marcha atrás, autorización de arranque y diagnóstico final en taller.',
      ],
    };
  }
  function borrador(raw, ediciones) {
    const x = tablas.leer(raw),
      cambios = [];
    const unicas = new Map();
    for (const e of ediciones) {
      if (![e.m, e.i, e.j].every(Number.isInteger) || !Number.isFinite(e.valor))
        throw Error('Coordenadas o valor no válidos.');
      unicas.set([e.m, e.i, e.j].join('/'), e);
    }
    for (const { m, i, j, valor } of unicas.values()) {
      const mapa = x.mapas[m],
        original = mapa?.valores[i]?.[j];
      if (!Number.isFinite(original)) throw Error('Celda fuera de los ejes.');
      if (original === valor) continue;
      cambios.push({
        tabla: mapa.id,
        rpm: mapa.rpm[i],
        carga: mapa.carga[j],
        original,
        valor,
        unidad: mapa.unidad,
      });
      mapa.valores[i][j] = valor;
    }
    x.calibracion = 'Borrador · ' + x.calibracion.slice(0, 140);
    x.muestras = [];
    x.origenRegistro = 'Sin mediciones de la propuesta';
    x.estado = 'no_comprobado';
    const copia = tablas.leer(JSON.stringify(x));
    return { copia, cambios, grabable: false };
  }
  async function huella(buffer) {
    const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', buffer));
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  async function revisar(archivo) {
    if (archivo?.size !== 524288) throw Error('Solo se admite una lectura completa de 512 KiB.');
    const f = await firmware.leer(archivo);
    if (f.familia !== 'Siemens MS43' || f.estado !== 'version_base_identificada')
      throw Error('No se ha identificado una MS43 válida para comparar.');
    const buffer = await archivo.arrayBuffer();
    let controles = 'Sin cobertura para este perfil';
    if (f.version === 'MS430069') {
      try {
        controles = integridad.verificar(buffer).coincide
          ? 'Cuatro comprobaciones coinciden. Cobertura parcial.'
          : 'Discrepancia en comprobaciones parciales';
      } catch {
        controles = 'Descriptores no reconocidos. Integridad sin verificar.';
      }
    }
    return { version: f.version, sha256: await huella(buffer), controles, buffer };
  }
  async function cotejar(original, segunda, candidata) {
    const a = await revisar(original),
      b = await revisar(segunda);
    if (a.sha256 !== b.sha256)
      throw Error(
        'Las lecturas de referencia difieren. Repite la adquisición sin modificar la DME.',
      );
    const resultado = {
      formato: 'titan-cotejo/1',
      original: a.sha256,
      version: a.version,
      controles: a.controles,
      grabable: false,
    };
    if (candidata) {
      const c = await revisar(candidata);
      if (c.version !== a.version)
        throw Error('Versiones base distintas. No se comparan calibraciones incompatibles.');
      const ref = new Uint8Array(a.buffer),
        alt = new Uint8Array(c.buffer);
      let calibracion = 0,
        resto = 0;
      for (let i = 0; i < ref.length; i++)
        if (ref[i] !== alt[i]) {
          if (i >= 0x70000) calibracion++;
          else resto++;
        }
      resultado.candidata = {
        sha256: c.sha256,
        controles: c.controles,
        bytesCalibracion: calibracion,
        bytesFuera: resto,
      };
    }
    return resultado;
  }
  async function recuperar(archivo, esperada) {
    if (!/^[a-f0-9]{64}$/i.test(esperada))
      throw Error('Falta la huella SHA-256 anotada al archivar el original.');
    const r = await revisar(archivo);
    if (r.sha256 !== esperada.toLowerCase())
      throw Error('La huella del archivo no coincide con la original.');
    return r.buffer;
  }
  return { plan, borrador, cotejar, recuperar };
})();
if (typeof module !== 'undefined') module.exports = ProyectoE46;
