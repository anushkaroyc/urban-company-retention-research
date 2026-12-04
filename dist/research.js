"use strict";

function cards(id, stats) {
  get(id).innerHTML = stats.map(([value, label, description]) =>
    `<div class="kpi"><strong>${escape(value)}</strong><span>${escape(label)}</span><p>${escape(description)}</p></div>`).join("");
}

function renderCoverageGaps(rows) {
  const fields = {"Specific service named": r => r.category !== "Unspecified" && r.category !== "Multiple categories",
    "City named": r => r.city, "Household type given": r => r.household,
    "How they found UC": r => r.discovery,
    "Verified dates for a 90-day repeat": r => r.timing === "Verified 90-day pair"};
  const counts = Object.fromEntries(Object.entries(fields).map(([label, select]) =>
    [label, rows.filter(row => {
      const value = select(row);
      return value && !missingEvidence.test(value) && String(value).toLowerCase() !== "unsure";
    }).length]));
  chart("analysis-coverage", counts, Object.keys(counts));
}

function renderFormValidation(survey) {
  const {repeat, noRepeat} = survey.groups;
  const ratio = (n, d) => d ? `${n} / ${d}` : "—";
  text("survey-base", `${survey.n} of ${survey.total} respondents reported a recent, eligible UC service.`);
  cards("form-kpis", [[repeat.n, "Reported another completed booking", "Booking dates unverified"],
    [noRepeat.n, "Reported no repeat after 90 days", "90-day follow-up self-reported"],
    [survey.followupUnclear, "Too early or unsure", "Omitted from the comparison"]]);
  const pairs = [repeat, noRepeat];
  const heads = ["Response", "Reported repeat", "Reported no repeat"];
  const reasons = [...new Set([...Object.keys(repeat.reason), ...Object.keys(noRepeat.reason)])];
  get("form-contrast").innerHTML = table(heads,
    reasons.map(label => [label, ...pairs.map(p => ratio(p.reason[label] || 0, p.n))]));
  text("form-reading", `${ratio(noRepeat.reason["Availability or urgency"] || 0, noRepeat.n)} who reported no repeat cited availability or urgency, compared with ${ratio(repeat.reason["Availability or urgency"] || 0, repeat.n)} who reported another booking. The small sample does not show whether slots were unavailable or hard to find.`);
  get("form-routes").innerHTML = table(heads, [
    ["Reported another need", ...pairs.map(p => ratio(p.anyNeed, p.n))],
    ["Chose UC for a need", ...pairs.map(p => ratio(p.ucRoute, p.n))],
    ["Chose another option for a need", ...pairs.map(p => ratio(p.outsideRoute, p.n))],
  ]);
  text("form-check", `${ratio(noRepeat.ucRoute, noRepeat.n)} who reported no repeat chose UC for another need. The Form does not show whether they tried, booked, cancelled or completed that job.`);
  const improvements = Object.keys(survey.improvements).sort((a, b) => survey.improvements[b] - survey.improvements[a]);
  chart("form-preferences", survey.improvements, improvements);
  get("form-segments").innerHTML = table(["Reported service", "Total", "Reported repeat", "No repeat after 90 days", "Too early or unsure"],
    Object.entries(survey.cohorts).map(([category, group]) =>
      [category, group.n, group.repeat, group.noRepeat, group.n - group.repeat - group.noRepeat]));
}

function renderSecondarySources() {
  const {records, eligible} = researchInputs.evidence;
  const platforms = new Map();
  for (const row of records) {
    const platform = publicPlatform(row) || "Unspecified";
    if (!platforms.has(platform)) platforms.set(platform, {collected:0, eligible:0});
    platforms.get(platform).collected++;
  }
  for (const row of eligible) platforms.get(publicPlatform(row) || "Unspecified").eligible++;
  const ordered = [...platforms].sort((a,b) => b[1].collected - a[1].collected || a[0].localeCompare(b[0]));
  text("source-totals", `${records.length} collected · ${eligible.length} included in analysis · ${platforms.size} platforms`);
  get("source-platforms").innerHTML = ordered.map(([name, counts]) => `<li>
    <h4>${escape(name)}</h4>
    <dl><div><dt>Collected</dt><dd>${counts.collected}</dd></div><div><dt>Eligible</dt><dd>${counts.eligible}</dd></div></dl>
  </li>`).join("");
}

function renderSecondaryResearch() {
  renderCoverageGaps(researchInputs.accounts);
  renderSecondarySources();
}

window.addEventListener("secondary:data", renderSecondaryResearch);
renderSecondaryResearch();
