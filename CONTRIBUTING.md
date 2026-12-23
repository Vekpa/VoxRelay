# Razvoj i doprinosi

Za prijavu problema priloži verziju Node.js, operacijski sustav, korake za ponavljanje, očekivani rezultat i stvarni rezultat. Koristi izmišljene podatke. Za izmjenu poslovnog pravila dodaj test koji opisuje rubni slučaj.

## Lokalna provjera izvornog koda

Pokreni u korijenu projekta s Node.js 24 i npm-om. Za rad s bazom postavi DATABASE_URL u okruženju na vlastitu izoliranu bazu PostgreSQL 17. Nemoj koristiti produkcijsku bazu.

```sh
npm ci --ignore-scripts
npm ci --prefix calls-backend --ignore-scripts
npm ci --prefix ws-backend --ignore-scripts
npm ci --prefix dashboard --ignore-scripts
npm run db:generate
npm run db:validate
npm test
node --test whatsapp-group-reader/test/*.test.js
npm run build --prefix dashboard
```

Testovi za glas i HTTP otvaraju privremene lokalne priključke. Provjere odgovora modela koriste zamjenske odgovore. Testovi rezervacija koji se pokreću zasebno mogu mijenjati bazu. Prvo pripremi probne podatke prema [uputama](README.md).

## Raspored izvora

| Mapa | Odgovornost |
| --- | --- |
| calls-backend | Infobip događaji, dolazne poruke i prekid poziva |
| ws-backend | Glasovni prijenos, alati za razgovor i evidencija poziva |
| shared | Dostupnost, restoranske rezervacije, pravila odgovaranja i rad s bazom |
| dashboard | Next.js sučelje, provjera ovlasti i poslužiteljske radnje |
| prisma | Modeli, migracije i početni probni podaci |
| reminders-worker | Jednokratna obrada podsjetnika |
| whatsapp-group-reader | Neobvezna samostalna komponenta za ovlaštene grupe |

Za izmjene baze dodaj novu migraciju. Ne prepravljaj već primijenjene migracije. Prije predaje provjeri prijavu, rad s probnim klijentom i ponašanje kad integracija nije dostupna.
