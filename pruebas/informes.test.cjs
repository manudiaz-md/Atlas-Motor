'use strict';
const { bastidorFicticioGenerico } = require('./datos-privacidad-ficticios.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { crearInformes } = require('../escritorio/informes.cjs');
function instancia(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'Titan informes '));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return crearInformes({ root, clock: () => new Date(2026, 11, 20, 20, 40).getTime() });
}
function comprobarPdf(bytes) {
  const p = bytes.toString('latin1');
  assert.match(p, /^%PDF-1\.4/);
  const x = /startxref\n(\d+)\n%%EOF\n$/.exec(p);
  assert.ok(x);
  assert.equal(p.slice(Number(x[1]), Number(x[1])+5), 'xref\n');
  const offsets = [...p.matchAll(/^(\d{10}) 00000 n $/gm)].map(m => Number(m[1]));
  offsets.forEach((offset, i) => assert.equal(p.slice(offset, offset + String(i+1).length + 6), (i+1) + ' 0 obj'));
  for (const m of p.matchAll(/\/Length (\d+) >>\nstream\n([\s\S]*?)endstream/g)) assert.equal(Buffer.byteLength(m[2], 'latin1'), Number(m[1]));
  return p;
}
test('informe simulado completo y parcial: evidencia, averías, traducción e indisponibles', t => {
  const informes = instancia(t);
  const nombres = informes.vehiculo({ origen:'simulado', modulos:[
    {id:'motor',nombre:'Motor',estado:'ok',identificacion:{variante:'MS43',ID_BMW_NR:'1234567',ID_HW_NR: 32,ID_SW_NR: 33},averias:[
      {codigo:'155',activa:false,aleman:'sporadisch',frecuencia:1},
      {codigo:'145',activa:true,aleman:'Kurzschluss nach Masse',traduccion:'Cortocircuito a masa',frecuencia:3},
      {codigo:'156',aleman:'unplausibel',frecuencia:2}
    ], datosVivos:[{etiqueta:'Régimen',valor:750,unidad:'rpm'}], copia:{sha256:'f'.repeat(64)}},
    {nombre:'Cuadro',estado:'parcial',motivo:'Identificación incompleta'},
    {nombre:'Frenos DSC',estado:'sin respuesta',motivo:'Sin comunicación'},
    {nombre:'Climatización',estado:'no comprobado'}
  ], motor:{correccionesMezcla:{'Banco 1':0},adaptaciones:{ralenti:'registrado'}},
  codificacion:{opciones:{Caja:'manual'}},historial:{versiones:{BIN:'ejemplo'}},lecturaIA:'Revisar el cableado.' });
  assert.equal(nombres.html, '2026-12-20 2040 Informe del vehículo.html');
  assert.equal(nombres.pdf, '2026-12-20 2040 Informe del vehículo.pdf');
  const html = informes.leer(nombres.html).toString('utf8');
  assert.doesNotMatch(html, /(?:src|href)=|<script\b|https?:\/\//i);
  for (const palabra of ['Datos simulados', '1 de 4 módulos', 'MS43',
    '1234567', '750 rpm', 'Respuesta parcial', 'Sin comunicación', 'Climatización', 'No comprobado',
    'Banco 1: 0', 'Caja: manual', 'BIN: ejemplo', 'Lectura de la IA', 'Pendiente'])
    assert.ok(html.includes(palabra), palabra);
  const [principal, ...anexos] = html.split('<section class="tecnica">');
  const anexo = anexos.join('');
  assert.match(principal, /cortocircuito a masa/i);
  assert.ok(principal.indexOf('145 ·') < principal.indexOf('155 ·'));
  assert.match(principal, /Salud del motor \(pruebas de banco\): pendiente de ficha\./);
  assert.doesNotMatch(principal, /sin datos de Motor/i);
  assert.doesNotMatch(principal, /Kurzschluss nach Masse|Traducción orientativa|No disponible/);
  assert.match(anexo, /Kurzschluss nach Masse/);
  const p = comprobarPdf(informes.leer(nombres.pdf));
  assert.match(p, /Kurzschluss nach Masse/);
});
test('informe de conexión conserva soluciones y errores sencillos', t => {
  const informes = instancia(t);
  const nombres = informes.conexion({ origen:'simulado', pasos:[
    {titulo:'Cable FTDI',estado:'Ausente',solucion:'Conectar cable.'},
    {titulo:'Puerto',estado:'Puerto distinto', detalle:'COM3',solucion:'Configurar cable'},
    {titulo:'EDIABAS',estado:'Error',solucion:'Revisar OBD.INI.'},
    {titulo:'Contacto',estado:'Apagado',solucion:'Poner el contacto.'},
    {titulo:'DME',estado:'Sin respuesta',solucion:'Revisar el conector.'}
  ], versiones:{TITAN:'6'}, puerto:'COM3', ediabas:{Interfaz:'STD:OBD'}, errores:[{codigo:'IFH-0018', mensaje:'Sin respuesta'}] });
  assert.equal(nombres.html,'2026-12-20 2040 Informe de conexión.html');
  const html = informes.leer(nombres.html).toString('utf8');
  for (const x of ['Configurar cable','COM3','OBD.INI','Poner el contacto','Revisar el conector','STD:OBD','IFH-0018','Conectar cable']) assert.ok(html.includes(x),x);
  assert.match(comprobarPdf(informes.leer(nombres.pdf)), /IFH-0018/);
});
test('privacidad en HTML/PDF, escape del texto y lectura restringida', t => {
  const informes = instancia(t);
  const identificadorFicticio = bastidorFicticioGenerico;
  const nombres = informes.vehiculo({modulos:[{nombre:'Motor',estado:'error',motivo:'VIN: ABC1234',identificacion:{VIN:identificadorFicticio},datosVivos:{ID_FG_NR:'SHORT12',test:identificadorFicticio}}],lecturaIA:'<script>alert(1)</script> '+ identificadorFicticio });
  const html = informes.leer(nombres.html).toString('utf8');
  const pdf = comprobarPdf(informes.leer(nombres.pdf));
  for (const r of [html, pdf]) assert.doesNotMatch(r, new RegExp([identificadorFicticio,'ABC1234','SHORT12'].join('|')));
  assert.match(html, /&lt;script&gt;/);
  for (const nombre of ['../'+nombres.html, 'C:\\Users\\otro\\'+nombres.html, 'otro.pdf', nombres.html+':secreto']) assert.throws(() => informes.leer(nombre), /no permitido/);
});
test('informes consecutivos conservan ambos y no inventan módulos', t => {
  const informes = instancia(t);
  const a = informes.vehiculo({});
  const b = informes.vehiculo({modulos:[{nombre:'Solo este módulo',estado:'error'}]});
  assert.equal(b.html, '2026-12-20 2040 Informe del vehículo (2).html');
  assert.match(informes.leer(a.html).toString(), /No hay módulos comprobados/);
  assert.match(informes.leer(b.html).toString(), /Solo este módulo/);
  assert.doesNotMatch(informes.leer(b.html).toString(), /Frenos DSC/);
  informes.leer(b.pdf);
});

test('historial compara el último informe del mismo origen y no atribuye copias no verificadas', t => {
  const informes = instancia(t);
  const a = 'a'.repeat(64), b = 'b'.repeat(64), c = 'c'.repeat(64), d = 'd'.repeat(64);
  const base = [
    {id:'motor',nombre:'Motor',estado:'ok',averias:[],copia:{sha256:a,verificada:true}},
    {id:'cuadro',nombre:'Cuadro',estado:'parcial',copia:{sha256:c}},
    {id:'clima',nombre:'Clima',estado:'ok',averias:[]}
  ];
  const prev = informes.vehiculo({origen:'simulado',modulos:base});
  const prox = informes.vehiculo({origen:'demo',modulos:[
    {id:'motor',nombre:'Motor',estado:'parcial',averias:[{codigo:'1',texto:'Sporadisch',presente:false},{codigo:'2'}],copia:{sha256:b,verificada:true}},
    {id:'cuadro',nombre:'Cuadro',estado:'parcial',copia:{sha256:d,verificada:true}},
    {id:'dsc',nombre:'DSC',estado:'no comprobado'}
  ]});
  const fisico = informes.vehiculo({origen:'fisico',modulos:base});
  const tercero = informes.vehiculo({origen:'demo',modulos:base});
  const leer = n => informes.leer(n.html).toString('utf8');
  assert.match(leer(prox), new RegExp('Referencia local: ' + prev.html.replace('.','\\.')));
  for (const x of ['respuesta: Respondió a Respuesta parcial','averías registradas: 0 a 2','huella de copia verificada: '+a.slice(0,12)+' a '+b.slice(0,12),
    'DSC: no figuraba','clima: no figura']) assert.ok(leer(prox).includes(x),x);
  assert.doesNotMatch(leer(prox), new RegExp(c+' a '+d));
  assert.doesNotMatch(leer(fisico), /Referencia local:/);
  assert.ok(leer(tercero).includes('Referencia local: ' + prox.html));
  assert.match(comprobarPdf(informes.leer(prox.pdf)), /Respuesta parcial/);
  const metadata = JSON.parse(Buffer.from(/<!-- TITAN-HISTORIAL-1 [a-f0-9]{64} ([^ ]+) -->$/.exec(leer(prox))[1], 'base64').toString('utf8'));
  assert.deepEqual(metadata, { origen:'demo', modulos:[
    {id:'motor',estado:'Respuesta parcial',averias:2,sha256:b},
    {id:'cuadro',estado:'Respuesta parcial',averias:null,sha256:d},
    {id:'dsc',estado:'No comprobado',averias:null,sha256:null}
  ]});
});
test('historial rechaza informes ajenos, alterados, renombrados y sin origen claro', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'Titan historial '));
  t.after(() => fs.rmSync(root,{recursive:true,force:true}));
  let minuto = 40;
  const informes = crearInformes({ root, clock:() => new Date(2026,11,20,20,minuto).getTime() });
  const entrada = {origen:'demo',modulos:[{id:'motor',estado:'ok',averias:[]}]};
  const real = informes.vehiculo(entrada);
  const archivo = path.join(root, real.html);
  const original = fs.readFileSync(archivo,'utf8');
  fs.writeFileSync(archivo, original.replace('INFORME LOCAL','INFORME ALTERADO'));
  fs.writeFileSync(path.join(root,real.html.replace('2040','2041')),original);
  const sinOrigen = informes.vehiculo({modulos:entrada.modulos});
  assert.doesNotMatch(informes.leer(sinOrigen.html).toString(), /TITAN-HISTORIAL-1/);
  minuto = 42;
  assert.doesNotMatch(informes.leer(informes.vehiculo(entrada).html).toString(), /Referencia local:/);
});

test('cada página PDF reserva espacio al antetítulo y al título; anexo técnico en letra menor', (t) => {
  const informes = instancia(t);
  const a = informes.vehiculo({
    origen: 'demo',
    modulos: [{
      id: 'motor', nombre: 'Motor', estado: 'ok',
      averias: Array.from({length: 50}, (_, i) =>
        ({codigo: String(i), texto: 'Lambdasonde: Leitungsunterbrechung, sporadisch', frecuencia: 2})),
    }],
  });
  const pdf = comprobarPdf(informes.leer(a.pdf));
  const paginas = [...pdf.matchAll(/\nstream\n([\s\S]*?)endstream/g)];
  assert.ok(paginas.length > 1);
  for (const [, pagina] of paginas) {
    const [, antetitulo, titulo] = /\/F2 11 Tf 1 0 0 1 44 (\d+) Tm .*?\n.*?\/F2 20 Tf 1 0 0 1 44 (\d+) Tm/.exec(pagina);
    assert.ok(Number(antetitulo) - Number(titulo) >= 26);
  }
  assert.match(pdf, /\/F1 8 Tf.*Lambdasonde/);
});

test('proveniencia de la tensión en informe: solo DME o manual, sin duplicados de Motor', (t) => {
  const informes = instancia(t);
  const modulos = [{
    id: 'motor', nombre: 'Motor', estado: 'ok', datosVivos: { 'Tensión': '13.8 V', 'Régimen': '750 rpm' },
  }];
  for (const [origen, nombre] of [['dme', 'DME'], ['manual', 'manual']]) {
    const n = informes.vehiculo({ origen: 'demo', modulos, tension: {valor: 12.2, origen} });
    const h = informes.leer(n.html).toString('utf8');
    assert.match(h, new RegExp(origen === 'dme' ? 'Tensión de batería: 12,2 V, leída por la centralita del motor' : 'Tensión de batería: 12,2 V · ' + nombre));
    assert.equal((h.match(/Tensión/g) || []).length, 1);
    assert.doesNotMatch(h, /13.8 V/);
  }
  const n = informes.vehiculo({ origen: 'demo', modulos, tension: { valor: 12.2, origen: 'otro' } });
  assert.doesNotMatch(informes.leer(n.html).toString('utf8'), /Tensión de batería:/);
});


test('informe de GM5 y LSZ conserva identificación, procedencia y semana sin afirmar LIN', async t => {
  const {recogerVehiculo} = require('../escritorio/recoger-vehiculo.cjs');
  const catalogo = ['luces','confort'].map(id=>({
    id,nombre:id === 'luces' ? 'Luces LSZ' : 'Confort GM5',
    acciones: [{id:'identificar'},{id:'leer-averias'}],
  }));
  const requests = [];
  const entrada = await recogerVehiculo({
    catalogo,
    ejecutar: async req => {
      requests.push(req);
      const base = {modulo:req.modulo,modo:req.modo,accion:req.accion};
      if(req.accion === 'identificar'){
        return {...base, variante:req.modulo==='luces'?'LSZ':'ZKE5',
          origenVariante:'resolución por grupo simulada',
          identidad:req.modulo==='luces'?{ID_COD_INDEX:'03'}:[
            {clave:'ID_COD_INDEX',valor:'05'},
            {clave:'ID_VARIANTE',valor:'ZKE5_HIGH'},
            {clave:'ID_FG_NR',valor:'OCULTAR123'},
          ],
        };
      }
      return {...base, averias:[],metaAverias:{semana:'53',ano:'2020'}};
    },
  });
  assert.equal(requests.length,4);
  assert.ok(requests.every(x=>x.modo==='demo'&&!x.confirmado));
  assert.equal(entrada.modulos[1].identificacion.ID_FG_NR,undefined);
  assert.equal(entrada.modulos[0].metaAverias,undefined);
  const informes = instancia(t);
  const r = informes.vehiculo(entrada);
  const html = informes.leer(r.html).toString('utf8');
  const [principal, ...anexos] = html.split('<section class="tecnica">');
  const anexo = anexos.join('');
  assert.match(anexo, /origenVariante: resolución por grupo simulada/);
  assert.match(anexo, /ID_VARIANTE: ZKE5_HIGH/);
  assert.match(anexo, /ID_COD_INDEX: 05/);
  assert.doesNotMatch(principal, /ID_VARIANTE|ID_COD_INDEX|origenVariante/);
  for(const texto of ['Datos simulados', 'Referencia de diagnóstico: LSZ', 'Referencia de diagnóstico: ZKE5',
    'Índice de codificación: 05', 'Índice de codificación: 03',
    'Tipo de módulo: confort',
    'Último borrado de averías: semana 53 de 2020.']){
    assert.ok(html.includes(texto),texto);
  }
  assert.doesNotMatch(html,/OCULTAR123|LIN: Presente/);
  assert.match(comprobarPdf(informes.leer(r.pdf)), /semana 53 de 2020/);
  entrada.modulos[1].identificacion.ID_VARIANTE = 'ZKE5_LOW_LIN';
  entrada.modulos[1].metaAverias = {semana:53,ano:2021};
  const invalid = informes.leer(informes.vehiculo(entrada).html).toString('utf8');
  assert.match(invalid,/Último borrado de averías: no consta una fecha válida/);
  assert.doesNotMatch(invalid,/semana 53 de 2021/);
  assert.match(invalid,/Tipo de módulo: básico, con LIN/);
  assert.doesNotMatch(invalid,/Presente según ID_VARIANTE/);
});

test('no convierte averías no confirmadas en cero o lista y conserva la fuente de las confirmadas', t => {
  const informes = instancia(t);
  const a = informes.vehiculo({ origen:'demo',modulos:[
    {id:'luces',nombre:'Luces',estado:'parcial',estadoLecturaAverias:'sin confirmar en el coche',averias:[{codigo:'12345',tipo:'statisch'}]},
    {id:'dsc',nombre:'Frenos',estado:'ok',identificacion:{variante:'dsc'},datosVivos:{'Rueda delantera izquierda':'30 km/h'}},
    {id:'motor',nombre:'Motor',estado:'ok',averias:[{codigo:'11',tipo:'sporadisch',presente:false},{codigo:'22'}],copia:{verificada:true,sha256:'f'.repeat(64)}},
  ]});
  const html = informes.leer(a.html).toString('utf8');
  const [principal, ...anexos] = html.split('<section class="tecnica">');
  assert.equal((principal.match(/Averías: lectura no confirmada en este módulo/g) || []).length, 2);
  assert.doesNotMatch(html, /12345|Sin averías registradas/);
  assert.match(principal, /Referencia de diagnóstico: sin dato/);
  assert.doesNotMatch(principal, /Referencia de diagnóstico: dsc/);
  assert.match(principal, /Velocidad de la rueda delantera izquierda/);
  assert.match(principal, /Copia guardada: f{12}<\/li>/);
  assert.doesNotMatch(principal, /f{64}/);
  const anexo = anexos.join('');
  assert.match(anexo, /Datos de TITÁN/);
  assert.match(anexo, /SHA-256\): f{64}/);
  assert.match(anexo, /Fuente del estado «Intermitente»: tipo: sporadisch/);
  assert.doesNotMatch(anexo, /22 · Fuente del estado/);
  const pdf = informes.leer(a.pdf).toString('ascii');
  assert.match(pdf, /P\\341gina 1 de [1-9]/);
});

test('D1 es solo interpretación declarada: serie, inmo-off y sin-dato', async (t) => {
  const { recogerVehiculo } = require('../escritorio/recoger-vehiculo.cjs');
  const catalogo = [
    { id: 'motor', nombre: 'Motor', acciones: [{ id: 'identificar' }, { id: 'leer-averias' }] },
    { id: 'ews', nombre: 'Inmovilizador', acciones: [{ id: 'identificar' }] },
  ];
  const informes = instancia(t);
  const runs = [];
  for (const [valor, modo, evidencia, contradiccion] of [
    ['serie','demo','serie',false],
    ['serie','demo','inmo-off',true],
    ['inmo-off','demo','serie',true],
    ['sin-dato','demo','inmo-off',false],
    ['inmo-off','fisico','serie',false],
  ]) {
    const trabajos = [];
    const dato = await recogerVehiculo({
      catalogo, modo, inmovilizador: valor, confirmado: true,
      ejecutar: async (solicitud) => {
        trabajos.push(solicitud.modulo + ':' + solicitud.accion);
        assert.equal(Object.hasOwn(solicitud,'inmovilizador'),false);
        if (solicitud.modulo === 'ews') {
          if (valor === 'serie' && evidencia === 'serie')
            return { ...solicitud, identidad: {ID_BMW_NR:'7770001'},
              copia: {sha256:'f'.repeat(64)} };
          throw Error('Sin respuesta del módulo simulado.');
        }
        const base = { ...solicitud };
        return solicitud.accion === 'identificar'
          ? { ...base, identidad: { ID_BMW_NR: '1234567' }, perfilInmovilizadorSimulado:evidencia }
          : { ...base, averias: [
            { codigo: '16', texto: 'EWS: Kommunikation', frecuencia: 1 },
            { codigo: '17', texto: 'Otra avería', frecuencia: 1 },
          ] };
      },
    });
    runs.push(trabajos);
    assert.deepEqual(Object.keys(dato.inmovilizador),['valor','etiqueta','contradiccion','ewsNoAplica']);
    assert.equal(dato.inmovilizador.valor, valor);
    assert.equal(dato.inmovilizador.contradiccion, contradiccion);
    assert.equal(dato.inmovilizador.ewsNoAplica, valor === 'inmo-off');
    assert.equal(dato.modulos[1].estado, valor === 'serie' && evidencia === 'serie' ? 'parcial' : 'sin respuesta');
    assert.deepEqual(dato.modulos[0].averias.map(f=>f.esperableInmoOff),[valor==='inmo-off',false]);
    const generado = informes.vehiculo(dato);
    const html = informes.leer(generado.html).toString('utf8');
    assert.equal(html.includes('No aplica: coche con Inmo off'), valor === 'inmo-off');
    assert.equal(html.includes('Esperable con Inmo off'), valor === 'inmo-off');
    assert.equal(html.includes('el escenario simulado contradice el perfil declarado'), contradiccion);
    const [cuerpo, anexo] = html.split('<section class="tecnica">');
    assert.match(cuerpo, /Inmovilizador: sin comunicación entre la DME y el EWS/);
    assert.doesNotMatch(cuerpo, /EWS: Kommunikation/);
    assert.match(anexo, /EWS: Kommunikation/);
    if(valor === 'inmo-off') assert.match(html, /Respuesta original: Sin respuesta/);
    assert.match(informes.leer(generado.pdf).toString('ascii'), /Inmovilizador:/);
  }
  assert.ok(runs.every(trabajos => JSON.stringify(trabajos) === JSON.stringify(runs[0])));
});
