'use strict';
// Local inventory only. No USB transfers or diagnostic commands.
function inventory({pa,service,k}) {
  const detected=Number.isInteger(pa);
  const ready=pa===0 && /^winusb$/i.test(service);
  return {detected,ready,port:k===0,
    message:(detected?'Adaptador detectado · BMW Scanner 0333:0137':'BMW Scanner ausente')+
      (ready?' · WinUSB':detected?' · Revisar controlador':'')+
      '\nConexión al módulo · sin comprobar\nLectura verificada · pendiente'};
}
function allow(path,headers) {
  if(headers['transfer-encoding'] || headers['content-length']!=='0')return false;
  if(path==='/api/scanner/estado')return true;
  return path==='/api/bmw/leer/MS430DS0' &&
    headers['x-titan-read']==='MS430DS0' && headers['x-titan-cable']==='K+DCAN';
}
module.exports={inventory,allow};
if(require.main===module){
  const assert=require('node:assert/strict');
  const h={'content-length':'0','x-titan-read':'MS430DS0','x-titan-cable':'K+DCAN'};
  const dme='/api/bmw/leer/MS430DS0';
  assert(allow(dme,h));
  assert(allow('/api/scanner/estado',h));
  for(const bad of ['/api/scanner','/api/scanner/clear','/api/scanner/write','/api/scanner/raw',dme+'?job=write','/api/bmw/leer/DSC_60'])
    assert(!allow(bad,h));
  assert(!allow(dme,{...h,'x-titan-cable':'PA Soft'}));
  assert(!allow(dme,{...h,'content-length':'1'}));
  assert(!inventory({k:0}).detected);
  assert(!inventory({pa:28,service:'WinUSB'}).ready);
  assert(!inventory({pa:0,service:'other'}).ready);
  assert(inventory({pa:0,service:'WinUSB'}).ready);
  console.log('14 checks passed');
}
