import type { ReviewPriority } from "@prisma/client";

type GuestAnalysis = {
  category: string;
  subject: string;
  priority: ReviewPriority;
  aiSummary: string;
  suggestedReply: string;
};

const CATEGORY_RULES: Array<{
  category: string;
  subject: string;
  priority: ReviewPriority;
  keywords: string[];
  reply: (context: ReplyContext) => string;
}> = [
  {
    category: "Hitno / ulazak u apartman",
    subject: "Gost ne može ući u apartman",
    priority: "HIGH",
    keywords: ["ne mogu uci", "ne mogu ući", "ne mozemo uci", "kod ne radi", "zakljucan", "zaključan", "locked out", "cannot get in", "code does not work", "code funktioniert nicht"],
    reply: ({ guestName, businessName }) =>
      `${greeting(guestName)} zaprimili smo Vaš hitan upit vezan uz ulazak u apartman. Proslijedit ćemo ga timu ${businessName} odmah kako bi se što prije provjerilo. Molimo Vas ostanite dostupni na ovom broju.`
  },
  {
    category: "WiFi",
    subject: "Upit za WiFi podatke",
    priority: "NORMAL",
    keywords: ["wifi", "wi-fi", "internet", "lozinka", "password", "mreza", "mreža"],
    reply: ({ guestName, apartmentName }) =>
      `${greeting(guestName)} zaprimili smo Vaš upit za WiFi${apartmentName ? ` za ${apartmentName}` : ""}. Tim će provjeriti podatke i poslati Vam ih ovdje u poruci.`
  },
  {
    category: "Parking",
    subject: "Upit za parking",
    priority: "NORMAL",
    keywords: ["parking", "parkirati", "garaza", "garaža", "auto", "vozilo"],
    reply: ({ guestName, apartmentName }) =>
      `${greeting(guestName)} zaprimili smo Vaš upit za parking${apartmentName ? ` za ${apartmentName}` : ""}. Provjerit ćemo najtočnije upute i javiti Vam ovdje.`
  },
  {
    category: "Check-in",
    subject: "Upit za check-in upute",
    priority: "NORMAL",
    keywords: ["check in", "check-in", "dolazak", "ulazak", "upute", "self check", "samostalni ulazak"],
    reply: ({ guestName, apartmentName }) =>
      `${greeting(guestName)} zaprimili smo Vaš upit za check-in${apartmentName ? ` za ${apartmentName}` : ""}. Poslat ćemo Vam upute za dolazak i ulazak čim ih potvrdimo.`
  },
  {
    category: "Kvar / održavanje",
    subject: "Gost prijavljuje problem u apartmanu",
    priority: "HIGH",
    keywords: ["kvar", "ne radi", "puklo", "curi", "voda", "struja", "klima", "bojler", "problem", "pokvareno"],
    reply: ({ guestName }) =>
      `${greeting(guestName)} žao nam je zbog problema. Zaprimili smo prijavu i proslijedit ćemo je timu za provjeru. Molimo Vas napišite još kratko što se točno dogodilo i u kojem ste apartmanu.`
  },
  {
    category: "Čišćenje",
    subject: "Upit vezan uz čišćenje",
    priority: "NORMAL",
    keywords: ["ciscenje", "čišćenje", "prljavo", "rucnici", "ručnici", "posteljina", "spremljeno"],
    reply: ({ guestName }) =>
      `${greeting(guestName)} hvala na poruci. Zaprimili smo upit vezan uz čišćenje i proslijedit ćemo ga zaduženom timu.`
  }
];

type ReplyContext = {
  businessName: string;
  guestName?: string | null;
  guestPhone?: string | null;
  apartmentName?: string | null;
};

export function analyzeGuestMessage({
  text,
  businessName,
  guestName,
  guestPhone,
  apartmentName
}: ReplyContext & { text: string }): GuestAnalysis {
  const normalized = normalizeText(text);
  const matchedRule = CATEGORY_RULES.find((rule) =>
    rule.keywords.some((keyword) => normalized.includes(normalizeText(keyword)))
  );

  const category = matchedRule?.category || "Opći upit gosta";
  const subject = matchedRule?.subject || "Novi upit gosta";
  const priority = matchedRule?.priority || "NORMAL";
  const aiSummary = buildSummary({
    text,
    category,
    guestName,
    guestPhone,
    apartmentName
  });
  const suggestedReply = matchedRule
    ? matchedRule.reply({ businessName, guestName, guestPhone, apartmentName })
    : `${greeting(guestName)} hvala Vam na poruci. Zaprimili smo Vaš upit i proslijedit ćemo ga timu ${businessName} kako bi Vam se javili s točnim informacijama.`;

  return {
    category,
    subject,
    priority,
    aiSummary,
    suggestedReply
  };
}

function buildSummary({
  text,
  category,
  guestName,
  guestPhone,
  apartmentName
}: {
  text: string;
  category: string;
  guestName?: string | null;
  guestPhone?: string | null;
  apartmentName?: string | null;
}) {
  const parts = [
    guestName ? `Gost: ${guestName}` : null,
    guestPhone ? `Kontakt: ${guestPhone}` : null,
    apartmentName ? `Apartman: ${apartmentName}` : null,
    `Kategorija: ${category}`,
    `Poruka: ${text.trim()}`
  ].filter(Boolean);

  return parts.join(" | ");
}

function greeting(guestName?: string | null) {
  return guestName ? `Pozdrav ${guestName},` : "Pozdrav,";
}

function normalizeText(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/\s+/g, " ")
    .trim();
}
