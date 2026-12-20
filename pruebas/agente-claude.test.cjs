'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {test}=require('node:test'),a=require('node:assert/strict');
const {apply}=require('../herramientas/agente claude config.cjs');
const entry={command:'C:\\TITAN\\runtime\\node.exe',args:['C:\\TITAN\\escritorio\\agente\\servidor-mcp.cjs'],env:{NODE_OPTIONS:'',NODE_PATH:''}};
function fixture(t,source){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'titan claude prueba '));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const config=path.join(dir,'claude_desktop_config.json');
 if(source!==undefined)fs.writeFileSync(config,source);
 const run=(mode,override=entry)=>apply({mode,config,entry:override});
 const read=()=>fs.readFileSync(config,'utf8');
 const backups=()=>fs.readdirSync(dir).filter(p=>p.startsWith('TITAN copia Claude ')).map(p=>fs.readFileSync(path.join(dir,p),'utf8'));
 return {run,read,backups,config};
}
test('Claude: instalación opt-in conserva otros ajustes y copia previa exacta',t=>{
 const old='{\n "mcpServers":{"otro":{"command":"otro","args":["x"]}}, "tema":"oscuro"\n}';
 const x=fixture(t,old);
 x.run('instalar');
 a.deepEqual(JSON.parse(x.read()),{mcpServers:{otro:{command:'otro',args:['x']},titan:entry},tema:'oscuro'});
 a.deepEqual(x.backups(),[old]);
 a.match(x.run('instalar').message,/ya está instalado/);
 a.deepEqual(x.backups(),[old]);
 x.run('desinstalar');
 a.deepEqual(JSON.parse(x.read()),JSON.parse(old));
 a.equal(x.backups().length,2);
});
test('Claude: colisión ajena o por mayúsculas no escribe ni crea copia',t=>{
 const old='{"mcpServers":{"TiTAN":{"command":"ajeno"}}}';const x=fixture(t,old);
 a.throws(()=>x.run('instalar'),/ajena/);
 a.throws(()=>x.run('desinstalar'),/no coincide/);
 a.equal(x.read(),old);a.deepEqual(x.backups(),[]);
});
test('Claude: sin recibo, incluso una entrada idéntica no se adopta',t=>{
 const old=JSON.stringify({mcpServers:{titan:entry}});const x=fixture(t,old);
 a.throws(()=>x.run('instalar'),/ajena/);a.throws(()=>x.run('desinstalar'),/no coincide/);a.equal(x.read(),old);
});
test('Claude: la entrada editada y el JSON inválido permanecen intactos',t=>{
 const x=fixture(t,'{"mcpServers":{}}');x.run('instalar');
 const modified=JSON.stringify({mcpServers:{titan:{...entry,args:['otro']}}});
 fs.writeFileSync(x.config,modified);
 a.throws(()=>x.run('desinstalar'),/no coincide/);
 a.equal(x.read(),modified);
 fs.writeFileSync(x.config,'{"privado": invalido}');
 a.throws(()=>x.run('desinstalar'),/JSON/);
 a.equal(x.read(),'{"privado": invalido}');
});
test('Claude: configuración nueva no borra servidores añadidos después',t=>{
 const x=fixture(t);
 x.run('instalar');a.deepEqual(x.backups(),[]);
 const next=JSON.parse(x.read());next.mcpServers.agregado={command:'otro'};fs.writeFileSync(x.config,JSON.stringify(next));
 x.run('desinstalar');
 a.deepEqual(JSON.parse(x.read()),{mcpServers:{agregado:{command:'otro'}}});
});
test('Claude: el instalador no reemplaza configuraciones no habituales',t=>{
 const x=fixture(t,'{"mcpServers":null}');
 a.throws(()=>x.run('instalar'),/mcpServers/);
 a.equal(x.read(),'{"mcpServers":null}');
 a.deepEqual(x.backups(),[]);
});
