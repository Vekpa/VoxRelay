const PLACES_URL = "https://places.googleapis.com/v1/places:searchText";
const USER_AGENT = "VoxRelayLeadResearch/1.0 (+https://voxrelay.example)";

const CONTACT_PATHS = ["", "/kontakt", "/contact", "/kontakti", "/o-nama", "/about"];

const NICHE_QUERY_PRESETS: Record<string, string[]> = {
  dental: [
    "stomatoloska ordinacija",
    "dentalna klinika",
    "ortodont",
    "implantologija",
    "estetska stomatologija"
  ],
  restaurants: ["restoran", "pizzeria", "konoba", "bistro"],
  clinics: ["poliklinika", "privatna ordinacija", "specijalisticka ordinacija"],
  beauty: ["frizerski salon", "kozmeticki salon", "barber shop", "salon ljepote"]
};

const COUNTRY_DENTAL_QUERY_PRESETS: Record<string, string[]> = {
  AT: [
    "Zahnarztpraxis",
    "Zahnklinik",
    "Kieferorthopädie",
    "Implantologie",
    "ästhetische Zahnmedizin",
    "Privatzahnarzt"
  ],
  DE: [
    "Zahnarztpraxis",
    "Zahnklinik",
    "Kieferorthopädie",
    "Implantologie",
    "ästhetische Zahnmedizin",
    "Privatzahnarzt"
  ],
  CH: [
    "Zahnarztpraxis",
    "Zahnklinik",
    "Kieferorthopädie",
    "Implantologie",
    "ästhetische Zahnmedizin",
    "Privatzahnarzt"
  ]
};

const GENERIC_EMAIL_PREFIXES = new Set([
  "info",
  "kontakt",
  "contact",
  "office",
  "ordinacija",
  "recepcija",
  "booking",
  "narudzbe",
  "uprava"
]);

export type LeadResearchInput = {
  niche: string;
  city: string;
  query?: string;
  maxLeads: number;
  apiKey: string;
};

export type ResearchLead = {
  name: string;
  company: string;
  email: string;
  phone: string;
  emailSubject: string;
  message: string;
  smsMessage: string;
  source: string;
  note: string;
  niche: string;
  city: string;
  website: string;
  address: string;
  emailSource: string;
  googlePlaceId: string;
  leadScore: number;
  scoreReason: string;
};

type GooglePlace = {
  id?: string;
  displayName?: { text?: string };
  formattedAddress?: string;
  nationalPhoneNumber?: string;
  internationalPhoneNumber?: string;
  websiteUri?: string;
  businessStatus?: string;
  primaryTypeDisplayName?: { text?: string };
};

type ContactInfo = {
  email: string;
  phone: string;
  sourceUrl: string;
  score: number;
};

export async function researchBusinessLeads(input: LeadResearchInput) {
  const city = input.city.trim() || "Zagreb";
  const niche = normalizeNiche(input.niche);
  const maxLeads = clamp(input.maxLeads, 1, 30);
  const market = detectMarket(city, input.query);
  const queries = buildQueries({ niche, city, query: input.query, countryCode: market.countryCode });

  const places = await findPlaces({
    queries,
    limit: maxLeads,
    apiKey: input.apiKey,
    countryCode: market.countryCode,
    languageCode: market.languageCode
  });

  const leads: ResearchLead[] = [];
  for (const place of places) {
    const contact = place.websiteUri ? await findPublicContact(place.websiteUri) : null;
    leads.push(toResearchLead({ place, contact, city, niche }));
  }

  return deduplicateLeads(leads).slice(0, maxLeads);
}

function buildQueries(input: { niche: string; city: string; query?: string; countryCode: string }) {
  if (input.query?.trim()) return [`${input.query.trim()} ${input.city}`];
  if (input.niche === "dental" && COUNTRY_DENTAL_QUERY_PRESETS[input.countryCode]) {
    return COUNTRY_DENTAL_QUERY_PRESETS[input.countryCode].map((query) => `${query} ${input.city}`);
  }
  const presets = NICHE_QUERY_PRESETS[input.niche] || [input.niche || "biznis"];
  return presets.map((query) => `${query} ${input.city}`);
}

async function findPlaces(input: {
  queries: string[];
  limit: number;
  apiKey: string;
  countryCode: string;
  languageCode: string;
}) {
  const byPlaceId = new Map<string, GooglePlace>();

  for (const textQuery of input.queries) {
    let pageToken: string | undefined;
    let page = 0;

    while (byPlaceId.size < input.limit && page < 2) {
      const response = await fetchWithTimeout(
        PLACES_URL,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Goog-Api-Key": input.apiKey,
            "X-Goog-FieldMask": [
              "places.id",
              "places.displayName",
              "places.formattedAddress",
              "places.nationalPhoneNumber",
              "places.internationalPhoneNumber",
              "places.websiteUri",
              "places.businessStatus",
              "places.primaryTypeDisplayName",
              "nextPageToken"
            ].join(",")
          },
          body: JSON.stringify({
            textQuery,
            pageSize: 20,
            languageCode: input.languageCode,
            regionCode: input.countryCode,
            ...(pageToken ? { pageToken } : {})
          })
        },
        15000
      );

      if (!response.ok) {
        throw new Error(`Google Places greška (${response.status}): ${await response.text()}`);
      }

      const payload = await response.json();
      for (const place of payload.places || []) {
        if (place.businessStatus === "CLOSED_PERMANENTLY") continue;
        if (place.id && !byPlaceId.has(place.id)) byPlaceId.set(place.id, place);
        if (byPlaceId.size >= input.limit) break;
      }

      pageToken = payload.nextPageToken;
      page += 1;
      if (!pageToken) break;
    }
  }

  return Array.from(byPlaceId.values()).slice(0, input.limit);
}

function detectMarket(city: string, query?: string) {
  const value = `${city} ${query || ""}`.toLowerCase();
  if (/\b(at|austria|österreich|oesterreich)\b|wien|vienna|graz|linz|salzburg|innsbruck|klagenfurt|villach|wels|sankt pölten|st\. pölten/.test(value)) {
    return { countryCode: "AT", languageCode: "de" };
  }
  if (/\b(de|germany|deutschland)\b|berlin|münchen|munich|hamburg|köln|cologne|frankfurt|stuttgart|düsseldorf/.test(value)) {
    return { countryCode: "DE", languageCode: "de" };
  }
  if (/\b(ch|switzerland|schweiz|suisse)\b|zürich|zurich|basel|bern|geneva|genf|lausanne/.test(value)) {
    return { countryCode: "CH", languageCode: "de" };
  }
  return { countryCode: "HR", languageCode: "hr" };
}

async function findPublicContact(website: string): Promise<ContactInfo | null> {
  const baseUrl = normalizeWebsite(website);
  if (!baseUrl) return null;

  const allowedPaths = await allowedContactPaths(baseUrl);
  const candidates: ContactInfo[] = [];

  for (const pathname of CONTACT_PATHS) {
    if (!allowedPaths(pathname || "/")) continue;

    let url = "";
    try {
      url = new URL(pathname, baseUrl).toString();
    } catch {
      continue;
    }

    try {
      const response = await fetchWithTimeout(
        url,
        {
          headers: {
            "User-Agent": USER_AGENT,
            Accept: "text/html,application/xhtml+xml"
          },
          redirect: "follow"
        },
        10000
      );
      if (!response.ok) continue;
      const contentType = response.headers.get("content-type") || "";
      if (!contentType.includes("text/html")) continue;

      const html = await response.text();
      const phones = extractPhones(html);
      for (const email of extractEmails(html)) {
        candidates.push({
          email,
          phone: preferMobilePhone(phones),
          sourceUrl: response.url || url,
          score: scoreEmail(email, baseUrl)
        });
      }
    } catch {
      // Broken websites are normal in lead research; keep going.
    }
  }

  candidates.sort((left, right) => right.score - left.score);
  return candidates[0] || null;
}

async function allowedContactPaths(baseUrl: string) {
  try {
    const robotsUrl = new URL("/robots.txt", baseUrl).toString();
    const response = await fetchWithTimeout(
      robotsUrl,
      { headers: { "User-Agent": USER_AGENT } },
      5000
    );
    if (!response.ok) return () => true;
    const disallowed = parseRobotsDisallow(await response.text());
    return (pathname: string) =>
      !disallowed.some(
        (rule) => rule !== "/" && rule && pathname.toLowerCase().startsWith(rule)
      ) && !disallowed.includes("/");
  } catch {
    return () => true;
  }
}

function toResearchLead(input: {
  place: GooglePlace;
  contact: ContactInfo | null;
  city: string;
  niche: string;
}) {
  const company = input.place.displayName?.text || "Nepoznata firma";
  const category = input.place.primaryTypeDisplayName?.text || "";
  const phone =
    input.contact?.phone ||
    input.place.internationalPhoneNumber ||
    input.place.nationalPhoneNumber ||
    "";
  const email = input.contact?.email || "";
  const score = scoreLead({
    email,
    phone,
    website: input.place.websiteUri || "",
    niche: input.niche,
    category
  });

  return {
    name: company,
    company,
    email,
    phone,
    emailSubject: buildEmailSubject({ company, city: input.city, niche: input.niche }),
    message: buildEmailMessage({
      company,
      city: input.city,
      niche: input.niche,
      category
    }),
    smsMessage: buildSmsMessage({ company, niche: input.niche }),
    source: "lead-engine",
    note: category ? `Kategorija: ${category}` : "",
    niche: input.niche,
    city: input.city,
    website: input.place.websiteUri || "",
    address: input.place.formattedAddress || "",
    emailSource: input.contact?.sourceUrl || "",
    googlePlaceId: input.place.id || "",
    leadScore: score.value,
    scoreReason: score.reason
  };
}

function buildEmailSubject(input: { company: string; city: string; niche: string }) {
  const market = detectMarket(input.city);
  if ((market.countryCode === "AT" || market.countryCode === "DE" || market.countryCode === "CH") && input.niche === "dental") {
    return `Kurze Frage an ${input.company}`;
  }
  if (input.niche === "restaurants") return `Rezervacije stolova za ${input.company}`;
  if (input.niche === "dental" || input.niche === "clinics") {
    return `Kratko pitanje za ${input.company}`;
  }
  return `Ideja za ${input.company}`;
}

function buildEmailMessage(input: {
  company: string;
  city: string;
  niche: string;
  category: string;
}) {
  const market = detectMarket(input.city);
  if ((market.countryCode === "AT" || market.countryCode === "DE" || market.countryCode === "CH") && input.niche === "dental") {
    return buildGermanDentalEmail(input);
  }

  const productLine = productLineForNiche(input.niche);
  return [
    "Pozdrav,",
    "",
    `vidio sam ${input.company}${input.city ? ` u ${input.city}` : ""} i javio bih se s kratkom idejom.`,
    "",
    `Radim VoxRelay, sustav koji firmama pomaže da ne propuštaju upite dok rade s klijentima. ${productLine}`,
    "",
    "Poanta je jednostavna: osoba nazove, AI se javi prirodno, prikupi što treba, provjeri dostupnost i sve spremi u dashboard. Vi kasnije samo vidite što je dogovoreno.",
    "",
    `Mogu vam poslati kratak demo video ili složiti probni primjer baš za ${input.company}, bez ikakve obaveze.`,
    "",
    'Ako nije relevantno, slobodno samo napišite "ne" i neću vam više slati poruke.',
    "",
    "Lijep pozdrav,",
    "Tim za podršku",
    "VoxRelay"
  ].join("\n");
}

function buildSmsMessage(input: { company: string; niche: string }) {
  const product = input.niche === "restaurants" ? "AI rezervacije stolova" : "AI recepcionara";
  return `Pozdrav, ovdje podrška iz VoxRelay. Imam kratak demo za ${product} koji se javlja na pozive i sprema upite u dashboard. Mogu vam poslati primjer za ${input.company}?`;
}

function buildGermanDentalEmail(input: {
  company: string;
  city: string;
  niche: string;
  category: string;
}) {
  return [
    "Guten Tag,",
    "",
    `ich bin auf ${input.company}${input.city ? ` in ${input.city}` : ""} gestoßen und wollte mich mit einer kurzen Idee melden.`,
    "",
    "Ich entwickle VoxRelay Voice, einen KI-Telefonassistenten für Zahnarztpraxen und private Kliniken. Er kann Anrufe entgegennehmen, wenn das Team gerade mit Patientinnen und Patienten beschäftigt ist, Terminanfragen aufnehmen und alles übersichtlich in einem Dashboard speichern.",
    "",
    "Es geht nicht darum, Ihr bestehendes Team zu ersetzen, sondern darum, weniger Anrufe zu verlieren und die Rezeption im Alltag zu entlasten.",
    "",
    `Ich kann Ihnen gerne ein kurzes Demo-Video schicken oder einen Beispielablauf speziell für ${input.company} vorbereiten. Das ist unverbindlich und dauert nur wenige Minuten.`,
    "",
    "Wäre das grundsätzlich interessant für Sie?",
    "",
    "Freundliche Grüße",
    "Tim za podršku",
    "VoxRelay",
    "https://voxrelay.example/en/dental/"
  ].join("\n");
}

function productLineForNiche(niche: string) {
  if (niche === "restaurants") {
    return "Za restorane to znači rezervacije stolova, zauzete termine i pregled rezervacija na jednom mjestu.";
  }
  if (niche === "dental" || niche === "clinics") {
    return "Za ordinacije to znači narudžbe pacijenata, promjene termina i manje propuštenih poziva.";
  }
  return "To znači manje propuštenih poziva, manje ručnog upisivanja i uredniji pregled upita.";
}

function scoreLead(input: {
  email: string;
  phone: string;
  website: string;
  niche: string;
  category: string;
}) {
  const reasons: string[] = [];
  let score = 20;
  if (input.email) {
    score += 25;
    reasons.push("ima javni email");
  }
  if (input.phone) {
    score += 25;
    reasons.push("ima javni telefon");
  }
  if (input.website) {
    score += 10;
    reasons.push("ima web stranicu");
  }
  if (isNicheFit(input.niche, input.category)) {
    score += 15;
    reasons.push("dobro odgovara niši");
  }
  if (["dental", "clinics", "restaurants", "beauty"].includes(input.niche)) {
    score += 5;
    reasons.push("ima čest problem s terminima/rezervacijama");
  }

  return {
    value: Math.min(score, 100),
    reason: reasons.join(", ") || "osnovni match"
  };
}

function isNicheFit(niche: string, category: string) {
  const value = `${niche} ${category}`.toLowerCase();
  if (niche === "dental") return /dental|stomat|ortodont|zub|zahnarzt|zahn|kiefer|implant/.test(value);
  if (niche === "restaurants") return /restaurant|restoran|pizzeria|bistro|konoba/.test(value);
  if (niche === "clinics") return /clinic|klinika|ordinacija|poliklinika/.test(value);
  if (niche === "beauty") return /salon|barber|frizer|kozmet/.test(value);
  return true;
}

function deduplicateLeads(leads: ResearchLead[]) {
  const byKey = new Map<string, ResearchLead>();
  for (const lead of leads) {
    const key =
      lead.googlePlaceId ||
      lead.email ||
      normalizedDomain(lead.website) ||
      lead.phone.replace(/\D/g, "") ||
      lead.company.toLowerCase();
    if (!byKey.has(key)) byKey.set(key, lead);
  }
  return Array.from(byKey.values()).sort((left, right) => {
    if ((right.leadScore || 0) !== (left.leadScore || 0)) {
      return (right.leadScore || 0) - (left.leadScore || 0);
    }
    return left.company.localeCompare(right.company, "hr");
  });
}

function parseRobotsDisallow(value: string) {
  const rules: string[] = [];
  let applies = false;
  for (const rawLine of String(value).split(/\r?\n/)) {
    const line = rawLine.split("#")[0].trim();
    const [rawKey, ...rawValue] = line.split(":");
    const key = rawKey?.trim().toLowerCase();
    const content = rawValue.join(":").trim().toLowerCase();
    if (key === "user-agent") applies = content === "*";
    if (applies && key === "disallow") rules.push(content);
  }
  return rules;
}

function extractEmails(html: string) {
  const decoded = decodeHtmlEntities(
    String(html)
      .replace(/\s*(?:\[at\]|\(at\))\s*/gi, "@")
      .replace(/\s*(?:\[dot\]|\(dot\))\s*/gi, ".")
  );
  const matches =
    decoded.match(
      /[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+/gi
    ) || [];

  return Array.from(
    new Set(
      matches
        .map((email) => email.toLowerCase().replace(/^mailto:/, "").trim())
        .filter(isUsefulEmail)
    )
  );
}

function extractPhones(html: string) {
  const decoded = decodeHtmlEntities(String(html));
  const telLinks =
    decoded.match(/tel:\s*(\+?[0-9][0-9\s()./-]{6,})/gi)?.map((value) => value.replace(/^tel:\s*/i, "")) || [];
  const textPhones =
    decoded.match(/(?:\+385|00385|0)\s?(?:9[125789]|1|2|3|4|5)[0-9\s()./-]{5,}/g) || [];
  return Array.from(new Set([...telLinks, ...textPhones].map(normalizePhone).filter(Boolean)));
}

function preferMobilePhone(phones: string[]) {
  return phones.find((phone) => /^(\+3859|09)/.test(phone.replace(/\s/g, ""))) || phones[0] || "";
}

function normalizePhone(value: string) {
  return value.replace(/[^\d+]/g, "").replace(/^00385/, "+385");
}

function isUsefulEmail(email: string) {
  if (email.length > 254) return false;
  const blockedFragments = [
    "example.com",
    "sentry.io",
    "wixpress.com",
    "wordpress.org",
    "cloudflare.com",
    "email.com",
    ".png",
    ".jpg",
    ".jpeg",
    ".webp",
    ".svg"
  ];
  return !blockedFragments.some((fragment) => email.includes(fragment));
}

function scoreEmail(email: string, website: string) {
  const [prefix, domain] = email.split("@");
  const websiteHost = new URL(website).hostname.replace(/^www\./, "");
  let score = 0;
  if (domain === websiteHost || domain.endsWith(`.${websiteHost}`)) score += 10;
  if (GENERIC_EMAIL_PREFIXES.has(prefix)) score += 5;
  if (["gmail.com", "outlook.com", "hotmail.com", "yahoo.com"].includes(domain)) score -= 2;
  return score;
}

async function fetchWithTimeout(url: string, options: RequestInit, timeoutMs: number) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function normalizeWebsite(value: string) {
  try {
    const url = new URL(value);
    if (!["http:", "https:"].includes(url.protocol)) return "";
    url.hash = "";
    return url.toString();
  } catch {
    return "";
  }
}

function normalizedDomain(value: string) {
  try {
    return new URL(value).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}

function decodeHtmlEntities(value: string) {
  return value
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([a-f0-9]+);/gi, (_, code) => String.fromCharCode(Number.parseInt(code, 16)))
    .replace(/&commat;|&#64;/gi, "@")
    .replace(/&period;|&#46;/gi, ".")
    .replace(/&amp;/gi, "&");
}

function normalizeNiche(value: string) {
  const normalized = value.trim().toLowerCase();
  return normalized || "dental";
}

function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(Math.max(Number.isFinite(value) ? value : minimum, minimum), maximum);
}
