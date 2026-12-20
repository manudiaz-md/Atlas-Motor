'use strict';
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
    {nombre:'Motor',estado:'ok',identificacion:{variante:'MS43',ID_BMW_NR:'1234567',ID_HW_NR: 32,ID_SW_NR: 33},averias:[
      {codigo:'145',activa:true,aleman:'Kurzschluss nach Masse',traduccion:'Cortocircuito a masa',frecuencia:3},
      {codigo:'155',activa:false,aleman:'sporadisch',frecuencia:1},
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
  for (const palabra of ['Datos simulados', '1 de 4 módulos', '1 activas confirmadas', '1 sin estado confirmado', 'MS43', '1234567', 'Kurzschluss nach Masse','Traducción orientativa','750 rpm','Respuesta parcial','Sin comunicación','Climatización','No comprobado','Banco 1: 0','Caja: manual','BIN: ejemplo','Lectura de la IA']) assert.ok(html.includes(palabra), palabra);
  const p = comprobarPdf(informes.leer(nombres.pdf));
  assert.match(p, /\/Count [2-9]/);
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
  const identificadorFicticio = 'ZZZ12345678901234';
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
