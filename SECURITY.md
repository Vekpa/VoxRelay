# Sigurnost i privatnost

Ovo razvojno izdanje namijenjeno je izoliranoj probnoj okolini. Sigurnosni pregled prije produkcije treba obuhvatiti identitet klijenta, razdvajanje podataka među klijentima, upravljanje sesijama i obradu događaja.

## Podaci i pristup

- Tajne čuvaj izvan repozitorija. Datoteka .env ostaje lokalna. Za produkciju koristi upravitelj tajni. Ne dijeli ispis naredbe docker compose config jer može sadržavati vrijednosti varijabli.
- Nadzornu ploču zaštiti HTTPS-om i ograniči pristup. Posrednik mora zamijeniti zaglavlja koja opisuju adresu klijenta. Ne izlaži bazu, interne putanje ni zapisnike.
- PostgreSQL sadrži podatke klijenata, razgovora i termina. Glasovni servis dodatno zapisuje JSON u /app/call-records. Za oba spremišta, sigurnosne kopije i zapisnike odredi rok čuvanja i provjeri postupak brisanja. Isključi bilježenje parametara URL-a.
- Prije uključivanja vanjskih usluga utvrdi koje podatke šalješ pružateljima. Za testove nemoj koristiti privatne poruke, prave brojeve ni snimke. Provjeri ponašanje u slučaju prekida veze ili ponavljanja iste obavijesti.
- U slučaju izlaganja tajne odmah je opozovi kod pružatelja, zamijeni vjerodajnice i pregledaj zapisnike. Brisanje datoteke iz zadnje izmjene ne uklanja ranije kopije.

## Prijava problema

Koristi privatnu prijavu sigurnosnog problema na GitHubu ako je omogućena. U suprotnom zatraži privatni kanal od održavatelja bez objavljivanja osjetljivih pojedinosti. Ne šalji ključeve, sadržaj poziva ni podatke klijenata.
