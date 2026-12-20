'use strict';
const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {randomBytes}=require('node:crypto');
const bridge=require('./escritorio/bridge.cjs');
const voltaje=require('./escritorio/voltaje.cjs');
function start(){
 const key=randomBytes(32).toString('hex');
 let busy=false;
 const server=http.createServer(async(req,res)=>{
  const host='127.0.0.1:'+server.address().port;
  const send=(code,msg,type='application/json')=>{
   res.writeHead(code,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"});
   res.end(Buffer.isBuffer(msg)?msg:JSON.stringify(msg));
  };
  if(req.headers.host!==host)return send(403,{});
  if(req.method==='GET'){
   if(req.url==='/')return send(200,Buffer.from(fs.readFileSync(path.join(__dirname,'escritorio/panel.html'),'utf8').replace('__SESSION__',key).replace('__LECTURA__',voltaje.requisito).replace('__TALLER_NIVELES__',()=>require('./escritorio/taller-vista.cjs').html())),'text/html; charset=utf-8');
   let name;try{name=decodeURIComponent(req.url.slice(1))}catch{return send(400,{})}
   const m=/^(?:media\/)?[\p{L}\d _.-]+\.(html|js|svg|jpg|webp|mp4)$/u.exec(name);
   if(!m||name.startsWith('.')||name.includes('..'))return send(404,{});
   const file=path.join(__dirname,name);
   if(!fs.existsSync(file)||fs.lstatSync(file).isSymbolicLink())return send(404,{});
   return send(200,fs.readFileSync(file),{html:'text/html; charset=utf-8',js:'text/javascript',svg:'image/svg+xml',jpg:'image/jpeg',webp:'image/webp',mp4:'video/mp4'}[m[1]]);
  }
  if(req.method!=='POST'||req.headers.origin!=='http://'+host||req.headers['x-session']!==key||req.headers['content-length']!=='0'||req.headers['transfer-encoding'])return send(403,{});
  if(busy)return send(409,{error:'Operación en curso'});
  busy=true;
  try{
   const demos={'/demo/ident':-1,'/demo/fallos/0':0,'/demo/fallos/1':1,'/demo/fallos/3':3};
   if(Object.hasOwn(demos,req.url)){
    const count=demos[req.url],job=count<0?'IDENT':'FS_LESEN';
    const {unit,simulate}=require('./escritorio/policy.cjs');
    const sample={job,unit,origin:'sintetico',JOB_STATUS:'SIMULADO',exit:0,error:0,complete:true};
    if(count<0)sample.identity={ID_BMW_NR:'1234567',ID_HW_NR:1,ID_SW_NR:'0100',ID_COD_INDEX:'02',ID_DIAG_INDEX:'03'};
    else{
     sample.F_ANZ_NR=count;
     sample.faults=Array.from({length:count},(_,i)=>({F_ORT_NR:17+i,F_ORT_TEXT:'Fallo ficticio '+(i+1),F_HFK:i+2,
      F_ART1_TEXT:i%2?'Permanente':'Intermitente',F_VORHANDEN:i%2}));
    }
    const example=simulate(job,sample);
    return example?send(200,example):send(500,{error:'Ejemplo simulado inválido.'});
   }

   if(req.url==='/estado'){
    const [c,ok]=await Promise.all([require('./escritorio/cables.cjs')(),bridge.check()]);
    return send(200,{pa:c.pa!=null,k:c.k===0,ok});
   }
   if(req.url==='/inpa')return send(200,await require('./escritorio/inpa.cjs')(true));
   if(['/ncs','/winkfp','/tool32'].includes(req.url))return send(200,await require('./escritorio/utilidades.cjs')(req.url.slice(1)));
   const job=req.url==='/dme/ident'?'IDENT':null;
   if(!job||req.headers['x-confirm']!=='K+DCAN-'+job)return send(403,{error:'Bloqueado'});
   if(!voltaje.lectura(req.headers['x-voltaje']))return send(422,{error:'Se requiere '+voltaje.requisito+'.'});
   return send(403,{error:'Lectura física pendiente de captura y revisión.'});
  }catch{return send(503,{error:'Windows no pudo completar la operación.'})}
  finally{busy=false}
 });
 server.listen(0,'127.0.0.1',()=>{
  const url='http://127.0.0.1:'+server.address().port+'/';
  console.log(url);
  if(require.main===module)void require('./escritorio/browser.cjs')(url);
 });
 return server;
}
if(require.main===module)start();
module.exports=start;
