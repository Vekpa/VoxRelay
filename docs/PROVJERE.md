# Provjere izdanja 0.1.1

Lokalno okruženje za provjeru bilo je Windows, Node.js 24.13.0 i PostgreSQL 17.12. Podaci su bili sintetički.

| Provjera | Rezultat |
| --- | --- |
| Prisma 6.19.3 | Shema valjana i klijent generiran |
| Čista baza | Svih 35 migracija primijenjeno |
| Početni račun | Prijava vlasnika, preusmjeravanje na pregled i prikaz probnog klijenta s odgovorom HTTP 200 |
| Termini | Stvoren potvrđeni termin trajanja 30 minuta |
| Next.js | Produkcijska izgradnja, TypeScript i provjera CSS-a prošli |
| npm test | 33 prolazna testa, uključujući glasovni servis i HTTP obavijesti |
| Izdvojeni testovi grupnih poruka | 4 prolazna testa |

## Otvorene provjere

- Rezultate provjere Dockera za pojedinu izmjenu pogledaj u kartici Actions. Lokalni rezultati iz tablice odnose se na osnovnu verziju prije izmjene oglednih podataka.
- Nisu provjereni stvarni pozivi, dostava poruka, naplata, prijava na WhatsApp ni kvaliteta odgovora vanjskog modela. Probni rad ne šalje stvarne poruke.
- Prije produkcije provjeri restoranske rezervacije, prikaz ugovora, opterećenje istodobnim pozivima, obnovu iz sigurnosne kopije i ovlasti korisnika različitih klijenata.
- Pregled datoteka i zamjena prepoznatih osobnih podataka nisu jamstvo anonimnosti. Prije objave neovisno provjeri primjere, prava na izvorni kod i uvjete ovisnosti. MIT se odnosi na vlastiti kod projekta. Vanjske ovisnosti zadržavaju svoje licence.
