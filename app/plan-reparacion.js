'use strict';
/* Convierte las averías leídas en un plan de trabajo ordenado. Es una interpretación para orientar
   la reparación: ninguna pieza se da por mala sin comprobarla antes. */
(() => {
  const averias =
    typeof module === 'object' && module.exports
      ? require('./averias-taller.js')
      : globalThis.titanAverias;
  const { faultPart, faultStatus, faultDescription, faultCode } = averias;

  // prioridad: menor número, antes se mira. Lo que afecta a otras averías va delante.
  const regla = (prioridad, titulo, motivo, comprobar, sospecha) =>
    Object.freeze({ prioridad, titulo, motivo, comprobar, sospecha });
  const MAZO =
    'Mira el conector: patillas dobladas, óxido o aceite. Mueve el cable y busca cortes.';
  const reglas = Object.freeze({
    Batería: regla(
      1,
      'Batería y masas',
      'Una alimentación mala provoca averías falsas en muchos módulos.',
      ['Mide la batería en reposo y con el motor en marcha.', 'Revisa bornes, masas y alternador.'],
      'Batería, bornes o alternador',
    ),
    Caudalímetro: regla(
      2,
      'Caudalímetro',
      'Mide el aire que entra. Si falla, también se desajustan la mezcla y las sondas lambda.',
      [
        MAZO,
        'Comprueba su alimentación y su masa con el contacto puesto.',
        'Revisa el tubo entre el caudalímetro y la mariposa: las grietas dejan entrar aire sin medir.',
        'Mira el caudal de aire en Datos en vivo: debe subir de forma continua al acelerar.',
      ],
      'Cableado, tubo de admisión agrietado o caudalímetro',
    ),
    Cigüeñal: regla(
      2,
      'Sensor del cigüeñal',
      'Sin esta señal el motor no arranca o se para.',
      [MAZO, 'Mira el régimen en Datos en vivo mientras arranca.'],
      'Sensor del cigüeñal',
    ),
    'Sensor del árbol de levas de escape': regla(
      3,
      'Sensor del árbol de levas de escape',
      'Lo usa el VANOS. Con mala señal el motor pierde fuerza y arranca peor.',
      [
        MAZO,
        'Si está limpio y bien conectado, comprueba alimentación y masa del sensor.',
        'Si la señal es correcta y la avería vuelve, mira el VANOS de escape.',
      ],
      'Sensor del árbol de levas de escape',
    ),
    'Sensor del árbol de levas de admisión': regla(
      3,
      'Sensor del árbol de levas de admisión',
      'Lo usan el VANOS y el encendido. Con mala señal el motor arranca peor y pierde fuerza.',
      [
        MAZO,
        'Si está limpio y bien conectado, comprueba alimentación y masa del sensor.',
        'Si la señal es correcta y la avería vuelve, mira el VANOS de admisión.',
      ],
      'Sensor del árbol de levas de admisión',
    ),
    'Árbol de levas': regla(
      3,
      'Sensores del árbol de levas',
      'Los usa el VANOS. Con mala señal el motor pierde fuerza y arranca peor.',
      [MAZO, 'Comprueba alimentación y masa de cada sensor.'],
      'Sensor del árbol de levas',
    ),
    VANOS: regla(
      4,
      'VANOS',
      'Mueve los árboles de levas. Falla por aceite sucio, electroválvulas o juntas gastadas.',
      [
        'Comprueba nivel y estado del aceite.',
        'Repara antes las averías de los sensores de levas: dan el mismo síntoma.',
        'Revisa el conector y las electroválvulas del VANOS.',
      ],
      'Electroválvulas o juntas del VANOS',
    ),
    'Bobina de encendido': regla(
      2,
      'Encendido',
      'Un cilindro que no quema daña el catalizador.',
      [
        'Cambia la bobina del cilindro que falla por la de otro: si la avería se mueve, es la bobina.',
        'Revisa la bujía de ese cilindro y si hay aceite en su hueco.',
      ],
      'Bobina o bujía',
    ),
    Inyector: regla(
      3,
      'Inyección',
      'Un inyector sin control deja un cilindro sin trabajar.',
      [MAZO, 'Mide la resistencia del inyector y compárala con los demás.'],
      'Cableado o inyector',
    ),
    'Mariposa de admisión': regla(
      3,
      'Mariposa',
      'Regula el aire. La suciedad o un conector malo encienden el modo de emergencia.',
      [
        MAZO,
        'Limpia el cuerpo de mariposa.',
        'Después borra la adaptación de mariposa y deja que la aprenda de nuevo.',
      ],
      'Suciedad, conector o cuerpo de mariposa',
    ),
    'Pedal del acelerador': regla(
      2,
      'Pedal del acelerador',
      'Si sus dos señales no coinciden, el motor limita la potencia.',
      [MAZO, 'Compara las dos señales pisando despacio.'],
      'Pedal o su conector',
    ),
    'Actuador de ralentí': regla(
      4,
      'Actuador de ralentí',
      'Mantiene el ralentí. Sucio o con fugas da un ralentí inestable.',
      ['Desmonta y limpia el actuador.', 'Busca fugas de aire en sus tubos.', MAZO],
      'Actuador sucio o tubos agrietados',
    ),
    'Válvula DISA': regla(
      5,
      'Válvula DISA',
      'Cambia el largo de la admisión. Si se rompe, falta fuerza a bajas vueltas.',
      ['Sácala y mira que la trampilla no tenga juego ni piezas sueltas.', MAZO],
      'Válvula DISA o su junta',
    ),
    'Calefacción de la sonda lambda': regla(
      5,
      'Calefacción de la sonda lambda',
      'La sonda necesita calentarse para medir bien la mezcla.',
      ['Comprueba el fusible de las sondas.', MAZO, 'Mide la resistencia del calentador.'],
      'Sonda lambda o su fusible',
    ),
    'Sonda lambda': regla(
      6,
      'Sonda lambda',
      'Muchas veces avisa de otro fallo: aire sin medir, caudalímetro o presión de gasolina.',
      [
        'Repara antes caudalímetro, encendido y fugas de admisión.',
        MAZO,
        'Si la avería vuelve con lo demás bien, comprueba la señal de la sonda.',
      ],
      'Fuga de aire, caudalímetro o la propia sonda',
    ),
    'Ventilación del depósito': regla(
      7,
      'Ventilación del depósito',
      'Aprovecha los vapores de gasolina. Si queda abierta, desajusta la mezcla.',
      ['Comprueba que la válvula cierra sin corriente.', 'Revisa sus tubos y su conector.'],
      'Válvula de ventilación del depósito',
    ),
    'Aire secundario': regla(
      7,
      'Aire secundario',
      'Solo trabaja en frío, para las emisiones.',
      [
        'Escucha si la bomba funciona al arrancar en frío.',
        'Revisa relé, fusible, tubos y válvula.',
      ],
      'Bomba, relé o válvula de aire secundario',
    ),
    'Sensor de picado': regla(
      4,
      'Sensor de picado',
      'Protege el motor. Sin él se retrasa el encendido y se pierde potencia.',
      [MAZO, 'Comprueba que esté apretado a su par.'],
      'Cableado o sensor de picado',
    ),
    'Termostato pilotado': regla(
      4,
      'Termostato',
      'Si se queda abierto el motor no calienta y gasta más; cerrado, se calienta en exceso.',
      ['Mira en Datos en vivo si llega a su temperatura y la mantiene.', MAZO],
      'Termostato',
    ),
    'Temperatura del refrigerante': regla(
      3,
      'Temperatura del refrigerante',
      'Con una lectura falsa se equivoca la mezcla y el ventilador.',
      [
        'Comprueba el nivel de refrigerante con el motor frío.',
        'Compara la temperatura en Datos en vivo con la real en frío.',
        MAZO,
      ],
      'Sensor, termostato o falta de refrigerante',
    ),
    'Temperatura del aceite': regla(
      6,
      'Temperatura del aceite',
      'El motor la usa para el VANOS y las protecciones.',
      [MAZO, 'Compara la lectura en frío con la temperatura ambiente.'],
      'Sensor de temperatura del aceite',
    ),
    'Temperatura del aire de admisión': regla(
      6,
      'Temperatura del aire de admisión',
      'Corrige la mezcla y el encendido.',
      [MAZO, 'Compara la lectura en frío con la temperatura ambiente.'],
      'Sensor de temperatura del aire',
    ),
    'Ventilador eléctrico': regla(
      2,
      'Ventilador del radiador',
      'Sin ventilador el motor puede calentarse parado o con aire acondicionado.',
      [
        'No dejes el motor al ralentí mucho rato hasta repararlo.',
        'Comprueba el fusible y que las palas giren libres, con el contacto quitado.',
        MAZO,
      ],
      'Fusible, conector o ventilador',
    ),
    'Bomba de combustible': regla(
      2,
      'Bomba de combustible',
      'Con poca presión el motor falla al acelerar o no arranca.',
      ['Comprueba fusible y relé.', 'Mide la presión de combustible.'],
      'Relé, bomba o filtro',
    ),
    Inmovilizador: regla(
      2,
      'Inmovilizador',
      'La DME y el EWS deben entenderse para que el coche arranque.',
      [
        'Prueba con la otra llave.',
        'Lee también el módulo EWS y compara sus averías.',
        'Si el coche tiene el inmovilizador anulado, esta avería es la esperada.',
      ],
      'Llave, antena o cable entre EWS y DME',
    ),
    'Sensor de velocidad de rueda': regla(
      1,
      'Sensor de rueda',
      'Deja sin ABS ni control de estabilidad.',
      [
        'Limpia el sensor y su alojamiento.',
        'Revisa el cable en el paso de rueda.',
        'Comprueba el rodamiento.',
      ],
      'Sensor de rueda o su cable',
    ),
    'Sensor de ángulo de dirección': regla(
      1,
      'Ángulo de dirección',
      'Sin él no funciona el control de estabilidad.',
      [
        'Comprueba si se desconectó la batería o se alineó la dirección.',
        'Calíbralo en Codificar, Probar componentes, Frenos y volante.',
      ],
      'Calibración pendiente o sensor',
    ),
    'Luz de freno': regla(
      1,
      'Luces de freno',
      'Es una avería de seguridad, y también desactiva el control de velocidad.',
      [
        'Mira si encienden las tres luces.',
        'Revisa bombillas, casquillos e interruptor del pedal.',
      ],
      'Bombilla o interruptor del pedal',
    ),
    'Circuito del airbag': regla(
      1,
      'Airbag',
      'Con el testigo encendido el airbag puede no saltar.',
      [
        'Desconecta la batería y espera antes de tocar ningún conector amarillo.',
        'No midas con polímetro en los airbags. Revisa los conectores bajo los asientos.',
      ],
      'Conector bajo el asiento o anillo del volante',
    ),
    'Pretensor del cinturón': regla(
      1,
      'Pretensor del cinturón',
      'Forma parte del airbag.',
      [
        'Desconecta la batería y espera antes de tocar el conector.',
        'Revisa el conector bajo el asiento. No midas con polímetro en el pretensor.',
      ],
      'Conector bajo el asiento',
    ),
    'Sensor de ocupación del asiento': regla(
      1,
      'Sensor de ocupación del asiento',
      'Decide si salta el airbag del acompañante.',
      ['Revisa el conector bajo el asiento del acompañante con la batería desconectada.'],
      'Alfombrilla de ocupación',
    ),
    'Cierre centralizado': regla(
      8,
      'Cierre centralizado',
      'Afecta a la comodidad y al cierre del coche.',
      ['Prueba cada puerta por separado.', 'Revisa el mazo de la puerta que falla.'],
      'Motor de cierre o cable de la puerta',
    ),
    'Caja de cambios': regla(
      2,
      'Caja de cambios',
      'La DME no recibe bien los datos del cambio.',
      ['Lee la caja de cambios con INPA.', MAZO],
      'Comunicación o caja de cambios',
    ),
  });

  function reglaDe(parte, modulo) {
    if (parte && Object.hasOwn(reglas, parte)) return reglas[parte];
    if (/^(?:Luz de|Intermitente)/.test(parte ?? ''))
      return regla(
        3,
        parte,
        'Afecta a la seguridad y a la ITV.',
        ['Mira si enciende.', 'Cambia la bombilla y limpia el casquillo.'],
        'Bombilla o casquillo',
      );
    return regla(
      modulo === 'dsc' || modulo === 'airbag' ? 1 : 6,
      parte ?? 'Avería sin guía propia',
      'TITÁN no tiene una guía para esta avería.',
      [MAZO, 'Busca el código con INPA o pregunta a la IA con el texto original.'],
      null,
    );
  }

  function planReparacion(lecturas) {
    const grupos = new Map(),
      leidos = lecturas.filter((l) => Array.isArray(l.averias)),
      mudos = lecturas.filter((l) => !Array.isArray(l.averias));
    for (const l of leidos)
      for (const f of l.averias) {
        const parte = faultPart(f),
          r = reglaDe(parte, l.modulo),
          clave = parte ?? l.modulo + ':' + faultCode(f) + faultDescription(f);
        if (!grupos.has(clave))
          grupos.set(clave, { r, averias: [], modulos: new Set(), activa: false });
        const g = grupos.get(clave),
          estado = faultStatus(f);
        g.averias.push({
          modulo: l.nombre ?? l.modulo,
          codigo: faultCode(f),
          que: faultDescription(f),
          estado: estado.label,
        });
        g.modulos.add(l.modulo);
        if (estado.tone === 'danger') g.activa = true;
      }
    const pasos = [...grupos.values()]
      // Primero lo que está fallando ahora; dentro de eso, lo que arrastra a lo demás.
      .sort((a, b) => b.activa - a.activa || a.r.prioridad - b.r.prioridad)
      .map(({ r, averias, activa }) => ({
        titulo: r.titulo,
        urgencia: activa ? 'Falla ahora' : 'Guardada',
        averias,
        motivo: r.motivo,
        comprobar: [...r.comprobar],
        sospecha: r.sospecha,
        pidePermiso: false,
      }));
    if (mudos.length)
      pasos.push({
        titulo:
          mudos.length === 1
            ? 'Un módulo no se ha leído'
            : mudos.length + ' módulos no se han leído',
        urgencia: 'Lectura',
        averias: mudos.map((l) => ({
          modulo: l.nombre ?? l.modulo,
          codigo: '',
          que: l.motivo ?? 'Sin leer.',
          estado: 'No leído',
        })),
        motivo: 'Puede que el coche no monte ese módulo o que no le llegue corriente.',
        comprobar: [
          'Pon el contacto y vuelve a leerlo.',
          'Si el coche lo monta y sigue sin contestar, revisa su fusible y prueba con INPA.',
        ],
        sospecha: null,
        pidePermiso: false,
      });
    if (grupos.size) {
      const modulos = leidos.filter((l) => l.averias.length && l.modulo !== 'ews');
      pasos.push({
        titulo: 'Borrar las averías y comprobar',
        urgencia: 'Al terminar',
        averias: [],
        motivo: 'Solo cuando esté reparado: TITÁN guarda las averías antes de borrarlas.',
        comprobar: [
          'Borra las averías de cada módulo reparado.',
          'Conduce unos minutos con el motor caliente.',
          'Vuelve a leer el coche: lo que reaparezca sigue sin reparar.',
        ],
        sospecha: null,
        pidePermiso: true,
        borrar: modulos.map((l) => l.modulo),
      });
    }
    const activas = [...grupos.values()].filter((g) => g.activa).length;
    return {
      resumen: !leidos.length
        ? 'Aún no se ha podido leer ningún módulo.'
        : !grupos.size
          ? 'No hay averías en los módulos leídos.'
          : grupos.size +
            (grupos.size === 1 ? ' cosa que revisar' : ' cosas que revisar') +
            (activas ? ', ' + activas + (activas === 1 ? ' falla ahora.' : ' fallan ahora.') : '.'),
      pasos,
      aviso: 'Orientación a partir de las averías leídas. Comprueba cada pieza antes de cambiarla.',
    };
  }
  const api = Object.freeze({ planReparacion });
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.titanPlan = api;
})();
