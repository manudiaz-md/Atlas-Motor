'use strict';
const Preparacion = (() => {
  const partes = {
    admision: 'Admisión: caja, filtro, caudalímetro y conductos',
    colectores: 'Colectores tubulares',
    escape: 'Resto del escape y sondas',
    motor: 'Motor, inyectores y alimentación',
    transmision: 'Caja, embrague y grupo',
    centralita: 'Centralita o calibración',
    ruedas: 'Llantas, neumáticos y suspensión',
    otro: 'Otros cambios',
  };
  const estadosParte = {
    desconocido: 'No confirmado',
    serie: 'De serie',
    montado: 'Montado',
    previsto: 'Previsto, no montado',
    retirado: 'Retirado',
  };
  const documentos = {
    pendiente: 'Sin comprobar',
    anotado: 'Consta en documentación',
    consultado: 'Criterio confirmado con ITV o técnico',
  };
  const estados = {
    pendiente: 'Sin revisar',
    incidencia: 'Hay una incidencia',
    repetir: 'Corregido, falta repetir',
    revisado: 'Revisado sin incidencia',
    resuelto: 'Repetido y sin incidencia',
  };
  const controles = {
    seguridad: [
      'Frenos, dirección, suspensión, ruedas y avisos de seguridad',
      'Si hay una incidencia de seguridad, pide revisión de taller antes de hacer pruebas de conducción.',
      'Comprueba el resultado de la revisión o prueba de taller después de corregirla.',
    ],
    diagnosis: [
      'Escaneo de fallos y testigos',
      'Guarda el escaneo y el contexto. Distingue fallo actual de histórico; diagnostica la causa antes de darlo por resuelto.',
      'Compara con un segundo escaneo y verifica si reaparece en condiciones equivalentes.',
    ],
    gases: [
      'Medición de gases',
      'Si la medición preocupa, revisa la causa con el taller y usa como referencia el criterio aplicable a tu vehículo.',
      'Adjunta la referencia de una segunda medición, con valores, unidades y condiciones.',
    ],
    visual: [
      'Alumbrado, limpiaparabrisas y otros elementos visibles',
      'Prueba los mandos y anota qué elemento no funciona o presenta un defecto.',
      'Repite la comprobación funcional después de la reparación.',
    ],
    documentacion: [
      'Ficha técnica, permiso de circulación y reformas',
      'Contrasta la configuración montada con los datos del vehículo y consulta las discrepancias con ITV o un técnico de homologación.',
      'Anota la referencia de la confirmación o documentación actualizada.',
    ],
  };
  const etiquetasClave = (o) => Object.keys(o);
  const plain = (x) => x && typeof x === 'object' && !Array.isArray(x);
  const s = (x, n) => typeof x === 'string' && x.length <= n;
  function inicial() {
    return {
      formato: 'titan-preitv/1',
      vehiculo: '',
      fecha: '',
      partes: Object.fromEntries(
        etiquetasClave(partes).map((k) => [
          k,
          { estado: 'desconocido', referencia: '', documentacion: 'pendiente', evidencia: '' },
        ]),
      ),
      controles: Object.fromEntries(
        etiquetasClave(controles).map((k) => [
          k,
          { estado: 'pendiente', observacion: '', repeticion: '' },
        ]),
      ),
    };
  }
  function validar(x) {
    if (
      !plain(x) ||
      x.formato !== 'titan-preitv/1' ||
      !s(x.vehiculo, 100) ||
      !s(x.fecha, 10) ||
      (x.fecha !== '' && !/^\d{4}-\d{2}-\d{2}$/.test(x.fecha)) ||
      !plain(x.partes) ||
      !plain(x.controles)
    )
      throw Error('La ficha no tiene el formato TITÁN Pre-ITV.');
    for (const k of etiquetasClave(partes)) {
      const p = x.partes[k];
      if (
        !Object.hasOwn(x.partes, k) ||
        !plain(p) ||
        !Object.hasOwn(estadosParte, p.estado) ||
        !Object.hasOwn(documentos, p.documentacion) ||
        !s(p.referencia, 160) ||
        !s(p.evidencia, 300)
      )
        throw Error('Ficha incompleta o inválida: ' + partes[k] + '.');
    }
    for (const k of etiquetasClave(controles)) {
      const c = x.controles[k];
      if (
        !Object.hasOwn(x.controles, k) ||
        !plain(c) ||
        !Object.hasOwn(estados, c.estado) ||
        !s(c.observacion, 500) ||
        !s(c.repeticion, 500)
      )
        throw Error('Control incompleto o inválido: ' + controles[k][0] + '.');
    }
    return x;
  }
  function evaluar(x) {
    validar(x);
    const pasos = [],
      cambios = [],
      noConfirmados = [];
    for (const k of etiquetasClave(partes)) {
      const p = x.partes[k],
        nombre = partes[k];
      if (p.estado === 'desconocido') noConfirmados.push(nombre);
      if (p.estado !== 'montado') continue;
      const incertidumbre = p.documentacion === 'pendiente' || !p.evidencia.trim();
      cambios.push({
        nombre,
        referencia: p.referencia || 'Sin referencia anotada',
        documentacion: incertidumbre ? 'Sin criterio documentado' : documentos[p.documentacion],
        evidencia: p.evidencia,
      });
      if (incertidumbre)
        pasos.push({
          prioridad: 2,
          nombre,
          accion:
            'Confirmar la referencia montada y, con ITV o un técnico, si exige documentación.',
          prueba:
            'Anotar la consulta o documento aplicable. La pieza por sí sola no determina el resultado.',
        });
    }
    for (const k of etiquetasClave(controles)) {
      const c = x.controles[k],
        [nombre, arreglo, prueba] = controles[k];
      const prioridad =
        k === 'seguridad' && (c.estado === 'incidencia' || c.estado === 'repetir') ? 0 : 1;
      if (c.estado === 'resuelto' && (!c.repeticion.trim() || !c.observacion.trim()))
        pasos.push({
          prioridad,
          nombre,
          accion: 'No consta una incidencia inicial y una prueba posterior documentadas.',
          prueba,
        });
      else if (c.estado === 'incidencia')
        pasos.push({ prioridad, nombre, accion: arreglo, prueba });
      else if (c.estado === 'repetir')
        pasos.push({
          prioridad,
          nombre,
          accion: 'Repetir la comprobación tras la corrección antes de darla por cerrada.',
          prueba,
        });
      else if (c.estado === 'pendiente' || (c.estado === 'revisado' && !c.observacion.trim()))
        pasos.push({
          prioridad: 3,
          nombre,
          accion: 'Completar la comprobación y anotar qué se verificó.',
          prueba,
        });
    }
    pasos.sort((a, b) => a.prioridad - b.prioridad);
    const hayIncidencia = pasos.some((x) => x.prioridad <= 1);
    const resultado = hayIncidencia
      ? 'Incidencias o correcciones por verificar'
      : pasos.length || noConfirmados.length
        ? 'Faltan comprobaciones'
        : 'Comprobaciones anotadas; la ITV decide';
    return { resultado, pasos, cambios, noConfirmados };
  }
  return { partes, estadosParte, documentos, controles, estados, inicial, validar, evaluar };
})();
if (typeof module !== 'undefined') module.exports = Preparacion;
