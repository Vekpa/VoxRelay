import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import {normalizePhoneNumber,addDaysToDateOnly,parseZonedDateTime} from '../shared/booking.js';
import '../scripts/test-whatsapp-support.js';

test('Uklanja razmake i zagrade iz međunarodnog broja',()=>{
  assert.equal(normalizePhoneNumber('+1 (202) 555-0123'),'+12025550123');
});
test('Rezervacije preko prijestupnog dana i promjene sata',()=>{
  assert.equal(addDaysToDateOnly('2028-02-28',1),'2028-02-29');
  const at = day=>parseZonedDateTime(day,'10:00','Europe/Zagreb');
  assert.equal(at('2026-03-29')-at('2026-03-28'),23*3600000);
});

async function service(t,name,secret=''){
  const portServer=createServer().listen(0,'127.0.0.1');
  await once(portServer,'listening');
  const port=portServer.address().port;
  await new Promise(resolve=>portServer.close(resolve));
  const child=spawn(process.execPath,[name+'/app.js'],{env:{
    PATH:process.env.PATH,SystemRoot:process.env.SystemRoot,HOST:'127.0.0.1',PORT:String(port),
    INFOBIP_WEBHOOK_SECRET:secret,INTERNAL_API_TOKEN:'',INFOBIP_WS_TOKEN:'',
    DOTENV_CONFIG_PATH:'tests/no-local-env',DATABASE_URL:'postgresql://test:test@127.0.0.1:1/test'
  },stdio:'ignore'});
  t.after(async()=>{if(child.exitCode===null){const done=once(child,'exit');child.kill();await done;}});
  const base='http://127.0.0.1:'+port;
  for(let i=0;i<100;i++){
    if(child.exitCode!==null) throw Error(name+' se zaustavio');
    const res=await fetch(base+'/health').catch(()=>null);
    if(res?.ok){assert.equal((await res.json()).service,name);return base;}
    await delay(100);
  }
  throw Error('Servis se nije pokrenuo');
}
test('Bez konfiguracije odbija sve ulazne obavijesti i prekid poziva',async t=>{
  const base=await service(t,'calls-backend');
  for(const path of ['/webhooks/infobip','/webhooks/infobip/sms','/webhooks/infobip/whatsapp','/internal/calls/demo/hangup']){
    const res=await fetch(base+path,{method:'POST'});
    assert.equal(res.status,401,path);
  }
});
test('Prihvaća probni događaj samo uz ispravnu tajnu',async t=>{
  const base=await service(t,'calls-backend','demo-secret');
  for(const [key,status] of [['bad',401],['demo-secret',200]]){
    const res=await fetch(base+'/webhooks/infobip',{method:'POST',headers:{'Content-Type':'application/json','x-voxrelay-webhook-secret':key},body:'{"type":"TEST"}'});
    assert.equal(res.status,status);
  }
});
test('Glasovni servis bez tokena odbija vezu',{timeout:15000},async t=>{
  const base=await service(t,'ws-backend');
  const {default:WS}=await import('../ws-backend/node_modules/ws/wrapper.mjs');
  const ws=new WS(base.replace('http:','ws:')+'/ws/infobip');
  const [,response]=await once(ws,'unexpected-response');
  response.resume();
  assert.equal(response.statusCode,401);
});
