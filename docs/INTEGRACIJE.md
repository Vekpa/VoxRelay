# Postavljanje integracija

## Glasovni pozivi

1. Na zasebnoj probnoj instanci postavi `SEED_DEMO_CLIENT=false` prije prvog pokretanja. Ako baza već postoji, ta promjena ne uklanja prethodne zapise. U sučelju dodaj klijenta, broj u međunarodnom obliku bez plusa, usluge i raspored.
2. U lokalnu datoteku `.env` dodaj Infobipov osnovni URL s HTTPS-om, bez završne kose crte, u `INFOBIP_BASE_URL`. Dodaj `INFOBIP_API_KEY` i `OPENAI_API_KEY`. Zadani model je `gpt-realtime`. Pristup modelu provjeri na vlastitom računu.
3. Postavi obrnuti posrednik s TLS-om. Izloži samo potrebne putanje iz tablice. Za glas omogući nadogradnju veze na WebSocket. Postavi `INFOBIP_WS_BASE_URL` na svoju adresu oblika `wss://domena/ws/infobip`. Adrese koje završavaju s `.example` služe kao primjeri.
4. Nakon izmjena pokreni `docker compose up -d --wait`. U detaljima klijenta kopiraj URL s parametrom `clientId`. U privatnim postavkama pružatelja dodaj parametar `token` s vrijednošću `INFOBIP_WS_TOKEN`. Isključi bilježenje parametara URL-a na posredniku. Identifikator konfiguracije upiši klijentu. Za zajedničku zadanu konfiguraciju postoji `INFOBIP_WEBSOCKET_ENDPOINT_CONFIG_ID`.
5. U pružateljevoj konfiguraciji svakom HTTP događaju dodaj zaglavlje `x-voxrelay-webhook-secret` s vrijednošću `INFOBIP_WEBHOOK_SECRET`. Ako pružatelj ne podržava zaglavlje, koristi posrednik koji prvo potvrdi autentičnost pošiljatelja. Nemoj prosljeđivati tajnu svim dolaznim zahtjevima.
6. Probni poziv provedi na odobrenom broju. Provjeri je li dodijeljen pravom klijentu, je li termin zapisan jednom i završava li veza nakon prekida. Prati troškove i postavi ograničenja kod pružatelja.

| Metoda | Putanja | Odredište |
| --- | --- | --- |
| POST | /webhooks/infobip | calls:3000 |
| POST | /webhooks/infobip/sms | calls:3000 |
| POST | /webhooks/infobip/whatsapp | calls:3000 |
| WebSocket | /ws/infobip | voice:3001 |

Odgovor 200 potvrđuje primitak događaja. Obrada se nastavlja asinkrono. Provjeri zapis u aplikaciji. Interni prekid poziva koristi `INTERNAL_API_TOKEN` i mrežnu adresu `http://calls:3000`. Tu putanju zadrži unutar mreže.

## Poruke i podsjetnici

Za provjeru podsjetnika na probnoj bazi ostavi `SMS_REMINDER_DRY_RUN=true` i pokreni `docker compose run --rm reminders`. Servis obavlja jedan prolaz. Raspored pokretanja postavlja administrator. `LEAD_SMS_DRY_RUN` je zasebna postavka. Ove dvije zastavice ne isključuju sve moguće poruke. Za potpuno lokalnu demonstraciju ostavi ključeve prazne.

Za WhatsApp prvo provjeri ručni pregled razgovora. Automatske odgovore uključi tek nakon provjere pravila eskalacije. Dodatni modul `whatsapp-group-reader` nije uključen u Compose. Zahtijeva zaseban pregled ovlasti, privole i pravila pružatelja. Njegove sesije i QR kodovi moraju ostati privatni.

Vanjski obrazac za upite po zadanim je postavkama isključen. `LEAD_FORM_ORIGINS` prihvaća popis izvora odvojenih zarezom. Provjera izvora sama ne potvrđuje identitet. Dodaj ograničenje učestalosti i zaštitu od neželjenih prijava.

## Dijagnostika

- **401** pri slanju događaja upućuje na praznu ili neusklađenu tajnu. Nakon izmjene postavki ponovno stvori odgovarajući servis.
- **Prijava se vraća na početak** — koristi localhost za lokalnu probu i HTTPS za mrežni pristup. Provjeri je li tajna kolačića jednaka na svim instancama.
- **Baza se ne podiže** — provjeri zapis servisa db i izvorni POSTGRES_PASSWORD. U postojećoj bazi promjena datoteke ne mijenja lozinku. Sačuvaj sigurnosnu kopiju prije migracija.
- **Nema termina** — provjeri vremensku zonu, radno vrijeme, trajanje usluge i zauzeća. Za sam pregled dostupnosti pokreni `docker compose exec -T calls npm run booking:test`.
