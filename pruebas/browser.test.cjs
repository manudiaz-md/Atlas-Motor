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
