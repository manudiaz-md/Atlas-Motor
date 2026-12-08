"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { start } = require("../escritorio/titan.cjs");
const os=require("node:os"),path=require("node:path"),fs=require("node:fs/promises");
test("servidor local: interfaz, puertos y rechazo de operaciones no autorizadas",async(t)=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),"titan-ui-"));
  let downloads=0;
  const {server,url}=await start(dir,{
    listPorts:async()=>({ports:["COM3"],platform:"windows"}),
    fetchEmulator:async()=>{downloads++;throw Error("no se debe descargar");}
  });
  t.after(async()=>{server.closeAllConnections();await new Promise(r=>server.close(r));await fs.rm(dir,{recursive:true,force:true});});
  assert.equal(server.address().address,"127.0.0.1");
  const home=await (await fetch(url)).text();
  const key=home.match(/name="titan-session" content="([a-f0-9]{64})"/)?.[1];
  assert.ok(key);
  const html=await (await fetch(url+"Performance.html")).text();
  assert.ok(html.includes('id="desktop-emular"')&&html.includes(key));
  assert.equal((await fetch(url+"escritorio/titan.cjs")).status,404);
  assert.equal((await fetch(url+"escritorio-ui.js")).status,200);
  let request=(p,headers={},body)=>fetch(url+"api/"+p,{method:"POST",headers,body});
  let headers={Origin:new URL(url).origin,"X-Titan-Session":key};
  assert.equal((await request("puertos")).status,403);
  assert.equal((await request("puertos",{...headers,Origin:"https://example.test"})).status,403);
  assert.deepEqual(await (await request("puertos",headers)).json(),{ports:["COM3"],platform:"windows"});
  assert.equal((await request("grabar",headers)).status,404);
  assert.equal((await request("emular",{...headers,"Content-Type":"application/octet-stream"},Buffer.alloc(10))).status,400);
  const invalid=await request("emular",{...headers,"Content-Type":"application/octet-stream"},Buffer.alloc(1048576));
  assert.equal(invalid.status,422);
  assert.match((await invalid.json()).error,/checksums/i);
  assert.equal(downloads,0);
});
