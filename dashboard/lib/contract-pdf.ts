import fs from "node:fs";
import path from "node:path";
import PDFDocument from "pdfkit";

export type ContractPdfData = {
  contractNumber: string;
  generatedAt: Date;
  clientLegalName: string;
  clientOib: string | null;
  clientAddress: string | null;
  clientRepresentative: string | null;
  clientEmail: string | null;
  clientPhone: string | null;
  serviceName: string;
  planName: string | null;
  monthlyPriceCents: number;
  setupFeeCents: number;
  includedMinutes: number | null;
  overagePriceCentsPerMinute: number | null;
  minimumTermMonths: number;
  startsOn: Date | null;
  notes: string | null;
};

const blue = "#1261e8";
const navy = "#071a3d";
const muted = "#52627a";
const line = "#d7e0eb";

export async function createContractPdf(contract: ContractPdfData) {
  const provider = providerDetails();
  const fontPath = path.join(process.cwd(), "node_modules/@fontsource/noto-sans/files/noto-sans-latin-ext-400-normal.woff");
  if (!fs.existsSync(fontPath)) {
    throw new Error(`Contract PDF font is missing: ${fontPath}`);
  }

  const doc = new PDFDocument({
    size: "A4",
    margins: { top: 42, right: 50, bottom: 48, left: 50 },
    font: fontPath,
    info: {
      Title: `Ugovor ${contract.contractNumber}`,
      Author: provider.legalName,
      Subject: contract.serviceName
    },
    bufferPages: true
  });

  const chunks: Buffer[] = [];
  doc.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
  const completed = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  doc.registerFont("VoxRelay", fontPath);
  const font = "VoxRelay";

  doc.font(font);
  renderHeader(doc, contract);
  title(doc, "UGOVOR O PRUŽANJU USLUGE");
  paragraph(
    doc,
    `sklopljen između pružatelja usluge ${provider.legalName} i korisnika usluge ${contract.clientLegalName}.`
  );

  section(doc, "1. UGOVORNE STRANE");
  partyBox(doc, "Pružatelj usluge", [
    provider.legalName,
    provider.address,
    provider.oib ? `OIB: ${provider.oib}` : "OIB: ____________________",
    provider.email ? `Email: ${provider.email}` : "Email: ____________________",
    provider.iban ? `IBAN: ${provider.iban}` : ""
  ]);
  partyBox(doc, "Korisnik usluge", [
    contract.clientLegalName,
    contract.clientAddress || "Adresa: ____________________",
    contract.clientOib ? `OIB: ${contract.clientOib}` : "OIB: ____________________",
    contract.clientRepresentative
      ? `Zastupa: ${contract.clientRepresentative}`
      : "Zastupa: ____________________",
    contract.clientEmail ? `Email: ${contract.clientEmail}` : "",
    contract.clientPhone ? `Telefon: ${contract.clientPhone}` : ""
  ]);

  section(doc, "2. PREDMET I OPSEG USLUGE");
  numbered(doc, [
    `Pružatelj se obvezuje Korisniku omogućiti uslugu „${contract.serviceName}” u okviru paketa „${contract.planName || "individualna ponuda"}”.`,
    "Usluga obuhvaća funkcionalnosti navedene u prihvaćenoj ponudi, konfiguraciju sustava i pristup pripadajućem korisničkom dashboardu.",
    "Usluga se oslanja na telekomunikacijske, AI, hosting i druge vanjske pružatelje. Dostupnost pojedinih funkcija može ovisiti o njihovoj dostupnosti i pravilima korištenja.",
    "Dodatni razvoj, integracije ili rad izvan ugovorenog opsega naplaćuju se samo nakon prethodnog dogovora ugovornih strana."
  ]);

  section(doc, "3. CIJENA I PLAĆANJE");
  keyValueTable(doc, [
    ["Jednokratna implementacija", euro(contract.setupFeeCents)],
    ["Mjesečna naknada", euro(contract.monthlyPriceCents)],
    ["Uključene minute mjesečno", contract.includedMinutes == null ? "Prema ponudi" : String(contract.includedMinutes)],
    [
      "Prekoračenje uključene minute",
      contract.overagePriceCentsPerMinute == null
        ? "Prema ponudi"
        : `${euro(contract.overagePriceCentsPerMinute)} / min`
    ]
  ]);
  numbered(doc, [
    "Račun se plaća u roku navedenom na računu. Sve cijene iskazane su bez PDV-a, osim ako je izričito navedeno drugačije.",
    "Mjesečna potrošnja obračunava se po kalendarskom mjesecu. Neiskorištene uključene minute ne prenose se u sljedeći mjesec.",
    "Pružatelj može privremeno ograničiti uslugu u slučaju dospjelog nepodmirenog računa, uz prethodnu obavijest Korisniku."
  ]);

  section(doc, "4. TRAJANJE I PRESTANAK UGOVORA");
  const startText = contract.startsOn ? formatDate(contract.startsOn) : "datum aktivacije usluge";
  numbered(doc, [
    `Ugovor počinje ${startText} i sklapa se uz minimalno početno trajanje od ${contract.minimumTermMonths} mjeseca.`,
    "Nakon isteka početnog razdoblja ugovor se nastavlja na neodređeno vrijeme, osim ako je ponudom dogovoreno drugačije.",
    "Nakon početnog razdoblja svaka strana može otkazati ugovor pisanom obavijesti uz otkazni rok od 30 dana.",
    "U slučaju bitne povrede ugovornih obveza druga strana može raskinuti ugovor ako povreda nije otklonjena u razumnom roku nakon pisane obavijesti."
  ]);

  section(doc, "5. OBVEZE KORISNIKA");
  numbered(doc, [
    "Korisnik osigurava točne podatke, zakonite upute, aktualno radno vrijeme, usluge, cijene, raspoloživost i druge informacije potrebne za rad sustava.",
    "Korisnik je odgovoran za pregled rezervacija, poziva i obavijesti u dashboardu te za pravodobno postupanje kada sustav označi slučaj za ljudsku provjeru.",
    "Korisnik neće koristiti uslugu za nezakonite, obmanjujuće ili diskriminirajuće svrhe niti unositi podatke za koje nema pravnu osnovu."
  ]);

  section(doc, "6. PODACI, POVJERLJIVOST I SIGURNOST");
  numbered(doc, [
    "Ugovorne strane čuvaju kao povjerljive poslovne, tehničke i druge nejavne informacije do kojih dođu tijekom suradnje.",
    "Kada Pružatelj obrađuje osobne podatke u ime Korisnika, strane će prema potrebi sklopiti zaseban ugovor o obradi osobnih podataka.",
    "Korisnik ostaje voditelj obrade za podatke svojih pozivatelja i gostiju te je odgovoran za odgovarajuće obavijesti i pravnu osnovu obrade.",
    "Pružatelj primjenjuje razumne tehničke i organizacijske mjere, ali ne jamči apsolutnu zaštitu od svih sigurnosnih incidenata."
  ]);

  section(doc, "7. DOSTUPNOST I ODGOVORNOST");
  numbered(doc, [
    "Pružatelj će ulagati razumne napore da usluga bude stabilna i dostupna, ali ne jamči neprekidan rad bez pogrešaka.",
    "AI može pogrešno razumjeti govor ili podatak. Korisnik prihvaća da se kritične informacije i slučajevi označeni za provjeru trebaju pregledati.",
    "Pružatelj ne odgovara za prekide ili štetu uzrokovanu operatorima, internet vezom, vanjskim API servisima, višom silom ili netočnim uputama Korisnika.",
    "Ukupna ugovorna odgovornost Pružatelja, osim kada prisilni propisi određuju drugačije, ograničena je na iznos naknada koje je Korisnik platio u prethodna tri mjeseca."
  ]);

  section(doc, "8. ZAVRŠNE ODREDBE");
  numbered(doc, [
    "Ponuda, prilozi i naknadno potpisani aneksi čine sastavni dio ovog ugovora.",
    "Izmjene ugovora vrijede samo ako su potvrđene u pisanom ili drugom dokazivom elektroničkom obliku.",
    "Na ugovor se primjenjuje pravo Republike Hrvatske. Strane će sporove pokušati riješiti mirnim putem, a zatim pred stvarno nadležnim sudom.",
    "Ugovor je izrađen u dva jednaka primjerka, po jedan za svaku ugovornu stranu."
  ]);

  if (contract.notes) {
    section(doc, "9. POSEBNE NAPOMENE");
    paragraph(doc, contract.notes);
  }

  signatures(doc, provider.legalName, contract.clientLegalName);
  addFooters(doc, contract.contractNumber, font);
  doc.end();
  return completed;
}

function renderHeader(doc: PDFKit.PDFDocument, contract: ContractPdfData) {
  doc.rect(0, 0, doc.page.width, 10).fill(blue);
  doc.fillColor(navy).fontSize(20).text("Vox", 50, 35, { continued: true });
  doc.fillColor(blue).text("Relay");
  doc
    .fillColor(muted)
    .fontSize(8)
    .text(`Broj ugovora: ${contract.contractNumber}`, 350, 39, { width: 195, align: "right" })
    .text(`Generirano: ${formatDate(contract.generatedAt)}`, { width: 195, align: "right" });
  doc.moveTo(50, 78).lineTo(545, 78).strokeColor(line).stroke();
  doc.y = 95;
}

function title(doc: PDFKit.PDFDocument, text: string) {
  doc.fillColor(navy).fontSize(17).text(text, { align: "center" });
  doc.moveDown(0.35);
}

function section(doc: PDFKit.PDFDocument, text: string) {
  ensureSpace(doc, 70);
  doc.moveDown(0.55).fillColor(navy).fontSize(10.5).text(text);
  doc.moveDown(0.25);
}

function paragraph(doc: PDFKit.PDFDocument, text: string) {
  doc.fillColor("#23334d").fontSize(8.7).text(text, { lineGap: 2, align: "justify" });
  doc.moveDown(0.4);
}

function numbered(doc: PDFKit.PDFDocument, items: string[]) {
  items.forEach((item, index) => {
    ensureSpace(doc, 36);
    const y = doc.y;
    doc.circle(56, y + 5, 5).fill(blue);
    doc.fillColor("#ffffff").fontSize(6).text(String(index + 1), 53, y + 1.7, { width: 6, align: "center" });
    doc.fillColor("#23334d").fontSize(8.3).text(item, 68, y, { width: 477, lineGap: 1.5, align: "justify" });
    doc.y += 4;
  });
}

function partyBox(doc: PDFKit.PDFDocument, heading: string, rows: string[]) {
  ensureSpace(doc, 70);
  const values = rows.filter(Boolean);
  const height = 29 + values.length * 12;
  const y = doc.y;
  doc.roundedRect(50, y, 495, height, 5).fillAndStroke("#f7faff", line);
  doc.fillColor(navy).fontSize(8.8).text(heading, 62, y + 10);
  doc.fillColor("#34445d").fontSize(8).text(values.join("\n"), 62, y + 25, { lineGap: 2 });
  doc.y = y + height + 7;
}

function keyValueTable(doc: PDFKit.PDFDocument, rows: string[][]) {
  ensureSpace(doc, 100);
  const y = doc.y;
  rows.forEach(([label, value], index) => {
    const rowY = y + index * 22;
    doc.rect(50, rowY, 330, 22).fill(index % 2 ? "#ffffff" : "#f7faff");
    doc.rect(380, rowY, 165, 22).fill(index % 2 ? "#ffffff" : "#f7faff");
    doc.fillColor("#43536b").fontSize(8).text(label, 60, rowY + 7, { width: 310 });
    doc.fillColor(navy).fontSize(8).text(value, 390, rowY + 7, { width: 145, align: "right" });
  });
  doc.rect(50, y, 495, rows.length * 22).strokeColor(line).stroke();
  doc.y = y + rows.length * 22 + 6;
}

function signatures(doc: PDFKit.PDFDocument, providerName: string, clientName: string) {
  ensureSpace(doc, 125);
  doc.moveDown(1.4);
  const y = doc.y;
  doc.fillColor(muted).fontSize(8).text("Mjesto i datum: ______________________________", 50, y);
  const lineY = y + 65;
  doc.moveTo(50, lineY).lineTo(265, lineY).strokeColor("#65738a").stroke();
  doc.moveTo(330, lineY).lineTo(545, lineY).strokeColor("#65738a").stroke();
  doc.fillColor(navy).fontSize(8).text(providerName, 50, lineY + 7, { width: 215, align: "center" });
  doc.text(clientName, 330, lineY + 7, { width: 215, align: "center" });
  doc.fillColor(muted).fontSize(7).text("Pružatelj usluge", 50, lineY + 21, { width: 215, align: "center" });
  doc.text("Korisnik usluge", 330, lineY + 21, { width: 215, align: "center" });
  doc.y = lineY + 40;
}

function addFooters(doc: PDFKit.PDFDocument, contractNumber: string, font: string) {
  const pages = doc.bufferedPageRange();
  for (let index = pages.start; index < pages.start + pages.count; index += 1) {
    doc.switchToPage(index);
    const previousY = doc.y;
    const previousBottomMargin = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    doc.font(font).fillColor("#78869a").fontSize(6.5);
    doc.moveTo(50, 801).lineTo(545, 801).strokeColor(line).stroke();
    doc.text(contractNumber, 50, 810, { width: 220, lineBreak: false });
    doc.text(`Stranica ${index + 1} / ${pages.count}`, 325, 810, {
      width: 220,
      align: "right",
      lineBreak: false
    });
    doc.page.margins.bottom = previousBottomMargin;
    doc.y = previousY;
  }
}

function ensureSpace(doc: PDFKit.PDFDocument, needed: number) {
  if (doc.y + needed > 780) doc.addPage();
}

function euro(cents: number) {
  return `${new Intl.NumberFormat("hr-HR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(cents / 100)} EUR`;
}

function formatDate(date: Date) {
  return new Intl.DateTimeFormat("hr-HR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "Europe/Zagreb"
  }).format(date);
}

function providerDetails() {
  return {
    legalName: process.env.CONTRACT_PROVIDER_LEGAL_NAME || "VoxRelay",
    oib: process.env.CONTRACT_PROVIDER_OIB || "",
    address: process.env.CONTRACT_PROVIDER_ADDRESS || "Adresa: ____________________",
    email: process.env.CONTRACT_PROVIDER_EMAIL || "support@voxrelay.example",
    iban: process.env.CONTRACT_PROVIDER_IBAN || ""
  };
}
