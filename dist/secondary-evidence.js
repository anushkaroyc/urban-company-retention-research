"use strict";

function secondaryEvidence(matrix) {
  // Normalize once so each view accepts the same column names and counts the same records.
  const [header = [], ...rows] = matrix;
  const normalized = [header.map(cellText), ...rows];
  const records = sheetObjects(normalized).filter(row => row["Evidence ID"]);
  return {columns: normalized[0], records, eligible: eligiblePublicEvidence(records)};
}

const researchInputs = {
  evidence: {columns: [], records: [], eligible: []},
  accounts: [],
  primary: window.VALIDATION_SNAPSHOT.primary,
  evidenceSource: "Loading baseline",
  primarySource: "Default responses",
};

const verifiedRepeat = /^(verified eligible booking pair within 90 days|verified eligible 90-day repeat)$/i;
const missingEvidence = /^(unknown|not stated|not recorded|unspecified|n\/?a|[-–—])$/i;

function evidenceCategory(service) {
  if (!service || missingEvidence.test(service) || /category unspecified/i.test(service)) return "Unspecified";
  if (/^multiple\b/i.test(service)) return "Multiple categories";
  const groups = [
    ["Cleaning", /clean|bathroom/i],
    ["Salon & spa", /salon|\bspa\b|massage|makeup|facial|wax|haircut/i],
    ["Repair & AC", /\bac\b|appliance|repair|water.filter|water.purifier|washing.machine/i],
    ["Pest control", /pest|cockroach/i],
    ["Painting", /paint/i],
    ["Trades", /plumb|electric|carpentr/i],
  ];
  const matches = groups.filter(([, pattern]) => pattern.test(service));
  return matches.length > 1 ? "Multiple categories" : matches[0]?.[0] || service;
}

const nextActions = new Map([
  ["returned to uc for same service", "Same UC service"],
  ["reported recurring repeat", "Routine UC use"],
  ["reported habitual uc use", "Routine UC use"],
  ["reported same-service repeat", "Same UC service"],
  ["reported two completed cleaning sessions", "Same UC service"],
  ["used uc across categories", "Multiple UC categories"],
  ["reported two completed services", "Two completed UC services"],
  ["returned to uc after a failed first booking", "Retried after a failed booking"],
  ["used a competitor", "Competitor"],
  ["used a local provider", "Local provider"],
  ["used local provider; prior uc use unknown", "Local provider"],
  ["abandoned checkout and did it themselves", "Did it themselves"],
  ["reported no return for that service", "No return for that service"],
  ["stated intention only", "Intention only"],
  ["reported prior use; later sequence unknown", "Prior use, sequence unknown"],
  ["tried checkout; later choice unknown", "Tried checkout, outcome unknown"],
  ["recommended local repair; switch unconfirmed", "Recommendation only"],
]);
const reportedRepeatActions = new Set(["Same UC service", "Multiple UC categories", "Two completed UC services"]);
const otherOptionActions = new Set(["Competitor", "Local provider", "Local provider for same fault",
  "Local fix after refund", "Did it themselves"]);
const pathOutcomes = ["Reported repeat UC use", "Routine UC use", "Chose another option",
  "Retried after a failed booking", "Reported no return for that service"];
const unclearActionLabel = "Next action unclear or intent only";

function reportedActionOutcome({action}) {
  if (reportedRepeatActions.has(action)) return pathOutcomes[0];
  if (otherOptionActions.has(action)) return pathOutcomes[2];
  if (action === "No return for that service") return pathOutcomes[4];
  return pathOutcomes.includes(action) ? action : "";
}

const bookingTimings = new Map([
  ["cadence only", "Routine described"],
  ["timing stated for a specific booking pair", "Approximate booking interval"],
  ["reported interval within 90 days · eligibility unverified", "Approximate booking interval"],
  ["exclusion mentioned", "Refund or corrective work"],
  ["90-day pair unverified", "Unverified booking pair"],
  ["no completed anchor or repeat reported", "No completed pair reported"],
  ["occasion recalled; no booking dates", "Occasion only"],
]);

function publicAccount(row) {
  const service = row["Service category"];
  const next = row["Next action as recorded"];
  const reportedTiming = row["90-day evidence as recorded"];
  const note = row["Evidence caveat"];
  let action = nextActions.get((next || "").toLowerCase()) || "Next action unknown";
  if (action === "Local provider" && /same (fault|issue|problem)/i.test(note || "")) {
    action = /refund/i.test(note) ? "Local fix after refund" : "Local provider for same fault";
  }
  return {
    id: row["Evidence ID"],
    record: row,
    source: publicPlatform(row) || "Unspecified",
    url: row["Source URL"],
    category: evidenceCategory(service),
    service,
    action,
    timing: verifiedRepeat.test(reportedTiming) ? "Verified 90-day pair" :
      bookingTimings.get((reportedTiming || "").toLowerCase()) || "Timing unknown",
    reportedAction: next && !missingEvidence.test(next) && action !== "Next action unknown" ? next : "",
    curated: normalizeEvidenceStatus(row["Analysis status"]) === "curated signal",
    complaint: /trustpilot|complaint forum/i.test(row["Source type"]),
    city: row["City as stated"] || "Unknown",
    household: row["Household type"] || "Unknown",
    discovery: row["First discovery channel"] || "Unknown",
    trigger: row["Need trigger"],
    expectation: row["Post-service expectation"],
    reason: row["Reason as recorded"],
    interval: row["Timing / cadence"],
    note,
    quote: row["Source excerpt"] === row["Evidence text as supplied"] ? "" : row["Source excerpt"],
    summary: row["Evidence text as supplied"],
  };
}
