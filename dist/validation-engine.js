"use strict";

const validationThemes = [
  {id:"routine", label:"Recurring need", secondary:/routine|cadence|recurr|repeat maintenance|move.related|occasion/i,
    primary:/routine upkeep|event, guests or move/i, driver:/routine|cadence|remember to rebook/i, impact:1,
    leverage:"Good timing and booking history may help when a need returns."},
  {id:"trust", label:"Trust and familiarity", secondary:/trust|familiar|preferred barber|same professional|safety/i,
    primary:/trust|professional i know/i, driver:/trust/i, impact:2,
    leverage:"Help customers rebook a professional they know, when available."},
  {id:"repair", label:"Repair and follow-up", secondary:/repair follow.up|unresolved|warranty|first.time fix|diagnos|corrective/i,
    primary:/still needed help|easier follow.up|better follow.up|guarantee/i, driver:/follow.up|still needed help/i, impact:2,
    leverage:"Show customers what to do after a problem. Fixes to the original job do not count as repeats."},
  {id:"scope", label:"Service expectations", secondary:/scope|included|expectation|service quality|service experience|service effectiveness/i,
    primary:/details about what.s included|clearer scope|what.s included/i, driver:/scope|service quality|what.s included/i, impact:2,
    leverage:"Explain what’s included and what to expect. Quality still depends on how the job is done."},
  {id:"access", label:"Booking and availability", secondary:/availability|slot|checkout|minimum.order|appointment|booking access|lead time/i,
    primary:/availability|urgency|ease of booking|convenient slot/i, driver:/availability|urgency|ease of booking/i, impact:3,
    leverage:"Make suitable services and open slots easier to find. Capacity and pricing rules still limit what’s available."},
  {id:"value", label:"Price and value clarity", secondary:/price|billing|cost|value|charge|upsell/i,
    primary:/price|offer/i, driver:/price|offer/i, impact:2,
    leverage:"Explain the total price and what it covers. This idea leaves prices and discounts as they are."},
];

const validationBenchmarks = [
  {id:"UC001", label:"The customer booked waxing regularly. Exact booking dates are unknown.",
    plainTag:"Booked the same service again. Only the usual frequency was recorded.",
    fields:["Next action as recorded","90-day evidence as recorded"], match:/^returned to uc for same service · cadence only$/i},
  {id:"UC007", label:"A local technician fixed the same problem after UC refunded the job.",
    plainTag:"Used a local provider. The refunded UC job does not count.",
    fields:["Next action as recorded","90-day evidence as recorded","Evidence caveat"], match:/^used a local provider · exclusion mentioned · .*refund.*same issue/i},
  {id:"UC009", label:"The customer said they planned to book again. A second booking was not reported.",
    plainTag:"Plans to book again.",
    fields:["Next action as recorded"], match:/^stated intention only$/i},
  {id:"UC026", label:"The customer booked again. It is unclear whether it was within 90 days.",
    plainTag:"Booked the same service again. The 90-day timing is unclear.",
    fields:["Next action as recorded","Evidence caveat"], match:/^returned to uc for same service · .*within 90 days unverified/i},
];

function eligibleFormResponse(row, pick, category) {
  const service = row[category];
  return /^yes$/i.test(row[pick]) && Boolean(service) && !/^(nothing|insta[\s-]*help)$/i.test(service);
}

const cellText = value => String(value ?? "").trim();
function sheetObjects(matrix) {
  const [header = [], ...rows] = matrix;
  const names = header.map(cellText);
  if (!names.length) throw new Error("No header row found.");
  return rows.filter(row => row.some(value => cellText(value)))
    .map(row => Object.fromEntries(names.map((name, i) => [name, cellText(row[i])])));
}

function publicPlatform(row) {
  const platform = row["Source type"];
  return /^youtube/i.test(platform) ? "YouTube" : platform;
}

const reviewedStatuses = new Set(["curated signal", "verified gap evidence"]);
const publicEvidenceStatuses = ["Curated signal", "Useful candidate", "Verified gap evidence", "Source-traced signal"];

function normalizeEvidenceStatus(status) {
  return cellText(status).toLowerCase().replace(/\s+/g, " ");
}

function isEligibleEvidence(row) {
  const status = normalizeEvidenceStatus(row["Analysis status"]);
  if (status === "source-traced signal") {
    return Boolean(row["Native source ID"] && /^https?:\/\//i.test(row["Source URL"] || "") &&
      row["Evidence text as supplied"]);
  }
  return reviewedStatuses.has(status) || status === "useful candidate";
}

function eligiblePublicEvidence(evidence) {
  const seen = new Set();
  return evidence.filter(r => {
    const id = r["Canonical ID"] || r["Evidence ID"];
    if (!id || !isEligibleEvidence(r) || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

function validationAnalysis(evidence, primary, excludeComplaints, excludeYouTube = false) {
  const responses = sheetObjects(primary);
  const fields = primary[0].map(cellText);
  const field = pattern => fields.find(name => pattern.test(name));
  const pick = field(/^Did you help choose/);
  const category = field(/^Which service/);
  const outcome = field(/^Did you complete another/);
  const after = field(/^What actually happened/);
  const trigger = field(/^What prompted/);
  const driver = field(/^What most influenced/);
  const change = field(/^What one thing/);
  if (![pick, category, outcome, after, trigger, driver, change].every(Boolean)) {
    throw new Error("Upload a Form responses CSV with the column headers.");
  }
  const publicRows = evidence.eligible;
  const isNegative = r => /^negative$/i.test(r["Sentiment as recorded"] || "");
  const complaint = r => /trustpilot|complaint forum/i.test(r["Source type"] || "") || isNegative(r);
  const selected = publicRows.filter(r => (!excludeComplaints || !complaint(r)) &&
    (!excludeYouTube || publicPlatform(r) !== "YouTube"));
  const eligible = responses.filter(row => eligibleFormResponse(row, pick, category));
  const formCount = ({primary: match, driver: driverMatch, id}) => eligible.filter(r =>
    match.test([r[trigger], r[driver], r[change], id === "repair" ? r[after] : ""].join(" ")) ||
    (driverMatch.test(r[driver]) && id !== "routine"));
  const results = validationThemes.map(theme => {
    const publicHits = selected.filter(r => theme.secondary.test([
      r["Theme / manual metric tag"], r["Reason as recorded"], r["Need trigger"],
    ].join(" ")));
    const formHits = formCount(theme);
    const platforms = new Set(publicHits.map(publicPlatform).filter(Boolean));
    const behavior = publicHits.some(r => reviewedStatuses.has(normalizeEvidenceStatus(r["Analysis status"])) &&
      /returned|used |tried|abandon|completed|repeat|contacted/i.test(r["Next action as recorded"]) &&
      !/intention|recommended/i.test(r["Next action as recorded"]));
    const checks = [
      [publicHits.length && formHits.length, "Theme appears in both sources"],
      [behavior, "A reviewed public account describes an action"],
      [formHits.some(r => theme.driver.test(r[driver])), "A Form respondent gave this as a reason"],
      [platforms.size >= 2, "At least two public platforms"],
    ];
    let agreement = "Insufficient evidence";
    if (selected.length && eligible.length) {
      if (publicHits.length && formHits.length) agreement = "Converges on theme";
      else if (publicHits.length) agreement = "Public only";
      else if (formHits.length) agreement = "Form only";
    }
    return {...theme, publicHits, formCount:formHits.length, checks, agreement,
      score:checks.filter(([present]) => present).length * 25};
  });
  const routeFields = fields.filter(name => /^What else came up/.test(name));
  const nonrepeat = eligible.filter(r => /at least 90 days/i.test(r[outcome]));
  return {results, publicRecords:selected, publicN:selected.length, formN:eligible.length, publicAll:publicRows.length,
    omitted:publicRows.filter(complaint).length, rated:publicRows.filter(r => r["Sentiment as recorded"]).length,
    negative:publicRows.filter(isNegative).length, nonrepeat:nonrepeat.length,
    nonrepeatUC:nonrepeat.filter(r => routeFields.some(f => r[f] === "Urban Company")).length,
    evalRows:validationBenchmarks.map(b => {
      const row = evidence.records.find(r => r["Evidence ID"] === b.id);
      const actual = b.fields.map(k => row?.[k]).filter(Boolean).join(" · ");
      return {...b, actual, matches: Boolean(actual && b.match.test(actual))};
    })};
}

function readValidationCsv(text) {
  const rows = []; let row = [], value = "", inQuote = false;
  for (let i = 0; i <= text.length; i++) {
    const char = text[i];
    if (inQuote) {
      if (char === '"' && text[i + 1] === '"') { value += '"'; i++; }
      else if (char === '"') inQuote = false;
      else if (char === undefined) throw new Error("Unclosed quoted CSV field.");
      else value += char;
    } else if (char === '"' && value === "") inQuote = true;
    else if (char === ",") { row.push(value); value = ""; }
    else if (char === undefined || char === "\n" || char === "\r") {
      row.push(value); rows.push(row); row = []; value = "";
      if (char === "\r" && text[i + 1] === "\n") i++;
    } else value += char;
  }
  return rows;
}
