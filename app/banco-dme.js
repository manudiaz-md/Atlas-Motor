'use strict';

function crearFichaBanco({ node, button, appendDL, camposIdent, currentMode, target, post, key }) {
  function fichaBancoDme(r) {
    const panel = node('details');
    const campos = camposIdent(r);
    const perfil = r?.variante === 'MS430DS0' ? 'MS43' : r?.variante === 'MS420DS0' ? 'MS42' : '';
    const evidencia =
      perfil &&
      ['demo', 'fisico'].includes(r.modo) &&
      r.modo === currentMode() &&
      ['ID_BMW_NR', 'ID_HW_NR', 'ID_SW_NR'].every((k) => campos.has(k)) &&
      (!r.estadoInforme || r.estadoInforme === 'ok');
    panel.open = !!r;
    panel.append(node('summary', 'Banco · Conexiones de la DME'));
    if (!evidencia) {
      panel.append(
        node(
          'p',
          r
            ? 'Identificación incompleta o variante desconocida. Sin asignación de pines.'
            : 'Identifica el motor para consultar su ficha. MS42 y MS43 requieren comprobaciones independientes.',
        ),
        node('p', 'Con el mazo desconectado, comprueba la continuidad y etiqueta ambos extremos.'),
      );
      return panel;
    }
    const demo = r.modo === 'demo';
    panel.append(
      node('h4', (demo ? 'Simulación · ' : 'Referencia de diagnóstico · ') + perfil),
      node('p', 'Compatibilidad eléctrica sin verificar. No alimentes la unidad con esta ficha.'),
      node(
        'p',
        'Colores del mazo pendientes. Confirma la referencia de hardware y los números grabados.',
      ),
    );
    if (perfil === 'MS42') {
      panel.append(
        node('p', 'MS42 pendiente de validación física. No reutilices la configuración de MS43.'),
      );
      return panel;
    }
    panel.append(
      node(
        'p',
        'MS43 por programa fijo. No confirma el tipo de cambio, el ZUSB ni un firmware compatible.',
      ),
    );
    const plano = node('table');
    plano.append(node('caption', 'X60001 · Vista de referencia MS43'));
    const signos = ['Libre', 'Revisar', '—', 'K-Line', 'Masa', 'Masa', 'Masa', '30', '87', '—'];
    for (const fila of [
      [7, 8, 9],
      [4, 5, 6],
      [1, 2, 3],
    ]) {
      const tr = node('tr');
      for (const pin of fila) {
        const celda = node('td');
        celda.append(node('strong', pin), node('br'), node('small', signos[pin]));
        tr.append(celda);
      }
      plano.append(tr);
    }
    panel.append(
      node(
        'p',
        'Orienta el dibujo por los números moldeados 7 y 1 a la izquierda. Desde el reverso se invierten las columnas.',
        'muted',
      ),
      plano,
    );
    const filas = [
      ['X60001 / 7', 'DME-30-P07 · Permanente'],
      ['X60001 / 8', 'DME-87-P08 · Relé principal'],
      ['X60001 / 4', 'DME-GND-P04 · Masa'],
      ['X60001 / 5', 'DME-GND-P05 · Masa'],
      ['X60001 / 6', 'DME-GND-P06 · Masa'],
      ['X60001 / 3', 'DME-K-P03 · K-Line de banco'],
      ['X60001 / 1', 'DME-REV-P01 · Aislar hasta verificar'],
      ['X60004 / 32', 'DME-TXD-P32 · Diagnosis alternativa, sin puente'],
      ['X60004 / 36', 'CAN-H-36-09 → Cuadro X11175 / 9'],
      ['X60004 / 37', 'CAN-L-37-10 → Cuadro X11175 / 10'],
    ];
    appendDL(panel, filas);
    panel.append(
      node(
        'p',
        'X60005 también tiene nueve vías. Comprueba las guías de X60001 antes de etiquetar.',
        'muted',
      ),
    );
    return panel;
  }
  function casosBancoDme(variante) {
    const panel = node('details');
    const modo = currentMode();
    panel.append(
      node('summary', 'Casos de taller y tandas · ' + (modo === 'demo' ? 'Simulación' : 'Taller')),
    );
    panel.append(
      node(
        'p',
        'Usa siempre los mismos alias, por ejemplo 330Ci y DME-2. Evita nombres, matrículas y bastidores. Los datos se guardan en este equipo. Cada alta añade una ficha independiente.',
      ),
    );
    function campo(titulo, opciones, limite, ejemplo) {
      const label = node('label', titulo + ' ');
      const el = node(opciones ? 'select' : limite > 100 ? 'textarea' : 'input');
      if (opciones) for (const valor of opciones) el.append(node('option', valor));
      else {
        el.maxLength = limite;
        el.placeholder = ejemplo;
      }
      label.append(el);
      panel.append(label);
      return el;
    }
    const familia = campo('Familia', ['Selecciona', 'MS42', 'MS43']);
    if (['MS420DS0', 'MS430DS0'].includes(variante)) {
      familia.value = variante.slice(0, 4);
      familia.disabled = true;
    }
    const coche = campo('Alias del coche', null, 40, '330Ci');
    const unidad = campo('Alias de la centralita', null, 40, 'DME-2');
    const busca = campo('Buscar en el historial', null, 80, 'VANOS, circuito, confirmado…');
    const lista = node('div');
    const aviso = node('p');
    aviso.setAttribute('role', 'status');
    let revision = 0;
    function base() {
      if (modo !== currentMode()) throw Error('Vuelve a abrir la ficha en el modo actual.');
      if (!['MS42', 'MS43'].includes(familia.value)) throw Error('Selecciona MS42 o MS43.');
      return {
        modo,
        familia: familia.value,
        coche: coche.value.trim(),
        unidad: unidad.value.trim(),
      };
    }
    function limpiar() {
      revision++;
      lista.replaceChildren();
    }
    for (const el of [familia, coche, unidad, busca]) el.addEventListener('input', limpiar);
    async function consultar() {
      limpiar();
      const id = revision;
      try {
        const r = await post('/banco/casos', { ...base(), busca: busca.value });
        if (id !== revision || modo !== currentMode()) return;
        lista.append(
          node(
            'p',
            'Coincidencias · ' +
              r.total +
              ' (hasta 50 recientes). Archivos no verificables · ' +
              r.omitidos,
          ),
        );
        for (const c of r.casos) {
          const detalle = node('details');
          detalle.append(
            node(
              'summary',
              [
                new Date(c.fecha).toLocaleString('es-ES'),
                c.coche,
                c.familia,
                c.unidad,
                c.tipo,
                c.estado,
              ].join(' · '),
            ),
          );
          appendDL(detalle, [
            ['Situación', c.contexto],
            ['Actuación', c.accion],
            ['Resultado', c.resultado],
          ]);
          lista.append(detalle);
        }
      } catch (e) {
        if (id === revision) lista.append(node('p', e.message));
      }
    }
    panel.append(
      node(
        'p',
        'Deja los alias vacíos para consultar toda la familia. Los estados los indica el técnico.',
      ),
      button('Consultar historial', consultar, true),
      lista,
      node('h4', 'Nuevo caso'),
    );
    const tipo = campo('Trabajo', ['Diagnóstico', 'Reparación', 'Puesta a punto', 'Tanda']);
    const estado = campo('Resultado según el técnico', ['Pendiente', 'Confirmado', 'Descartado']);
    const contexto = campo(
      'Situación inicial',
      null,
      250,
      'Síntomas, códigos o circuito y condiciones',
    );
    const accion = campo('Actuación', null, 250, 'Prueba realizada o cambio entre tandas');
    const resultado = campo(
      'Resultado y evidencias',
      null,
      300,
      'Medición antes y después, unidades o prueba pendiente',
    );
    const guardar = button('Añadir al historial', async () => {
      const campos = [coche, unidad, tipo, estado, contexto, accion, resultado];
      try {
        const datos = base();
        if (campos.some((el) => !el.value.trim()))
          throw Error('Completa ambos alias y los tres campos del caso.');
        guardar.disabled = true;
        for (const el of campos) el.disabled = true;
        const fijo = familia.disabled;
        familia.disabled = true;
        try {
          await post('/banco/casos/guardar', {
            ...datos,
            tipo: tipo.value,
            estado: estado.value,
            contexto: contexto.value,
            accion: accion.value,
            resultado: resultado.value,
          });
        } finally {
          familia.disabled = fijo;
        }
        aviso.textContent = 'Caso guardado · ' + datos.coche + ' · ' + datos.unidad;
        contexto.value = accion.value = resultado.value = busca.value = '';
        estado.selectedIndex = 0;
        await consultar();
      } catch (e) {
        aviso.textContent = e.message;
      } finally {
        guardar.disabled = false;
        for (const el of campos) el.disabled = false;
      }
    });
    panel.append(guardar, aviso);
    return panel;
  }
  function bibliotecaBancoDme(variante) {
    const panel = node('details');
    panel.append(node('summary', 'Biblioteca de banco · Diagnóstico y tandas'));
    function ficha(titulo, contenido, fuente) {
      panel.append(node('strong', titulo), node('p', contenido));
      if (fuente) panel.append(node('p', fuente, 'muted'));
    }
    ficha(
      'Recepción',
      'Fotografía la etiqueta de la DME y anota referencia BMW, hardware y software. Guarda los fallos antes de borrarlos. Si solo tienes la centralita, deja pendientes el cuadro, el cambio y la presencia de EWS en el vehículo.',
    );
    if (variante === 'MS420DS0') {
      ficha(
        'MS42 · Consulta independiente',
        'Confirma la versión leída antes de buscar su definición XDF. Pendiente de prueba física en TITÁN. Mantén separadas las lecturas de MS42 y MS43.',
        'MS4X · GPL-3.0 · https://github.com/ms4x-net/ms42',
      );
    } else if (variante === 'MS430DS0') {
      ficha(
        'MS43 · Original y calibración',
        'Confirma el perfil del BIN. MS4X documenta 430037, 430055, 430056, 430064, 430066 y 430069. Conserva la lectura completa de 512 KiB. La calibración de 64 KiB solo cubre una parte. Contrasta una segunda lectura completa con la primera antes de trabajar en una copia. Si difieren, detente y revisa la lectura.',
        'MS4X · Definiciones y documentación GPL-3.0 · https://github.com/ms4x-net/ms43',
      );
      ficha(
        '330Ci · Conversión a manual',
        'Registra la caja montada y el cuadro instalado. En el coche, compara el inventario de DME, EGS, DSC y cuadro con el previo a la conversión. Documenta qué módulos responden y los fallos de comunicación. Una ausencia de respuesta requiere comprobación.',
      );
      ficha(
        'Tandas · Referencia de telemetría',
        'Anota circuito, sesión, neumáticos y condiciones. Compara el mismo tramo en dos registros con unidades y tiempos comprobados. Revisa primero RPM y temperatura de refrigerante. Marca las muestras perdidas. Esta referencia usa SocketCAN y requiere una interfaz compatible.',
        'MIT · https://github.com/Kfro89/e46-telemetry',
      );
    } else {
      ficha(
        'Identificación pendiente',
        'Confirma la familia por diagnóstico para consultar su ficha específica. El modelo del coche y el aspecto del conector son insuficientes.',
      );
    }
    panel.append(
      node(
        'p',
        'Guía local de consulta. No descarga archivos, valida mapas ni ejecuta cambios.',
        'muted',
      ),
    );
    return panel;
  }
  function competicionMs43(r) {
    const panel = node('details');
    const aviso = node('p', '', 'muted');
    aviso.setAttribute('role', 'status');
    panel.append(node('summary', 'Competición · Segunda MS43'));
    const campos = camposIdent(r);
    const identificada =
      r?.modo === 'fisico' &&
      currentMode() === 'fisico' &&
      r.variante === 'MS430DS0' &&
      (!r.estadoInforme || r.estadoInforme === 'ok') &&
      ['ID_BMW_NR', 'ID_HW_NR', 'ID_SW_NR'].every((k) => campos.has(k));
    function elegir(titulo, valores) {
      const label = node('label', titulo + ' ');
      const select = node('select');
      for (const texto of valores) select.append(node('option', texto));
      label.append(select);
      panel.append(label);
      return select;
    }
    const cuadro = elegir('Cuadro declarado', ['Sin confirmar', '330Ci', 'M3 SMG', 'M3', 'Otro']);
    const ews = elegir('EWS según el cliente', ['Sin dato', 'Instalado', 'No instalado']);
    const inspeccion = elegir('Inspección física en el coche', [
      'Pendiente',
      'Presente',
      'Ausente',
    ]);
    const contraste = node('p', '', 'muted');
    function contrastar() {
      const conflicto =
        ews.selectedIndex > 0 &&
        inspeccion.selectedIndex > 0 &&
        ews.selectedIndex !== inspeccion.selectedIndex;
      contraste.textContent = conflicto
        ? 'El montaje observado contradice la declaración del cliente. Revisa la procedencia de la DME.'
        : 'La MS43 aislada no demuestra si el coche lleva EWS. El estado del firmware sigue sin verificar.';
    }
    ews.addEventListener('change', contrastar);
    inspeccion.addEventListener('change', contrastar);
    contrastar();
    panel.append(
      contraste,
      node(
        'p',
        'Solo para esta ficha. No modifica la autorización de arranque ni descarta averías.',
      ),
    );
    if (!identificada) {
      panel.append(
        node(
          'p',
          'Para archivar el BIN identifica físicamente la MS43 en Banco. La simulación no permite guardar originales.',
        ),
      );
      return panel;
    }
    const entrada = node('input');
    entrada.type = 'file';
    entrada.accept = '.bin';
    entrada.setAttribute('aria-label', 'Lectura original completa de la segunda MS43');
    const confirmar = node('input');
    confirmar.type = 'checkbox';
    const label = node('label');
    label.append(confirmar, ' Confirmo que es la lectura original de esta segunda DME.');
    const ficha = node('div');
    let copia = null;
    let revision = 0;
    function actualizar() {
      ficha.replaceChildren();
      if (!copia) return;
      appendDL(ficha, [
        ['Archivo verificado', copia.archivo],
        ['Perfil base', 'MS' + copia.version],
        ['Cuadro declarado', cuadro.value],
        ['EWS según cliente', ews.value],
        ['Inspección del coche', inspeccion.value],
        ['EWS en firmware', 'Sin verificar'],
      ]);
      ficha.append(
        node(
          'p',
          'Para consultar este BIN completo, busca el XDF de MS' +
            copia.version +
            ' de 512 KiB. Comprueba que coincidan versión y tamaño antes de interpretar los mapas.',
        ),
      );
      ficha.append(
        node(
          'p',
          'Copia idéntica al archivo aportado. La huella no acredita que el firmware sea de serie o compatible. Escritura deshabilitada.',
        ),
      );
    }
    function invalidar() {
      revision++;
      copia = null;
      aviso.textContent = '';
      actualizar();
    }
    entrada.addEventListener('change', () => {
      confirmar.checked = false;
      invalidar();
    });
    confirmar.addEventListener('change', invalidar);
    cuadro.addEventListener('change', actualizar);
    ews.addEventListener('change', actualizar);
    inspeccion.addEventListener('change', actualizar);
    const guardar = button('Conservar y verificar original', async () => {
      invalidar();
      const actual = revision;
      const file = entrada.files?.[0];
      if (
        !confirmar.checked ||
        file?.size !== 524288 ||
        target.value !== 'banco' ||
        currentMode() !== 'fisico' ||
        !panel.isConnected
      ) {
        aviso.textContent = 'Selecciona y confirma el BIN original completo de 512 KiB en Banco.';
        return;
      }
      guardar.disabled = true;
      try {
        const bytes = await file.arrayBuffer();
        const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
        const huella = Array.from(hash, (n) => n.toString(16).padStart(2, '0')).join('');
        if (revision !== actual || !panel.isConnected) return;
        const resp = await fetch('/banco/original-ms43', {
          method: 'POST',
          headers: { 'X-Session': key, 'Content-Type': 'application/octet-stream' },
          body: bytes,
        });
        const result = await resp.json();
        if (revision !== actual || !panel.isConnected) return;
        if (!resp.ok || result.sha256 !== huella) throw Error();
        copia = result;
        aviso.textContent = result.existente
          ? 'Original ya archivado y verificado.'
          : 'Original conservado y verificado.';
        actualizar();
      } catch {
        if (revision === actual)
          aviso.textContent = 'Copia sin verificar. Revisa el archivo, la carpeta y la sesión.';
      } finally {
        guardar.disabled = false;
      }
    });
    panel.append(
      node(
        'p',
        'Selecciona un BIN leído previamente. Se guarda en copias/Originales MS43. Conserva también un respaldo fuera de TITÁN.',
      ),
      entrada,
      label,
      guardar,
      aviso,
      ficha,
    );
    return panel;
  }
  function actualizarFichaBanco(s, r) {
    if (!s.fichaBanco) return;
    s.fichaBanco.hidden = target.value !== 'banco';
    s.fichaBanco.replaceChildren();
    if (!s.fichaBanco.hidden) {
      s.fichaBanco.append(
        fichaBancoDme(r),
        bibliotecaBancoDme(r?.variante),
        casosBancoDme(r?.variante),
      );
      if (!r?.variante || r.variante === 'MS430DS0') s.fichaBanco.append(competicionMs43(r));
    }
  }

  return actualizarFichaBanco;
}
