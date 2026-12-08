"use strict";
const http = require("node:http");
const fs = require("node:fs");
const fsp = fs.promises;
const path = require("node:path");
const { execFile, spawn } = require("node:child_process");
const { createHash, randomBytes } = require("node:crypto");
const { promisify } = require("node:util");
const run = promisify(execFile);
const ROOT = path.resolve(__dirname, "..");
const SIZE = 512 * 1024;
const PANEL_EMULACION = `<div id="desktop-emulacion" hidden><button class="button" type="button" id="desktop-emular">Ejecutar emulación local</button> <button class="button" type="button" id="desktop-emulacion-guardar" disabled>Descargar informe</button><p id="desktop-emulacion-estado" role="status"></p><p id="desktop-emulacion-carpeta"></p></div>`;
const ASSET = {
  win32: ["win", "963ec38facd9ea5fb5604f0293d2d6f728915f5cd7627a2f15d8a4333ebcb50c"],
  linux: ["linux", "6836344371dae80f10a9b0dfb160fd71ae139dae816628ed68db2e404f07eeac"],
};
const MIME = { ".html":"text/html; charset=utf-8", ".js":"text/javascript; charset=utf-8", ".jpg":"image/jpeg", ".webp":"image/webp", ".png":"image/png", ".mp4":"video/mp4", ".trc":"text/plain; charset=utf-8", ".csv":"text/csv; charset=utf-8", ".txt":"text/plain; charset=utf-8", ".md":"text/plain; charset=utf-8", ".json":"application/json; charset=utf-8", ".svg":"image/svg+xml" };
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const isSupported = () => process.arch === "x64" && Boolean(ASSET[process.platform]);
async function emulator(dir) {
  if (!isSupported()) throw Error("El emulador solo esta disponible para Windows y Linux x64.");
  const [platform, expected] = ASSET[process.platform];
  const filename = path.join(dir, "MS43Emulator-v0.2.0-" + platform + "-x64.zip");
  try {
    const stat = await fsp.lstat(filename);
    if (!stat.isFile() || stat.size > 48 * 1024 ** 2 || sha(await fsp.readFile(filename)) !== expected)
      throw Error("La copia local del emulador no supera la comprobacion SHA-256.");
    return filename;
  } catch (e) { if (e.code !== "ENOENT") throw e; }
  const url = "https://github.com/raph559/MS43_EMULATOR/releases/download/v0.2.0/" + path.basename(filename);
  let response;
  try { response = await fetch(url, { signal: AbortSignal.timeout(90000) }); }
  catch { throw Error("No se pudo descargar el emulador oficial. Revisa la conexion y vuelve a intentar."); }
  if (!response.ok || !response.body) throw Error("No se pudo descargar el emulador oficial.");
  let size = 0; const chunks = [];
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > 48 * 1024 ** 2) throw Error("La descarga excede el limite previsto.");
    chunks.push(chunk);
  }
  const bytes = Buffer.concat(chunks);
  if (sha(bytes) !== expected) throw Error("La descarga del emulador no coincide con su SHA-256. No se ejecutara.");
  await fsp.writeFile(filename, bytes, { flag: "wx", mode: 0o600 });
  return filename;
}
async function ports() {
  if (process.platform !== "win32") return { ports:[], platform:"no-windows" };
  const ps = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  const { stdout } = await run(ps, ["-NoProfile", "-NonInteractive", "-Command", "[System.IO.Ports.SerialPort]::GetPortNames()"], { timeout:8000, windowsHide:true, maxBuffer:8192 });
  return { ports:[...new Set(stdout.split(/\s+/).filter(x=>/^COM[1-9]\d{0,3}$/i.test(x)))].sort(), platform:"windows" };
}
function start(data, { fetchEmulator=emulator, listPorts=ports, runFile=run, identify=require("./diagnostico.cjs").identificar }={}) {
  const token = randomBytes(32).toString("hex");
  let active = false, scanning = false;
  const server = http.createServer(async (req,res)=>{
    const send=(status, value)=>{if(!res.headersSent)res.writeHead(status,{"Content-Type":"application/json; charset=utf-8"});res.end(JSON.stringify(value));};
    res.setHeader("X-Content-Type-Options","nosniff");
    res.setHeader("Referrer-Policy","same-origin");
    res.setHeader("X-Frame-Options","DENY");
    res.setHeader("Content-Security-Policy","frame-ancestors 'none'");
    res.setHeader("Cache-Control","no-store");
    let origin="http://127.0.0.1:"+server.address().port;
    if(req.headers.host!==origin.slice(7)) return send(403,{error:"Origen no autorizado."});
    try {
      if(req.url.startsWith("/api/")){
        const sameOrigin = req.headers.origin===origin ||
          (req.headers.origin===undefined && req.headers["sec-fetch-site"]==="same-origin");
        if(req.method!=="POST"||!sameOrigin||req.headers["x-titan-session"]!==token) return send(403,{error:"Origen no autorizado."});
        if(req.url==="/api/puertos"){
          if(req.headers["transfer-encoding"]||Number(req.headers["content-length"]||0)!==0)return send(400,{error:"Peticion no valida."});
          try { return send(200, await listPorts()); } catch { return send(502,{error:"Windows no pudo enumerar los puertos COM."}); }
        }
        if(req.url==="/api/identificar"){
          if(scanning)return send(409,{error:"Ya hay una lectura en curso."});
          if(req.headers["transfer-encoding"]||req.headers["content-type"]!=="text/plain"||!/^([4-7])$/.test(req.headers["content-length"]||""))
            return send(400,{error:"Petición de diagnóstico no válida."});
          scanning=true;
          try{
            let port="";
            for await(const b of req)port+=b.toString("utf8");
            if(!/^COM[1-9]\d{0,3}$/.test(port))return send(400,{error:"Puerto no válido."});
            return send(200,await identify(port,data,{listPorts}));
          }catch(e){return send(422,{error:e.message.slice(0,500)});}
          finally{scanning=false;}
        }
        if(req.url!=="/api/emular")return send(404,{error:"Accion no disponible."});
        if(active)return send(409,{error:"Ya hay una emulacion en curso."});
        if(req.headers["content-type"]!=="application/octet-stream"||req.headers["content-length"]!==String(2*SIZE)||req.headers["transfer-encoding"])
          return send(400,{error:"Se requieren dos BIN completos de 512 KiB."});
        active = true;
        let temp;
        try {
          const chunks=[]; let received=0;
          for await(const b of req) { received+=b.length; if(received>2*SIZE)throw Error("Datos no validos."); chunks.push(b); }
          if(received!==2*SIZE) throw Error("Se requieren dos BIN completos de 512 KiB.");
          const buf=Buffer.concat(chunks);
          const a=buf.subarray(0,SIZE),b=buf.subarray(SIZE);
          const { checkPair }=require("../herramientas/emular.cjs");
          checkPair(a,b);
          await fsp.mkdir(data,{recursive:true,mode:0o700});
          const target=await fsp.mkdtemp(path.join(data,"Sesion-"));
          temp=await fsp.mkdtemp(path.join(data,"Temporal-"));
          const original=path.join(temp,"original.bin"),candidate=path.join(temp,"candidato.bin"),evidence=path.join(target,"Informe de emulacion.json");
          await Promise.all([fsp.writeFile(original,a,{flag:"wx",mode:0o600}),fsp.writeFile(candidate,b,{flag:"wx",mode:0o600})]);
          const emulatorPath=await fetchEmulator(data);
          await runFile(process.execPath,[path.join(ROOT,"herramientas","emular.cjs"),original,candidate,emulatorPath,evidence],{windowsHide:true,timeout:650000,maxBuffer:16384});
          const result=JSON.parse(await fsp.readFile(evidence,"utf8"));
          if(result.huellaOriginal!==sha(a)||result.huellaCandidato!==sha(b)||result.escrituraPermitida!==false)throw Error("El informe no corresponde a los archivos auditados.");
          return send(200,{ evidence:result, localFolder:target });
        } catch(e) { return send(422,{error:e.stderr?.trim().slice(0,500)||e.message}); }
        finally { active=false; if(temp)await fsp.rm(temp,{recursive:true,force:true}).catch(()=>{}); }
      }
      if(req.method!=="GET"&&req.method!=="HEAD") return send(405,{error:"Metodo no aceptado."});
      let rel=decodeURIComponent(req.url.split("?")[0]).replace(/^\//,"");
      if(!rel)rel="TITÁN.html";
      const topOk=/^[\p{L}\p{N} _-][\p{L}\p{N} _.-]*\.(?:html|js|md)$/iu.test(rel);
      const nestedOk=/^(?:media|docs|ejemplos)\/[\p{L}\p{N} _/().-]+$/u.test(rel)&&!rel.split("/").some(part=>part===".."||part.startsWith("."));
      const type=MIME[path.extname(rel).toLowerCase()];
      if(!(topOk||nestedOk)||!type)return send(404,{error:"Archivo no disponible."});
      const full=path.join(ROOT,rel);
      let file;
      try{file=await fsp.open(full,"r");}catch{return send(404,{error:"Archivo no disponible."});}
      try{
        const st=await file.stat();
        if(!st.isFile())return send(404,{error:"Archivo no disponible."});
        if(rel==="Performance.html"||rel==="TITÁN.html"){
          let content=await file.readFile("utf8");
          if(rel==="Performance.html"){
            content=content.replace("<title>",'<meta name="titan-session" content="titan-desconectado"><title>')
              .replace('<ol><li id="prev-auditoria"',PANEL_EMULACION+'<ol><li id="prev-auditoria"');
          }
          const html=content
            .replace('content="titan-desconectado"','content="'+token+'"')
            .replace("connect-src 'none'","connect-src 'self'")
            .replace("script-src 'unsafe-inline'","script-src 'self' 'unsafe-inline'")
            .replace("</html>",'<script src="escritorio-ui.js"></script></html>');
          res.writeHead(200,{"Content-Type":type});res.end(req.method==="HEAD"?undefined:html);return;
        }
        res.writeHead(200,{"Content-Type":type,"Content-Length":st.size});
        res.end(req.method==="HEAD"?undefined:await file.readFile());
      } finally {await file.close();}
    }catch{if(!res.headersSent)send(500,{error:"Error local de TITAN."});else res.end();}
  });
  server.requestTimeout=30000;
  return new Promise((resolve,reject)=>{
    server.once("error",reject);
    server.listen(0,"127.0.0.1",()=>resolve({server, url:"http://127.0.0.1:"+server.address().port+"/"}));
  });
}
if(require.main===module){
  if(process.platform==="win32"&&!process.env.LOCALAPPDATA)throw Error("LOCALAPPDATA no disponible.");
  const data=process.platform==="win32"?path.join(process.env.LOCALAPPDATA,"TITAN","Sesiones"):path.join(require("node:os").homedir(),".titan","sesiones");
  start(data).then(({url})=>{
    if(process.platform!=="win32")return console.log(url);
    const exe=path.join(process.env.SystemRoot||"C:\\Windows","System32","rundll32.exe");
    const child=spawn(exe,["url.dll,FileProtocolHandler",url],{windowsHide:true,stdio:"ignore"});
    child.on("error",()=>console.error("Abre TITAN en "+url));
  }).catch(()=>{console.error("No se pudo iniciar TITAN.");process.exitCode=1;});
}
module.exports={start,emulator};
