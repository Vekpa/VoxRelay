import {randomBytes} from 'node:crypto';
import {writeFileSync,readFileSync} from 'node:fs';
const path = new URL('../.env', import.meta.url);
const template = readFileSync(new URL('../.env.example', import.meta.url),'utf8');
try {
  writeFileSync(path,template.replaceAll('GENERATE_RANDOM',()=>randomBytes(32).toString('hex')),{flag:'wx',mode:0o600});
  console.log('Izrađena je datoteka .env. Lokalna lozinka nalazi se u DASHBOARD_ADMIN_PASSWORD.');
} catch(e) {
  if(e.code !== 'EEXIST') throw e;
  console.error('Datoteka .env već postoji. Postavke nisu promijenjene.');
  process.exitCode=1;
}
