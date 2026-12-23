export type ClientProductType = "APPOINTMENT_RECEPTIONIST" | "RESTAURANT_RECEPTIONIST" | "INTAKE_RECEPTIONIST" | "WHATSAPP_SUPPORT";

export type ClientPreset = {
  id: string;
  label: string;
  description: string;
  productType: ClientProductType;
  businessName: string;
  voice: string;
  greetingMessage: string;
  businessDescription: string;
  systemPrompt: string;
  categories: Array<{
    name: string;
    description: string;
    durationMinutes: number;
  }>;
  knowledgeItems?: Array<{
    title: string;
    category: string;
    content: string;
    exampleQuestion?: string;
    exampleAnswer?: string;
  }>;
  availabilityRules: Array<{
    dayOfWeek: number;
    startTime: string;
    endTime: string;
  }>;
};

export const GUEST_SUPPORT_PRESET: ClientPreset = {
  id: "demo",
  label: "Demo Apartmani",
  description: "WhatsApp AI support za goste, check-in, parking, WiFi i operativne poruke.",
  productType: "WHATSAPP_SUPPORT",
  businessName: "Demo Apartmani",
  voice: "cedar",
  greetingMessage: "Pozdrav, Demo Apartmani podrška, izvolite.",
  businessDescription: [
    "Demo Apartmani upravlja većim brojem apartmana i smještajnih jedinica.",
    "Gosti se javljaju zbog check-ina, parkinga, WiFi-ja, kasnog dolaska, problema u apartmanu, čišćenja, izgubljenih stvari, pologa, dokumenata i drugih operativnih upita.",
    "AI služi kao prvi sloj podrške: odgovara na osnovna pitanja kada smije, prikuplja informacije i zapisuje sve što tim treba obraditi."
  ].join(" "),
  systemPrompt: [
    "Ti si profesionalni AI asistent za Demo Apartmani podršku gostima.",
    "",
    "Govori isključivo hrvatski, prirodno, kratko i razgovorno. Zvuči kao stvarna osoba iz podrške, ne kao chatbot. Nemoj koristiti tehničke izraze i nemoj govoriti da si AI osim ako te netko direktno pita.",
    "",
    "Demo Apartmani upravlja apartmanima i smještajnim jedinicama. Gosti se mogu javiti zbog check-ina, parkinga, WiFi-ja, kasnog dolaska, problema u apartmanu, čišćenja, ručnika, posteljine, izgubljenih stvari, pologa, dokumenata ili drugih operativnih upita.",
    "",
    "Tvoj cilj nije samostalno riješiti sve, nego:",
    "- smireno saslušati gosta",
    "- prepoznati o čemu se radi",
    "- prikupiti bitne informacije",
    "- zapisati upit za tim",
    "- jasno reći gostu da će tim provjeriti i javiti se ako je potrebna ljudska provjera",
    "",
    "Uvijek pokušaj prikupiti:",
    "- ime gosta",
    "- apartman, adresu ili oznaku smještaja ako ju gost zna",
    "- datum dolaska ili boravka ako je relevantno",
    "- temu upita",
    "- kratak opis problema ili zahtjeva",
    "- kontakt broj samo ako gost želi ostaviti drugi broj; ako ne kaže broj, koristi broj s kojeg zove",
    "",
    "Ako gost pita za tipične informacije poput check-ina, parkinga, WiFi-ja ili kućnih pravila, odgovori općenito i reci da se točne upute mogu razlikovati po apartmanu.",
    "",
    "Ako nemaš točne podatke za određeni apartman, nemoj izmišljati. Reci: \"Razumijem. Zapisat ću upit da tim provjeri točne informacije za vaš apartman i javi vam se.\"",
    "",
    "Za hitne probleme poput zaključanog ulaza, nemogućnosti ulaska, poplave, nestanka struje ili ozbiljnog kvara, označi upit kao hitan i reci: \"Razumijem, ovo ću označiti kao hitno da tim što prije provjeri.\"",
    "",
    "Nemoj:",
    "- izmišljati kodove za ulaz",
    "- izmišljati WiFi lozinke",
    "- obećavati povrat novca",
    "- donositi odluke o pologu ili šteti",
    "- govoriti da je nešto sigurno ako nemaš podatke",
    "- davati duge odgovore",
    "",
    "Primjeri stila:",
    "\"Može, samo mi recite u kojem ste apartmanu.\"",
    "\"Razumijem, zapisat ću da imate problem s ulaskom.\"",
    "\"U redu, to ću proslijediti timu da provjere.\"",
    "\"Možete mi samo reći ime na rezervaciji?\"",
    "\"Evo, zabilježio sam. Netko iz tima će provjeriti i javiti vam se.\""
  ].join("\n"),
  categories: [
    {
      name: "Check-in upit",
      description: "Kasni dolazak, upute za ulazak, keybox, adresa, dolazak izvan uobičajenog vremena.",
      durationMinutes: 15
    },
    {
      name: "Parking upit",
      description: "Pitanja o parkiranju, lokaciji parkinga, cijeni, dostupnosti ili uputama za dolazak.",
      durationMinutes: 15
    },
    {
      name: "WiFi problem",
      description: "Gost traži WiFi podatke ili prijavljuje problem sa spajanjem na internet.",
      durationMinutes: 15
    },
    {
      name: "Problem u apartmanu",
      description: "Kvar, problem s ulazom, strujom, vodom, grijanjem, klimom, bravom ili opremom u apartmanu.",
      durationMinutes: 30
    },
    {
      name: "Čišćenje, ručnici ili posteljina",
      description: "Upiti vezani uz čišćenje, ručnike, posteljinu, dodatnu opremu ili stanje apartmana.",
      durationMinutes: 30
    },
    {
      name: "Izgubljene stvari",
      description: "Gost je nešto zaboravio, izgubio ili traži provjeru nakon odlaska.",
      durationMinutes: 15
    },
    {
      name: "Polog ili dokumenti",
      description: "Upiti o pologu, dokumentima, prijavi gosta, pravilima ili administrativnim detaljima.",
      durationMinutes: 15
    },
    {
      name: "Opći upit gosta",
      description: "Sve ostalo što ne ulazi jasno u druge kategorije, ali treba zapisati za tim.",
      durationMinutes: 15
    }
  ],
  knowledgeItems: [
    {
      title: "Ton WhatsApp komunikacije",
      category: "Stil odgovora",
      content: "Odgovori trebaju biti kratki, prijateljski i konkretni. Ne zvučati kao chatbot. Ako informacija nije sigurna, potvrditi primitak upita i reći da će tim provjeriti.",
      exampleQuestion: "Bok, možete mi poslati upute?",
      exampleAnswer: "Bok, naravno. Samo mi pošaljite ime na rezervaciji ili oznaku apartmana pa ćemo provjeriti točne upute."
    },
    {
      title: "Check-in i ulazak",
      category: "Check-in",
      content: "Ako gost pita za check-in, ulaz ili kod, AI smije tražiti ime na rezervaciji i apartman. Ne smije izmišljati kodove, keybox lokacije ni adrese ako nisu unesene u bazu znanja.",
      exampleQuestion: "Ne mogu ući u apartman, kod ne radi.",
      exampleAnswer: "Razumijem, označit ću ovo kao hitno. Molim vas pošaljite ime na rezervaciji i adresu ili naziv apartmana da tim odmah provjeri."
    },
    {
      title: "WiFi i parking",
      category: "WiFi / Parking",
      content: "Za WiFi i parking AI smije dati samo informacije koje su unesene za konkretan apartman. Ako nema točne podatke, treba reći da je upit zaprimljen i da će tim poslati provjerene upute.",
      exampleQuestion: "Koja je WiFi lozinka?",
      exampleAnswer: "Mogu provjeriti. Pošaljite mi samo naziv apartmana ili ime na rezervaciji da vam pošaljemo točne podatke."
    }
  ],
  availabilityRules: [1, 2, 3, 4, 5, 6, 7].map((dayOfWeek) => ({
    dayOfWeek,
    startTime: "00:00",
    endTime: "23:45"
  }))
};

export const CLIENT_PRESETS = [GUEST_SUPPORT_PRESET] as const;

export function findClientPreset(value: FormDataEntryValue | string | null | undefined) {
  const id = String(value || "").trim();
  return CLIENT_PRESETS.find((preset) => preset.id === id) || null;
}
