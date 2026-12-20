const assert=require("node:assert/strict");const fs=require("node:fs");const vm=require("node:vm");const test=require("node:test");
const html=fs.readFileSync(require("node:path").join(__dirname,"..","paginas/evaluacion.html"),"utf8");
const ctx=vm.createContext({});vm.runInContext(html.match(/<script id="rules">([\s\S]*?)<\/script>/)[1],ctx);
const v=ctx.verdict;const base={alarm:"no",pressure:"0,8",gauge:true,hot:true,oilEvidence:"Hoja de taller 1",checks:Object.fromEntries(["static","mechanical","fuel","road"].map(id=>[id,{state:"ok",evidence:"Registro ficticio"}]))};
test("registros completos: nunca da veredicto apto para circular",()=>assert.equal(v(base).label,"Sin alertas en las pruebas registradas"));
test("presión crítica domina resultados normales",()=>assert.equal(v({...base,pressure:"0,3"}).label,"Detener la prueba"));
test("en frío o sin manómetro no juzga el número",()=>{assert.equal(v({...base,pressure:"0,3",hot:false}).label,"No concluyente");assert.equal(v({...base,gauge:false}).label,"No concluyente")});
test("testigo rojo con el resto vacío detiene la prueba",()=>assert.equal(v({alarm:"si"}).label,"Detener la prueba"));
test("sin conducción o sin evidencia no hay veredicto favorable",()=>assert.equal(v({...base,checks:{...base.checks,road:{state:"ok",evidence:" "}}}).label,"No concluyente"));
test("falla de inyección no prueba inyector dañado y pide revisión",()=>assert.equal(v({...base,checks:{...base.checks,fuel:{state:"alert",evidence:"Corrección de mezcla fuera de rango"}}}).label,"Requiere revisión"));
test("un número ambiguo no se computa",()=>assert.equal(v({...base,pressure:"0.6.1"}).label,"No concluyente"));

test("alerta crítica: primero parar, sin sugerir recorrido",()=>{const p=v({...base,pressure:"0,3"}).plan;assert.match(p[0].text,/Detén/);assert.ok(p[0].refs.includes("manual"));assert.equal(p.some(s=>/registra a velocidad/.test(s.text)),false)});
test("sin presión confirmada pospone conducción",()=>{const p=v({...base,gauge:false,checks:{...base.checks,road:{state:""}}}).plan;assert.ok(p.some(s=>s.refs.includes("oil")));assert.ok(p.some(s=>/Pospón/.test(s.text)))});
test("mezcla anómala pide contraste sin ordenar cambiar inyectores",()=>{const p=v({...base,checks:{...base.checks,fuel:{state:"alert",evidence:"Mezcla"}}}).plan;assert.ok(p.some(s=>/antes de atribuir/.test(s.text)&&s.refs.includes("fuel")))});
