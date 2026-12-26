const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),p=require('node:path');
for(const state of ['ausente','alterado','config ausente','config rota'])test('Node '+state+' sin recurrir a PATH',{skip:process.platform!=='win32'},()=>{
 const dir=fs.mkdtempSync(p.join(require('node:os').tmpdir(),'titan-node-'));
 fs.copyFileSync(p.join(__dirname,'../Abrir TITAN.cmd'),p.join(dir,'start.cmd'));
 fs.mkdirSync(p.join(dir,'runtime'));fs.mkdirSync(p.join(dir,'app'));
 fs.mkdirSync(p.join(dir,'escritorio'));
 if(state!=='config ausente')fs.copyFileSync(p.join(__dirname,'../escritorio/config.json'),p.join(dir,'escritorio/config.json'));
 if(state==='config rota')fs.writeFileSync(p.join(dir,'escritorio/config.json'),'{mal');
 if(state!=='ausente')fs.writeFileSync(p.join(dir,'runtime/node.exe'),'invalid');
 fs.writeFileSync(p.join(dir,'app/iniciar.cjs'),"console.log('PATH_FALLBACK')");
 const r=require('node:child_process').spawnSync(process.env.ComSpec,['/d','/c','.\\start.cmd'],{cwd:dir,input:'\n',encoding:'utf8',timeout:15000,windowsHide:true});
 a.equal(r.status,1);a.match(r.stdout,state==='ausente'?/Falta runtime/:/Integridad/);a.doesNotMatch(r.stdout,/PATH_FALLBACK/);
});
