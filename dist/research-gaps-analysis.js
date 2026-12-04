"use strict";

function analyzeResearchGaps({columns: headers, records, eligible}) {
  if (["Evidence ID", "Analysis status"].some(name => !headers.includes(name))) {
    throw new Error("The Evidence CSV needs Evidence ID and Analysis status columns.");
  }
  const namedHeaders = headers.filter(Boolean);
  if (new Set(namedHeaders).size !== namedHeaders.length) {
    throw new Error("The Evidence file has duplicate column names.");
  }

  const n = eligible.length;
  const basic = {collected: records.length, eligible: n, findings: []};
  if (!n) return basic;

  const gaps = basic.findings;
  const missing = value => !value || missingEvidence.test(value);
  const by = (field, match) => eligible.filter(row => match(row[field]));
  const count = (field, match = missing) => by(field, match).length;
  const ids = rows => rows.slice(0, 4).map(row => row["Evidence ID"]).join(", ");
  const indicator = (label, count, total = n, highlight = count / total >= .75 ? "critical" : count / total >= .35 ? "partial" : "") =>
    ({label, count, total, highlight});
  const timing = "90-day evidence as recorded";
  const action = "Next action as recorded";
  const reason = "Reason as recorded";

  const verified = count(timing, value => verifiedRepeat.test(value));
  const timingMissing = count(timing, value => missing(value) || /^(timing unknown|no repeat interval reported)$/i.test(value));
  const possiblePairs = by(timing, value => /^(timing stated for a specific booking pair|reported interval within 90 days · eligibility unverified)$/i.test(value));
  if (verified < n) gaps.push({
    gap: "Verified 90-day booking pairs",
    measures: [indicator("No verified 90-day pair in the sheet", n - verified), indicator("Booking timing missing", timingMissing)],
    evidence: possiblePairs.length ? `Possible pairs include ${ids(possiblePairs)}. The timing or eligibility is still unverified.` : "No accounts are tagged as possible booking pairs.",
    limitation: "To calculate the rate, we need eligible first bookings with a full 90 days of follow-up.",
    relevance: "We cannot measure the current rate or estimate how much an idea could improve it.",
    severity: "High", rationale: "Essential to counting eligible customers and repeats.",
  });

  const unknownActions = count(action, value => missing(value) || /^next action unknown$/i.test(value));
  const incompleteActions = by(action, value => /later (choice|sequence) unknown|switch unconfirmed|stated intention only/i.test(value));
  const scopedNonReturn = by(action, value => /^reported no return for that service$/i.test(value));
  if (unknownActions || incompleteActions.length || scopedNonReturn.length) gaps.push({
    gap: "What customers did next",
    measures: [indicator("Next action blank or unknown", unknownActions), indicator("Intent only or outcome unclear", incompleteActions.length)],
    evidence: scopedNonReturn.length ? `${ids(scopedNonReturn)} reports no return for the same service only.` : "Some accounts leave the next step unclear.",
    limitation: "We cannot reliably tell who booked again, switched, put it off or had no new need.",
    relevance: "Counting customers with no new need as lost would overstate what the app can fix.",
    severity: "High", rationale: "The next action determines which ideas are worth testing.",
  });

  const checkoutKnown = by(action, value => /^(tried checkout; later choice unknown|abandoned checkout and did it themselves)$/i.test(value));
  const checkoutNoAnchor = checkoutKnown.filter(row => /^no completed anchor or repeat reported$/i.test(row[timing]));
  if (checkoutNoAnchor.length) gaps.push({
    gap: "Link between checkout and repeat bookings",
    measures: [indicator("No first completed booking or repeat reported", checkoutNoAnchor.length, checkoutKnown.length)],
    evidence: `Examples include ${ids(checkoutNoAnchor)}.`,
    limitation: "The accounts show checkout problems. They give no completed first booking to link those problems to repeat behavior.",
    relevance: "Fixing checkout may help more customers book. The effect on repeat bookings is unclear.",
    severity: "High", rationale: "Determines whether checkout should be a repeat-booking priority.",
  });

  const city = count("City as stated");
  const household = count("Household type");
  const discovery = count("First discovery channel");
  const cityRecords = by("City as stated", value => !missing(value));
  if (city || household || discovery) gaps.push({
    gap: "City, household and how customers found UC",
    measures: [indicator("City missing", city), indicator("Household type missing", household), indicator("How they found UC missing", discovery)],
    evidence: cityRecords.length ? `Accounts that name a city include ${ids(cityRecords)}.` : "No eligible record states a city.",
    limitation: "Missing details prevent comparisons by city, household or how customers found UC.",
    relevance: "Harder to choose whom to target or know whether an idea applies to other groups.",
    severity: "Medium", rationale: "Mainly affects which groups the findings apply to.",
  });

  const uncategorized = count("Service category", value => missing(value) || /category unspecified/i.test(value));
  const platformCounts = new Map();
  for (const row of eligible) {
    const platform = publicPlatform(row) || "Unspecified platform";
    platformCounts.set(platform, (platformCounts.get(platform) || 0) + 1);
  }
  const [largestPlatform, largestCount] = [...platformCounts].sort((a,b) => b[1] - a[1])[0];
  if (uncategorized || largestCount / n > .5) gaps.push({
    gap: "Missing service categories and uneven sources",
    measures: [indicator("Service category missing or unspecified", uncategorized), indicator(largestPlatform + " share of eligible records", largestCount)],
    evidence: `Eligible records span ${platformCounts.size} platforms or source types, including records kept after screening.`,
    limitation: "The counts reflect uneven coverage and cannot show repeat rates by service.",
    relevance: "The source mix can push a theme up the rankings. Service comparisons need similar evidence.",
    severity: "Medium", rationale: "Rankings may differ across services.",
  });

  const priceRecords = by("Theme / manual metric tag", value => /^price or value$/i.test(value));
  const priceSupportsUC = priceRecords.filter(row => /competitive price of their first uc service/i.test(row[reason]));
  const priceFavorsAlternative = priceRecords.filter(row => /salontym offered the services within the customer.s budget/i.test(row[reason]));
  if (priceSupportsUC.length && priceFavorsAlternative.length) gaps.push({
    gap: "Mixed evidence on price",
    measures: [indicator("Records tagged “Price or value”", priceRecords.length, n)],
    evidence: `${ids(priceSupportsUC)} reports a competitive price on a first UC job. ${ids(priceFavorsAlternative)} reports that a competitor fit the budget. An earlier completed UC job is unverified.`,
    limitation: "These accounts cover different decisions. They cannot show whether price causes customers to return or switch.",
    relevance: "There is too little evidence to rank pricing ideas by their likely effect on repeat bookings.",
    severity: "Medium", rationale: "Affects how much weight to give pricing ideas.",
  });

  const expectations = count("Post-service expectation");
  const reasons = count(reason);
  if (expectations || reasons) gaps.push({
    gap: "Customer expectations and reasons often missing",
    measures: [indicator("Expected result missing", expectations), indicator("Reason missing", reasons)],
    evidence: "Counts reflect the sheet fields. Some source accounts may give more detail.",
    limitation: "We cannot consistently link the service experience to what customers did next.",
    relevance: "Harder to tell whether clearer service details, better support or better value would help customers rebook.",
    severity: "Medium", rationale: "Affects which app changes to test.",
  });
  return basic;
}
