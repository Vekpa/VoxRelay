import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireAdminPermission } from "@/lib/permissions";

const onboardingSteps = [
  "Prikupi naziv firme, odabrani proizvod, Infobip broj, opis firme, usluge, trajanja usluga, radno vrijeme i kontakt osobu.",
  "U admin dashboardu otvori Klijenti i dodaj novog klijenta.",
  "Unesi telefonski broj bez plusa i razmaka, odaberi proizvod, voice i spremi klijenta.",
  "U postavkama Infobipa URL-u klijenta dodaj parametar token s vrijednošću INFOBIP_WS_TOKEN. Tajnu ne dijeli s klijentom.",
  "Infobip WebSocket endpoint config ID zalijepi natrag u edit stranicu klijenta.",
  "Dodaj usluge, opise usluga, radno vrijeme i eventualne blokirane termine.",
  "Napravi test poziv i provjeri da se poziv, termin i minute ispravno spremaju."
];

const infobipSteps = [
  {
    title: "Notification profile",
    body: "Za broj ili Calls konfiguraciju webhook mora slati evente na https://api.voxrelay.example/webhooks/infobip."
  },
  {
    title: "WebSocket endpoint",
    body: "Za svakog klijenta koristi WebSocket URL koji se prikazuje na edit stranici klijenta. Taj URL sadrži clientId i zato AI zna koju konfiguraciju treba učitati."
  },
  {
    title: "Config ID",
    body: "Nakon kreiranja Infobip WebSocket endpointa, njegov config ID spremi u polje Infobip WebSocket endpoint config ID kod klijenta."
  },
  {
    title: "Test",
    body: "Nakon spremanja napravi kratki test poziv. Ako se AI javi imenom tog klijenta i koristi njegove usluge, povezivanje je dobro."
  }
];

const dailyChecks = [
  "Provjeri Pozive za provjeru i označi ih kao pregledane.",
  "Provjeri stranicu Termini i filtriraj po klijentu ako nešto treba ručno pronaći.",
  "Provjeri Korištenje da vidiš minute poziva po klijentu.",
  "Provjeri potencijalne klijente ako aktivno tražiš nove klijente.",
  "Kod novog klijenta provjeri onboarding checklist na edit stranici klijenta.",
  "Ako AI krivo razumije uslugu, poboljšaj opis usluge prije mijenjanja cijelog prompta."
];

const testCalls = [
  {
    title: "Normalna rezervacija",
    script: "Želim termin za šišanje u utorak ujutro.",
    expected: "AI treba ponuditi dostupne termine, pitati ime i telefon, pa spremiti termin tek nakon potvrde."
  },
  {
    title: "Korisnik ne zna uslugu",
    script: "Boli me zub.",
    expected: "AI treba odabrati najbližu postojeću uslugu prema opisu, bez nepotrebnog ispitivanja."
  },
  {
    title: "Nejasan datum",
    script: "Može u utorak?",
    expected: "AI treba reći konkretan datum i tražiti potvrdu prije rezervacije."
  }
];

const restaurantOnboardingSteps = [
  "Kod kreiranja klijenta odaberi proizvod AI recepcionar za restorane i postavi njegov telefonski broj, vremensku zonu, glas i prompt.",
  "U Postavkama restorana odredi standardno trajanje rezervacije, razmak između rezervacija, najveću grupu i koliko unaprijed se smije rezervirati.",
  "U Editoru tlocrta kreiraj sve prostorije te dodaj stolove s točnim minimalnim i maksimalnim kapacitetima.",
  "Definiraj kombinacije stolova samo za stolove koje osoblje u stvarnosti može spojiti.",
  "Postavi radno vrijeme za svaki dan i dodaj blokade za zatvorene dane, privatne događaje ili godišnji odmor.",
  "Napravi ručnu testnu rezervaciju i provjeri prikazuje li se na pravom stolu u operativnom pregledu.",
  "Napravi AI test poziv za novu rezervaciju, zatim drugi poziv za pronalazak, promjenu i otkazivanje te iste rezervacije.",
  "Ako paket uključuje SMS, uključi podsjetnike i napravi dry-run provjeru prije uključivanja stvarnog slanja."
];

const restaurantTestCalls = [
  {
    title: "Nova rezervacija",
    script: "Htio bih stol za četvero idući petak oko sedam navečer.",
    expected: "AI provjerava stvarne stolove, nudi najviše tri vremena i potvrđuje tek nakon imena gosta."
  },
  {
    title: "Promjena rezervacije",
    script: "Imam rezervaciju u petak u sedam, ali prebacio bih je na subotu.",
    expected: "AI prvo pronalazi postojeću rezervaciju, zatim provjerava novi termin bez dvostrukog zauzimanja starog stola."
  },
  {
    title: "Otkazivanje",
    script: "Želim otkazati svoju rezervaciju.",
    expected: "AI ponavlja datum, vrijeme i broj osoba te otkazuje rezervaciju tek nakon jasne potvrde gosta."
  },
  {
    title: "Prevelika grupa",
    script: "Trebam stol za dvadeset osoba.",
    expected: "Ako grupa prelazi automatski limit, AI ne izmišlja stol nego označava zahtjev za ručnu potvrdu."
  }
];

const voiceGuide = [
  {
    publicName: "Marta",
    technicalName: "marin",
    description: "Prirodna i razgovorna. Dobar default za firme koje žele najljudskiji dojam."
  },
  {
    publicName: "Ela",
    technicalName: "shimmer",
    description: "Topla i vedra. Dobra za salone, restorane i opuštenije usluge."
  },
  {
    publicName: "Luka",
    technicalName: "cedar",
    description: "Smiren i siguran. Dobar za ordinacije, poliklinike i profesionalne firme."
  },
  {
    publicName: "Mateo",
    technicalName: "verse",
    description: "Življi i opušten. Dobar kada recepcionar treba zvučati malo energičnije."
  }
];

const defaultSmsReminderTemplate = [
  "Podsjetnik za termin",
  "{businessName}",
  "Sutra u {time}",
  "{serviceLine}",
  "{customerLine}",
  "Ako ne mozete doci, molimo javite se na vrijeme.",
  "Vidimo se!"
].join("\n");

const productGuide = [
  {
    name: "VoxRelay Voice",
    subtitle: "AI telefonski recepcionar",
    description: "Glavni proizvod za firme koje žele da se AI javlja na pozive, provjerava dostupnost i upisuje termine ili rezervacije u dashboard.",
    whenToUse: "Klinike, ordinacije, saloni, servisi i firme koje gube pozive ili ručno upisuju termine."
  },
  {
    name: "VoxRelay FollowUp",
    subtitle: "AI poruke za propuštene pozive i upite",
    description: "Lakši ulazni proizvod. Telefon i dalje normalno zvoni, a ako se nitko ne javi, osoba automatski dobije SMS s jasnim sljedećim korakom.",
    whenToUse: "Firme koje još ne žele AI na telefonu, ali žele prestati gubiti ljude koji su ih zvali."
  },
  {
    name: "VoxRelay Automations",
    subtitle: "Custom AI automatizacija i dashboard",
    description: "Custom sustavi za lead generation, analizu, interne procese, izvještaje, Google Sheets/CRM tokove i posebne dashboarde.",
    whenToUse: "Kad klijent ima ponavljajući proces koji troši vrijeme ili mu treba poseban interni alat."
  },
  {
    name: "VoxRelay Intake",
    subtitle: "AI zaprimanje upita i operativni inbox",
    description: "AI zaprima pozive, prepoznaje temu, zapisuje sažetak, prioritet i sljedeći korak u dashboard. Ne potvrđuje termine automatski, nego priprema uredan zapis za tim.",
    whenToUse: "Medicinski centri, property management, auto servisi i firme koje žele prvo urediti upite prije automatizacije termina."
  }
];

const followUpSetupSteps = [
  "Kod klijenta odaberi da se prodaje VoxRelay FollowUp paket i zapiši koji je paket dogovoren: Starter ili Pro.",
  "Pripremi kratku SMS poruku s imenom firme, jasnim razlogom poruke i jednim sljedećim korakom.",
  "Provjeri SMS sender. Ako se koristi naziv firme, mora biti kratak, čitljiv i prihvatljiv za SMS slanje.",
  "Napravi ručni test slanja na vlastiti broj prije nego što se uključi stvarno slanje klijentu.",
  "Ako je FollowUp Pro, provjeri da se odgovor sprema kao lead ili zadatak i da admin može vidjeti status obrade.",
  "Klijentu objasni da FollowUp ne zamjenjuje recepcionara, nego spašava propuštene pozive i vraća osobu u komunikaciju."
];

const intakeDemoSteps = [
  "Otvori Klijenti > Novi klijent i odaberi brzi predlo\u017eak Demo Apartmani demo.",
  "Upi\u0161i telefonski broj koji \u0107e\u0161 koristiti za demo i spremi klijenta.",
  "Provjeri da je proizvod postavljen na AI zaprimanje upita.",
  "Nakon spremanja provjeri da su dodane kategorije: check-in, parking, WiFi, problem u apartmanu, \u010di\u0161\u0107enje, izgubljene stvari, polog i op\u0107i upit.",
  "Kopiraj WebSocket URL s edit stranice klijenta i zalijepi ga u Infobip WebSocket endpoint.",
  "Spremi Infobip WebSocket endpoint config ID natrag kod klijenta.",
  "Napravi test poziv i nakon razgovora otvori klijentski portal > Zaprimljeni upiti."
];

const intakeDemoCalls = [
  {
    title: "Kasni check-in",
    script: "Dolazim ve\u010deras kasno u apartman i ne znam kako mogu u\u0107i.",
    expected: "AI tra\u017ei ime gosta i apartman ili adresu, ne izmi\u0161lja kod za ulaz i zapisuje check-in upit za tim."
  },
  {
    title: "Parking i WiFi",
    script: "Zanima me gdje mogu parkirati i koji je WiFi za apartman.",
    expected: "AI zapisuje parking i WiFi kao temu upita te ka\u017ee da \u0107e tim provjeriti to\u010dne upute za taj apartman."
  },
  {
    title: "Hitan problem",
    script: "Ne mogu u\u0107i u apartman, kod mi ne radi.",
    expected: "AI kratko prikuplja ime, apartman i kontakt te zapisuje hitan problem koji tim treba odmah pogledati."
  }
];
export default async function DocsPage() {
  await requireAdminPermission("DOCS");
  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-950">Upute</h1>
          <p className="text-sm text-slate-500">
            Interni operativni vodič za proizvode, dodavanje klijenata, Infobip povezivanje, testiranje i dnevni rad.
          </p>
        </div>
        <Link className="rounded-md bg-slate-950 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800" href="/clients/new">
          Dodaj klijenta
        </Link>
      </div>

      <section className="grid gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-950">Što VoxRelay trenutno nudi</h2>
          <p className="text-sm text-slate-500">Kratki interni pregled proizvoda, da admin zna što ponuditi kojem tipu klijenta.</p>
        </div>
        <div className="grid gap-4 lg:grid-cols-4">
          {productGuide.map((product) => (
            <Card key={product.name}>
              <CardHeader>
                <CardTitle>{product.name}</CardTitle>
                <p className="text-sm font-semibold text-blue-700">{product.subtitle}</p>
              </CardHeader>
              <CardContent className="space-y-3 text-sm leading-6 text-slate-700">
                <p>{product.description}</p>
                <div className="rounded-md bg-slate-50 p-3">
                  <div className="text-xs font-bold uppercase tracking-wide text-slate-400">Kada ponuditi</div>
                  <p className="mt-1">{product.whenToUse}</p>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      <Card>
        <CardHeader>
          <CardTitle>Demo Apartmani demo priprema</CardTitle>
          <p className="text-sm leading-6 text-slate-500">
            Brzi interni flow za demo gdje AI ne rezervira termine, nego zaprima upite gostiju i sprema ih u operativni inbox.
          </p>
        </CardHeader>
        <CardContent className="grid gap-5 xl:grid-cols-[1fr_.9fr]">
          <ol className="grid gap-3">
            {intakeDemoSteps.map((step, index) => (
              <li key={step} className="flex gap-3 rounded-md border border-blue-200 bg-blue-50/40 p-3">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-blue-600 text-sm font-bold text-white">
                  {index + 1}
                </span>
                <span className="text-sm leading-6 text-slate-700">{step}</span>
              </li>
            ))}
          </ol>
          <div className="grid gap-3">
            {intakeDemoCalls.map((test) => (
              <div key={test.title} className="rounded-md border border-slate-200 bg-white p-4">
                <div className="font-semibold text-slate-950">{test.title}</div>
                <div className="mt-2 rounded-md bg-slate-100 px-3 py-2 text-sm font-medium text-slate-800">
                  "{test.script}"
                </div>
                <p className="mt-2 text-sm leading-6 text-slate-600">{test.expected}</p>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-5 xl:grid-cols-[1.1fr_.9fr]">
        <Card>
          <CardHeader>
            <CardTitle>Brza priprema klijenta</CardTitle>
          </CardHeader>
          <CardContent>
            <ol className="grid gap-3">
              {onboardingSteps.map((step, index) => (
                <li key={step} className="flex gap-3 rounded-md border border-slate-200 bg-slate-50 p-3">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-950 text-sm font-bold text-white">
                    {index + 1}
                  </span>
                  <span className="text-sm leading-6 text-slate-700">{step}</span>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Dnevna provjera</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3">
            {dailyChecks.map((item) => (
              <div key={item} className="rounded-md border border-slate-200 p-3 text-sm leading-6 text-slate-700">
                {item}
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Generiranje ugovora</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-2">
          {[
            "Otvori Ugovori i klikni Novi ugovor.",
            "Odaberi klijenta. Paket, cijena, minute i prekoračenje učitat će se automatski.",
            "Upiši pravni naziv, OIB, adresu i ovlaštenu osobu te provjeri sve komercijalne uvjete.",
            "Generiraj PDF, preuzmi ga i tek nakon provjere pošalji klijentu ili ispiši za potpis.",
            "Nakon slanja promijeni status u Poslan, a nakon potpisa u Potpisan ili Aktivan.",
            "Svako novo generiranje za istog klijenta sprema se kao nova verzija. Potpisani dokument više nemoj ručno mijenjati."
          ].map((item, index) => (
            <div key={item} className="flex gap-3 rounded-md border border-slate-200 p-4">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-blue-600 text-sm font-bold text-white">
                {index + 1}
              </span>
              <p className="text-sm leading-6 text-slate-700">{item}</p>
            </div>
          ))}
          <div className="rounded-md border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-900 md:col-span-2">
            Prije prvog stvarnog potpisivanja odvjetnik treba pregledati glavni predložak, uvjete otkaza, ograničenje odgovornosti i obradu osobnih podataka. Generator zatim koristi isti odobreni tekst za sve klijente.
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Infobip povezivanje</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-2">
          {infobipSteps.map((step) => (
            <div key={step.title} className="rounded-md border border-slate-200 p-4">
              <div className="font-semibold text-slate-950">{step.title}</div>
              <p className="mt-2 text-sm leading-6 text-slate-600">{step.body}</p>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Onboarding restorana</CardTitle>
        </CardHeader>
        <CardContent>
          <ol className="grid gap-3 md:grid-cols-2">
            {restaurantOnboardingSteps.map((step, index) => (
              <li key={step} className="flex gap-3 rounded-md border border-blue-200 bg-blue-50/50 p-4">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-blue-600 text-sm font-bold text-white">
                  {index + 1}
                </span>
                <span className="text-sm leading-6 text-slate-700">{step}</span>
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Glasovi recepcionara</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {voiceGuide.map((voice) => (
            <div key={voice.technicalName} className="rounded-md border border-slate-200 p-4">
              <div className="text-lg font-bold text-slate-950">{voice.publicName}</div>
              <div className="mt-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
                dashboard voice: {voice.technicalName}
              </div>
              <p className="mt-3 text-sm leading-6 text-slate-600">{voice.description}</p>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>VoxRelay FollowUp setup</CardTitle>
        </CardHeader>
        <CardContent>
          <ol className="grid gap-3 md:grid-cols-2">
            {followUpSetupSteps.map((step, index) => (
              <li key={step} className="flex gap-3 rounded-md border border-emerald-200 bg-emerald-50/50 p-4">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-sm font-bold text-white">
                  {index + 1}
                </span>
                <span className="text-sm leading-6 text-slate-700">{step}</span>
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>SMS podsjetnici termina</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 lg:grid-cols-[1fr_1fr]">
          <div className="space-y-3 text-sm leading-6 text-slate-700">
            <p>SMS podsjetnici se uključuju na edit stranici klijenta u sekciji SMS podsjetnici termina.</p>
            <p>Worker se pokreće jednom dnevno i šalje poruke za potvrđene termine i restoranske rezervacije koji su sutra po vremenskoj zoni klijenta.</p>
            <p>SMS sender se automatski popuni iz naziva biznisa, a možeš ga ručno promijeniti kod klijenta.</p>
            <p>Dostupne oznake: {"{businessName}"}, {"{time}"}, {"{serviceName}"}, {"{customerName}"}, {"{serviceLine}"}, {"{customerLine}"}.</p>
          </div>
          <div>
            <div className="mb-2 text-sm font-semibold text-slate-950">Default SMS poruka</div>
            <pre className="whitespace-pre-wrap rounded-md border border-slate-200 bg-slate-950 p-4 text-sm leading-6 text-slate-50">
              {defaultSmsReminderTemplate}
            </pre>
            <p className="mt-2 text-xs leading-5 text-slate-500">
              Poruka je bez dijakritika jer to smanjuje šansu da SMS bude skuplji Unicode segment.
            </p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Test pozivi prije predaje klijentu</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3">
          {testCalls.map((test) => (
            <div key={test.title} className="rounded-md border border-slate-200 p-4">
              <div className="font-semibold text-slate-950">{test.title}</div>
              <div className="mt-2 rounded-md bg-slate-100 px-3 py-2 text-sm font-medium text-slate-800">
                "{test.script}"
              </div>
              <p className="mt-2 text-sm leading-6 text-slate-600">{test.expected}</p>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Test pozivi za restorane</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-2">
          {restaurantTestCalls.map((test) => (
            <div key={test.title} className="rounded-md border border-blue-200 bg-blue-50/30 p-4">
              <div className="font-semibold text-slate-950">{test.title}</div>
              <div className="mt-2 rounded-md bg-white px-3 py-2 text-sm font-medium text-slate-800">
                "{test.script}"
              </div>
              <p className="mt-2 text-sm leading-6 text-slate-600">{test.expected}</p>
            </div>
          ))}
        </CardContent>
      </Card>

      <div className="grid gap-5 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Predaja klijentu</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm leading-6 text-slate-700">
            <p>Klijentu pošalji dashboard URL, korisničko ime i privremenu lozinku.</p>
            <p>Objasni da u portalu može vidjeti kalendar, ručno dodati termine, urediti usluge i radno vrijeme.</p>
            <p>U prvih 7 dana klijent treba povremeno provjeriti termine, a ti provjeravaš pozive za provjeru.</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Kada je pilot spreman za naplatu</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm leading-6 text-slate-700">
            <p>AI se stabilno javlja, pozivi se spremaju, termini ulaze u kalendar i klijent razumije portal.</p>
            <p>Na kraju pilota pogledaj broj poziva, minute, rezervirane termine i sve pozive koji su tražili provjeru.</p>
            <p>Ako klijent vidi uštedu vremena i manje propuštenih poziva, ponudi plaćeni paket.</p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
