"use strict";
(()=>{
  const key=document.querySelector('meta[name="titan-session"]')?.content;
  if(!/^[a-f0-9]{64}$/.test(key||"") || location.protocol!=="http:" || location.hostname!=="127.0.0.1")return;
  const by=id=>document.getElementById(id);
  async function local(endpoint,opts={}){
    const headers={"X-Titan-Session":key,...opts.headers};
    const r=await fetch(endpoint,{method:"POST",headers,body:opts.body});
    const v=await r.json();
    if(!r.ok)throw Error(v.error||"La operación no terminó correctamente.");
    return v;
  }
  const port=by("desktop-puertos");
  if(port){
    by("desktop-conexion").hidden=false;
    const select=by("desktop-diag-com"),diag=by("desktop-diag");
    const result=by("desktop-diag-resultado"),status=by("desktop-diag-estado");
    const sync=()=>{diag.disabled=!select.value||port.disabled;};
    const clear=()=>{result.replaceChildren();status.textContent="";};
    const li=text=>{const x=document.createElement("li");x.textContent=text;result.append(x);};
    select.addEventListener("change",()=>{clear();sync();});
    port.addEventListener("click",async()=>{
      const out=by("desktop-puertos-estado");
      clear();select.replaceChildren(new Option("Selecciona el puerto",""));select.disabled=true;
      port.disabled=true;sync();out.textContent="Consultando a Windows…";
      try{
        const r=await local("/api/puertos");
        out.textContent=r.platform!=="windows"?"La comprobación de puertos requiere Windows.":r.ports.length?"Puertos que ve Windows: "+r.ports.join(", ")+". No confirma qué dispositivo es el K+DCAN ni que responda la centralita.":"Windows no ha devuelto ningún puerto COM.";
        for(const x of r.ports){if(/^COM[1-9]\d{0,3}$/.test(x))select.append(new Option(x,x));}
        select.disabled=select.options.length<2;
      }catch(e){out.textContent=e.message;}finally{port.disabled=false;sync();}
    });
    diag.addEventListener("click",async()=>{
      const com=select.value;
      if(!/^COM[1-9]\d{0,3}$/.test(com))return;
      clear();diag.disabled=true;port.disabled=true;select.disabled=true;
      status.textContent="Leyendo por "+com+". Si es la primera vez, puede tardar mientras descarga el motor oficial.";
      try{
        const r=await local("/api/identificar",{headers:{"Content-Type":"text/plain"},body:com});
        status.textContent="Identificación confirmada por "+r.fuente+" · "+r.puerto+".";
        const labels={VARIANTE:"Variante",FAMILIE:"Familia",BMW_NR:"Referencia BMW",BMW_TEILENUMMER:"Pieza BMW",HW_NR:"Hardware",SW_NR:"Software",HARDWARE_NR:"Hardware",SOFTWARE_NR:"Software",ZUSB:"ZUSB",ZB_NR:"Número de conjunto",CODIERINDEX:"Índice de codificación",DIAGNOSEINDEX:"Índice de diagnóstico",IDENT_NR:"Identificación"};
        for(const [k,v] of Object.entries(r.identificacion))li((labels[k]||k)+": "+v);
        li("Tensión de la centralita: no leída. Escritura bloqueada.");
      }catch(e){status.textContent=e.message;}
      finally{port.disabled=false;select.disabled=false;sync();}
    });
  }
  const btn=by("desktop-emular");
  if(!btn)return;
  by("desktop-emulacion").hidden=false;
  const inputs=[by("prev-original"),by("prev-candidato")];
  const out=by("desktop-emulacion-estado");
  const save=by("desktop-emulacion-guardar");
  let evidence=null, busy=false;
  const reset=()=>{evidence=null;save.disabled=true;out.textContent="";};
  inputs.forEach(i=>i.addEventListener("change",reset));
  btn.addEventListener("click",async()=>{
    if(busy)return;
    const pair=inputs.map(i=>i.files[0]);
    if(pair.some(f=>!f||f.size!==524288)){out.textContent="Selecciona dos BIN completos de 512 KiB.";return;}
    busy=true;btn.disabled=true;reset();
    out.textContent="Verificando los dos BIN y ejecutando la batería local. En el primer uso se descarga el emulador oficial.";
    try{
      const data=await Promise.all(pair.map(f=>f.arrayBuffer()));
      const hashes=await Promise.all(data.map(async d=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",d)),x=>x.toString(16).padStart(2,"0")).join("")));
      const r=await local("/api/emular",{headers:{"Content-Type":"application/octet-stream"},body:new Blob(data)});
      if(pair.some((f,i)=>f!==inputs[i].files[0]))return;
      out.textContent=interpretarEvidencia(r.evidence,hashes)+" Seguridad física no evaluada. Escritura bloqueada.";
      evidence=r.evidence;save.disabled=false;
      by("desktop-emulacion-carpeta").textContent="Informe y evidencias guardados en: "+r.localFolder;
    }catch(e){if(pair.every((f,i)=>f===inputs[i].files[0]))out.textContent=e.message;}
    finally{busy=false;btn.disabled=false;}
  });
  save.addEventListener("click",()=>{
    if(!evidence)return;
    const url=URL.createObjectURL(new Blob([JSON.stringify(evidence,null,2)],{type:"application/json"}));
    const a=document.createElement("a");a.href=url;a.download="TITAN - Evidencia de emulacion.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
  });
})();
