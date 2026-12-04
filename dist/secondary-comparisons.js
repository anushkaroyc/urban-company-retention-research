"use strict";

const publicBehaviorLabels = ["Reported repeat UC use", "Routine UC use", "Other or unclear"];
const reasonPatterns = [
  ["Price or billing", /price|cost|budget|cheap|afford|expensive|value|bill|charge|fee|upsell|₹/i],
  ["Quality or outcome", /qualit|effective|disappoint|satisf|workmanship|stains?|resolv|replac|frustrat|damage|polite|profess(?:ional(?:ism)?|ionally)|poor|result|service issue/i],
  ["Availability or reliability", /availab|slot|appointment|reliab|reschedul|no.show|urgent|urgency|timely|punctual|late|cancel|minimum.order/i],
  ["Trust or familiarity", /trust|familiar|same (?:person|professional|barber)|safety|friendly|preference for|kept booking a professional/i],
  ["Support or follow-up", /support|follow.up|refund|complaint|warranty|chatbot|second opinion/i],
  ["Convenience or routine", /convenien|ease|easy|effort|routine|monthly|regular|recurr|pamper|hassle/i],
  ["Scope or service options", /scope|includ|options|package|what they|expect|service coverage/i],
];

function reasonThemes(row) {
  if (!row.reason || missingEvidence.test(row.reason)) return [];
  const reasons = row.reason.replace(/^coded from review text:\s*/i, "").split(/;| · /)
    .filter(reason => !/^(retention(?: \/ repeat booking)?|repeat booking|non-repeat|unknown)$/i.test(reason.trim()));
  return [...new Set(reasons.flatMap(reason => {
    const labels = reasonPatterns.filter(([, pattern]) => pattern.test(reason)).map(([label]) => label);
    return labels.length ? labels : ["Other recorded reason"];
  }))];
}

function publicBehavior(row) {
  if (reportedRepeatActions.has(row.action) || row.timing === "Verified 90-day pair") return 0;
  return row.action === "Routine UC use" ? 1 : 2;
}

function actionGroup(row) {
  if (!reportedActionOutcome(row)) return unclearActionLabel;
  if (otherOptionActions.has(row.action)) return "Chose another option";
  return row.action;
}

let publicSelection = "";
let publicComparisonRows = [];

function publicGroupLabel(row, mode) {
  if (mode === "category") return row.category;
  if (mode === "reason") return row.reasons[0] || "Reason not recorded";
  return actionGroup(row);
}

function selectedPublicGroup() {
  if (!publicSelection) return null;
  const mode = get("decision-segment").value;
  const rows = publicComparisonRows.filter(row => publicGroupLabel(row, mode) === publicSelection);
  return rows.length ? {label:publicSelection, rows} : null;
}

function renderPublicReasons(rows) {
  const repeats = rows.filter(row => publicBehavior(row) === 0);
  const alternatives = rows.filter(row => otherOptionActions.has(row.action) && publicBehavior(row) === 2);
  const [repeat, alternative] = [repeats, alternatives].map(group => group.filter(row => row.reasons.length));
  const themes = [...new Set([...repeat, ...alternative].flatMap(row => row.reasons))];
  const entries = themes.map(label => ({
    label, hits: [repeat, alternative].map(group => group.filter(row => row.reasons.includes(label))),
  })).sort((a,b) => b.hits[0].length + b.hits[1].length - a.hits[0].length - a.hits[1].length ||
    a.label.localeCompare(b.label));
  const container = get("decision-drivers");
  const cell = (hits, base, i, groupIndex) => hits.length ?
    `<button type="button" class="segment-link" data-reason="${i}" data-cohort="${groupIndex}">${ratioMetric(hits.length, base.length)}</button>` :
    cellMetric(0, base.length);
  container.innerHTML = entries.length ? table(["Recorded reason", "Reported repeat", "Chose another option", "Difference"],
    entries.map(({label, hits:[a,b]}, i) => {
      const difference = repeat.length && alternative.length ?
        100 * (b.length / alternative.length - a.length / repeat.length) : null;
      return [label, cell(a, repeat, i, 0), cell(b, alternative, i, 1),
        difference === null ? "—" : `<span class="delta">${difference > 0 ? "+" : ""}${difference.toFixed(1)} pp</span>`];
    })) : "";
  container.querySelectorAll("button[data-reason]").forEach(button => button.addEventListener("click", () => {
    const entry = entries[button.dataset.reason];
    const index = Number(button.dataset.cohort);
    openDrawer(entry.label + " · " + (index ? "Chose another option" : "Reported repeat"), entry.hits[index]);
  }));
  const coverage = `${repeat.length} of ${repeats.length} repeat accounts and ${alternative.length} of ${alternatives.length} other-option accounts record a reason. Each account can mention several reasons.`;
  text("decision-testing", !entries.length ? "No accounts in this view link a recorded reason to either behavior." :
    coverage + (repeat.length && alternative.length ?
      " Difference is the other-option share minus the repeat share." : " Only one group has recorded reasons to compare."));
}

function renderPublicComparisons() {
  const mode = get("decision-segment").value;
  const groupsByLabel = new Map();
  const unclear = [];
  for (const row of publicComparisonRows) {
    const label = publicGroupLabel(row, mode);
    if (!groupsByLabel.has(label)) {
      groupsByLabel.set(label, {label, rows:[], totals:[0,0,0], shown:0, shownTotals:[0,0,0]});
    }
    const group = groupsByLabel.get(label);
    const behavior = publicBehavior(row);
    group.rows.push(row);
    group.totals[behavior]++;
    if (reportedActionOutcome(row)) {
      group.shown++;
      group.shownTotals[behavior]++;
    } else {
      unclear.push(row);
    }
  }
  const groups = [...groupsByLabel.values()].sort((a,b) =>
    (b.totals[0] + b.totals[1]) - (a.totals[0] + a.totals[1]) || b.rows.length - a.rows.length || a.label.localeCompare(b.label));
  const displayed = groups.filter(group => group.shown);
  const max = Math.max(1, ...displayed.map(group => group.shown));
  renderActionCoverage("segment-coverage", "segment-unclear", publicComparisonRows.length, unclear);
  const selected = selectedPublicGroup();
  get("segment-selection").hidden = !selected;
  text("segment-selection-label", selected ? `Public group · ${selected.label} · ${selected.rows.length} of ${publicComparisonRows.length} accounts` : "");
  get("segment-columns").innerHTML = displayed.length ? `<div class="outcome-key">${publicBehaviorLabels.map((label,i) =>
    `<span><i class="outcome-${i}"></i>${escape(label)}</span>`).join("")}</div>
    <div class="segment-columns">${displayed.map(({label, shown, shownTotals}, i) => `<button type="button" data-group="${i}"
      aria-pressed="${selected?.label === label}"
      aria-label="${escape(label)}, ${shown} reported actions. ${escape(shownTotals.map((n,j) => publicBehaviorLabels[j] + " " + n).join(", "))}">
      <span class="column-area"><span class="column-stack" style="height:${100*shown/max}%">${shownTotals.map((n,j) =>
        `<span class="outcome-${j}" style="height:${100*n/shown}%"></span>`).join("")}</span></span>
      <span class="column-name">${escape(label)} <b>${shown}</b></span></button>`).join("")}</div>` : groups.length ?
      "<p>No accounts in this view report an action for the chart.</p>" : "";
  get("decision-segments").innerHTML = groups.length ? table(["Group", "Accounts", ...publicBehaviorLabels],
    groups.map(({label, rows, totals}, i) => [label,
      `<button type="button" class="segment-link" data-accounts="${i}" aria-label="Open ${rows.length} accounts for ${escape(label)}">${rows.length}</button>`,
      ...totals.map(n => cellMetric(n, rows.length))])) : "";
  get("segment-columns").querySelectorAll("button").forEach(button => button.addEventListener("click", () => {
    const label = displayed[button.dataset.group].label;
    updatePublicSelection(publicSelection === label ? "" : label);
    get("segment-columns").querySelector(`[data-group="${button.dataset.group}"]`)?.focus();
  }));
  get("decision-segments").querySelectorAll("button").forEach(button => button.addEventListener("click", () => {
    const group = groups[button.dataset.accounts];
    openDrawer(group.label, group.rows);
  }));
  const verified = publicComparisonRows.filter(row => row.timing === "Verified 90-day pair").length;
  text("decision-segment-note", groups.length ?
    `${publicComparisonRows.length.toLocaleString()} eligible accounts · ${verified} verified 90-day pairs. The table counts every eligible account once.` +
    (groups.some(group => group.totals[0] || group.totals[1]) ? "" : " This view has no reported repeat or routine use.") +
    (mode === "reason" ? " Accounts are grouped by their first recorded reason theme." : "") :
    (researchInputs.evidenceSource === "Loading baseline" ? "Loading public accounts…" : "No eligible public accounts are available."));
  renderPublicReasons(selected?.rows || publicComparisonRows);
}

function updatePublicSelection(label) {
  publicSelection = label;
  renderPublicComparisons();
  renderDecisionDashboard();
}

get("decision-segment").addEventListener("change", () => updatePublicSelection(""));
for (const id of ["clear-segment","clear-metric-segment"]) {
  get(id).addEventListener("click", () => updatePublicSelection(""));
}
window.addEventListener("secondary:data", () => {
  publicComparisonRows = researchInputs.accounts.map(row => ({...row, reasons:reasonThemes(row)}));
  updatePublicSelection("");
});
updatePublicSelection("");
