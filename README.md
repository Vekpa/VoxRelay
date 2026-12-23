# VoxRelay

**Lokalna platforma za telefonske pozive, poruke i rezervacije.** Operater na jednoj nadzornoj ploči pregledava klijente, upite i termine. Glasovni servis povezuje poziv s modelom za razgovor u stvarnom vremenu. Poruke koje zahtijevaju odluku osobe ostaju u redu za pregled.

Razvojno izdanje 0.1.1 · Node.js 24 · PostgreSQL 17 · Next.js · [Licenca MIT](LICENSE)

## Prvo pokretanje

Trebaš Node.js 24 i Docker s dodatkom Compose v2 za Linux kontejnere. Naredbe pokreni iz mape u kojoj je ova datoteka.

```sh
node scripts/setup.mjs
docker compose build migrate
docker compose up -d --wait --wait-timeout 180
```

1. Otvori [lokalnu prijavu](http://localhost:3002/login). Korisničko ime je `admin`. Lozinku pročitaj u lokalnoj datoteci `.env` pod `DASHBOARD_ADMIN_PASSWORD`. Skripta stvara zasebnu nasumičnu vrijednost za svaku tajnu i odbija prepisati postojeću datoteku.
2. U izborniku **Klijenti** pronađi **VoxRelay Demo**. Radno vrijeme je od ponedjeljka do petka, od 9 do 17 sati, prema vremenu u Zagrebu.
3. Na probnoj bazi pokreni naredbu u nastavku jednom. Stvara stvarni zapis u lokalnoj bazi s izmišljenim podacima. Otvori **Termini** i odaberi datum iz ispisa.

```sh
docker compose exec -T -e TEST_CREATE_BOOKING=true calls npm run booking:test
```

Za ovaj primjer ne trebaju vanjski računi. Prije priključivanja plaćenih usluga odvoji probnu bazu i ukloni probne podatke. Koristi samo brojeve za koje imaš odobrenje.

## Provjera i zaustavljanje

| Adresa | Očekivani rezultat |
| --- | --- |
| [Pozivi](http://127.0.0.1:3000/health) | JSON s oznakom calls-backend |
| [Glas](http://127.0.0.1:3001/health) | JSON s oznakom ws-backend |
| [Nadzorna ploča](http://localhost:3002/login) | Obrazac za prijavu |

```sh
docker compose ps -a
docker compose logs --tail 50 migrate
docker compose down
```

Servis `migrate` završava izlaznim kodom 0 nakon postavljanja baze. Zaustavljanje čuva imenovane diskove. Promjena početne lozinke u datoteci ne mijenja postojeći račun. Nemoj brisati diskove radi promjene lozinke.

## Kako podaci putuju

```mermaid
flowchart LR
  I[Infobip] -->|HTTP događaji| C[Pozivi i poruke]
  I <-->|WebSocket| V[Glas]
  V <-->|Zvuk| A[OpenAI Realtime]
  V -->|Prekid poziva| C
  C --> B[(PostgreSQL)]
  V --> B
  D[Nadzorna ploča] <--> B
  R[Podsjetnici] --> B
```

- [Postavljanje integracija i dijagnostika](docs/INTEGRACIJE.md)
- [Razvoj i testiranje](CONTRIBUTING.md)
- [Privatnost i sigurnost](SECURITY.md)
- [Provjere i ograničenja izdanja](docs/PROVJERE.md)

Glasovni pozivi i slanje poruka traže zasebne usluge i mogu uzrokovati troškove. Prije javnog izlaganja provjeri sigurnost, zaštitu podataka i pravila pružatelja usluge. Za samostalno testiranje koristi izoliranu bazu i izmišljene podatke.
