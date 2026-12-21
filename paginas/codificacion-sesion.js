'use strict';
(function (raiz) {
  const LIMITE_INTENTOS_PIN = 5;
  function crearSesion(catalogo) {
    const modulos = new Map(Object.entries(catalogo.modulos));
    const estado = new Map();
    const orden = Object.freeze({
      origen: 'ficticio',
      modelo: 'E46',
      caja: 'manual',
      opciones: Object.freeze([]),
    });
    let pin = null;
    let intentosFallidos = 0;
    const pinBloqueado = () => intentosFallidos >= LIMITE_INTENTOS_PIN;
    const mensajeBloqueo = 'PIN bloqueado. Reinicia la sesión de simulación para continuar.';
    const copia = (x) => JSON.parse(JSON.stringify(x));
    const validaPin = (valor) => typeof valor === 'string' && /^[0-9]{6,12}$/.test(valor);
    function especificacion(id) {
      if (!modulos.has(id)) throw Error('Módulo sin respuesta simulada.');
      return modulos.get(id).funciones.filter((f) => f.editable);
    }
    function fabrica(id) {
      return Object.fromEntries(especificacion(id).map((f) => [f.clave, f.fabricaDemo]));
    }
    function leer(id) {
      if (!estado.has(id)) {
        const original = fabrica(id);
        estado.set(id, { actual: copia(original), respaldo: copia(original), version: 0 });
      }
      return copia(estado.get(id));
    }
    function limpiar(id, valores) {
      if (!valores || typeof valores !== 'object' || Array.isArray(valores))
        throw Error('Las preferencias no tienen formato admitido.');
      const fs = especificacion(id);
      const pairs = Object.entries(valores);
      if (
        pairs.length !== fs.length ||
        pairs.some(
          ([clave, valor]) =>
            !fs.some((f) => f.clave === clave && f.opciones.some((o) => o.id === valor)),
        )
      )
        throw Error('Hay preferencias no admitidas o faltan datos del módulo.');
      return Object.fromEntries(fs.map((f) => [f.clave, valores[f.clave]]));
    }
    function previa(id, valores) {
      if (!estado.has(id)) throw Error('Lee primero el módulo de simulación.');
      const e = estado.get(id);
      const nuevas = limpiar(id, valores);
      const cambios = Object.entries(nuevas)
        .filter(([k, v]) => e.actual[k] !== v)
        .map(([clave, despues]) => ({ clave, antes: e.actual[clave], despues }));
      return { id, version: e.version, valores: nuevas, cambios };
    }
    function configurarPin(valor) {
      if (pin !== null || !validaPin(valor))
        throw Error('Usa de 6 a 12 dígitos. El PIN solo vive en esta sesión ficticia.');
      pin = valor;
    }
    function aplicar(plan, valor) {
      if (pinBloqueado()) throw Error(mensajeBloqueo);
      if (!pin) throw Error('PIN incorrecto. Configura primero el PIN de esta simulación.');
      if (valor !== pin) {
        intentosFallidos++;
        if (pinBloqueado()) throw Error(mensajeBloqueo);
        const restantes = LIMITE_INTENTOS_PIN - intentosFallidos;
        throw Error('PIN incorrecto. Intentos restantes en esta sesión: ' + restantes + '.');
      }
      const verificable = previa(plan?.id, plan?.valores);
      if (plan.version !== verificable.version || !verificable.cambios.length)
        throw Error('La vista previa cambió o no hay cambios. Vuelve a revisarla.');
      const e = estado.get(plan.id);
      e.actual = copia(verificable.valores);
      e.version++;
      const releida = leer(plan.id).actual;
      const verificada = Object.keys(verificable.valores).every(
        (k) => releida[k] === verificable.valores[k],
      );
      return { id: plan.id, verificada, cambios: verificable.cambios, releida };
    }
    function deshacer(id) {
      if (!estado.has(id)) throw Error('No hay copia en la sesión.');
      return previa(id, estado.get(id).respaldo);
    }
    function exportar(id, borradores) {
      const ids = id ? [id] : [...modulos.keys()];
      const datos = {};
      for (const modulo of ids)
        if (borradores[modulo]) datos[modulo] = limpiar(modulo, borradores[modulo]);
      if (!Object.keys(datos).length)
        throw Error('No hay preferencias seleccionadas para exportar.');
      return { formato: 'titan-perfil-simulado/1', huella: catalogo.huella, modulos: datos };
    }
    function importar(p) {
      if (
        !p ||
        Object.keys(p).sort().join() !== 'formato,huella,modulos' ||
        p.formato !== 'titan-perfil-simulado/1' ||
        p.huella !== catalogo.huella ||
        !p.modulos ||
        Array.isArray(p.modulos) ||
        typeof p.modulos !== 'object'
      )
        throw Error('Perfil no admitido o catálogo distinto.');
      const entries = Object.entries(p.modulos);
      if (!entries.length || entries.length > modulos.size)
        throw Error('Perfil vacío o incompatible.');
      return Object.fromEntries(entries.map(([id, v]) => [id, limpiar(id, v)]));
    }
    return Object.freeze({
      orden,
      leer,
      fabrica,
      previa,
      configurarPin,
      aplicar,
      deshacer,
      exportar,
      importar,
      tienePin: () => pin !== null,
      pinBloqueado,
    });
  }
  if (typeof module === 'object') module.exports = { crearSesion };
  else raiz.TitanPreferencias = { crearSesion };
})(globalThis);
