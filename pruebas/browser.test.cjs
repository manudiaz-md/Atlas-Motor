const test=require('node:test'),a=require('node:assert/strict'),open=require('../escritorio/browser.cjs');
const env={ProgramFiles:'C:\\PF','ProgramFiles(x86)':'C:\\PF86',LOCALAPPDATA:'C:\\Local',SystemRoot:'C:\\Windows'};
const url='http://127.0.0.1:1234/';
for(let i=0;i<5;i++)test('apertura Windows '+i,async()=>{
 const calls=[],messages=[];
 const ok=await open(url,async(f,args)=>{calls.push([f,args]);if(calls.length===i+1)return true;if(calls.length===1)throw Error();return false},env,m=>messages.push(m));
 a.equal(ok,i<4);a.equal(calls.length,Math.min(4,i+1));
 a.deepEqual(calls.map(([f])=>f.split('\\')[1]),['PF','PF86','Local','Windows'].slice(0,i+1));
 if(i>=3)a.deepEqual(calls[3][1],['url.dll,FileProtocolHandler',url]);
 if(i===4)a.ok(messages[0].includes(url));
});


test('el lanzador solo entrega la clave de un uso al navegador y no la imprime al fallar',async()=>{
 const ouvrir=require('../escritorio/browser.cjs'),assert=require('node:assert/strict');
 const clave='d'.repeat(64),url='http://127.0.0.1:32101/agente/panel?clave='+clave;
 const pushed=[],shown=[];
 await ouvrir(url,async (file,args)=>{pushed.push(args);return false;},{ProgramFiles:'C:\\Program Files',SystemRoot:'C:\\Windows'},s=>shown.push(s));
 assert.ok(pushed.some(args=>args.includes(url)));
 assert.ok(shown.every(s=>!s.includes(clave)));
 await assert.rejects(ouvrir(url.replace('127.0.0.1','localhost')),/URL local/);
 await assert.rejects(ouvrir(url+'&otro=1'),/URL local/);
});
