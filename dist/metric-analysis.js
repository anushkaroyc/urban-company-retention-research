"use strict";

const routeLabels = ["UC only", "UC and another option", "Another option only", "No option recorded"];
const outcomeLabels = ["Reported repeat", "Reported no repeat after 90 days", "Early or unsure"];
const metricPlans = [
  {id:"routine", stages:["supply-choice","repeat"], title:"Rebook from service history", status:"Investigate first",
    segment:"Customers with regular cleaning or salon needs",
    problem:"Customers may have to set up the same service again.",
    barrier:"Check whether finding the same service is difficult when the need returns.",
    change:"Show the previous service and package in booking history.",
    behavior:"Customers complete another booking from their history when the need returns.",
    kpi:"Track whether starting from booking history helps customers with a new need complete another booking within 90 days.",
    constraint:"How often customers need the service limits how often this can help.", address:"App can simplify rebooking"},
  {id:"access", stages:["consider","alternative","barrier"], title:"Show available options before checkout", status:"Check what blocks booking",
    segment:"Customers with an urgent or small cleaning need",
    problem:"Customers may wait for an opening or learn about requirements late.",
    barrier:"It’s unclear whether a suitable slot or package was hard to find or unavailable.",
    change:"Show available slots, requirements and any alternatives earlier.",
    behavior:"More customers who find a suitable option complete the booking.",
    kpi:"Track 90-day repeat completion and how often attempted bookings are completed.",
    constraint:"Available slots and minimum-order rules still limit what customers can book.", address:"App can show options. Supply limits them."},
  {id:"trust", stages:["supply-choice","alternative","repeat"], title:"Find a familiar professional", status:"Compare with service history",
    segment:"Customers who prefer a professional they know",
    problem:"Customers may prefer someone they already trust.",
    barrier:"Customers may have trouble checking who is available before booking.",
    change:"Show the previous professional if available. Offer the same service otherwise.",
    behavior:"Customers who want the same professional return to UC and complete another job.",
    kpi:"Track 90-day repeat completion and how often customers choose the same professional or the fallback.",
    constraint:"The option depends on the professional’s availability.", address:"App can show the professional. Availability varies."},
  {id:"scope", stages:["consider","alternative","barrier"], title:"Explain what’s included and how to get help", status:"Check the link to repeat bookings",
    segment:"Customers unsure what’s included or how to get help",
    problem:"Customers may need clearer service details and follow-up options.",
    barrier:"Unclear details may discourage a new booking. Follow-up can also concern the original job.",
    change:"Explain what’s included and show how to get help with the original job separately.",
    behavior:"Customers with a new need find and complete the right service.",
    kpi:"Track 90-day repeat completion for new jobs. Count redos separately.",
    constraint:"The outcome still depends on service quality and whether the repair works.", address:"App can explain what’s included. Service quality still matters."},
];

function metricSample(matrix) {
  const names = matrix[0].map(cellText);
  const lookup = Object.fromEntries(["Did you help choose","Which service","What prompted","What most influenced","What one thing","Did you complete another"].map(prefix => [prefix,names.find(name => name.startsWith(prefix))]));
  const used = prefix => lookup[prefix];
  const routes = names.filter(name => name.startsWith("What else came up"));
  const valid = sheetObjects(matrix).filter(row => eligibleFormResponse(row, used("Did you help choose"), used("Which service")));
  return valid.map(row => {
    const selected = routes.map(name => row[name]);
    const uc = selected.includes("Urban Company");
    const other = selected.some(value => ["Other app / brand", "Local / referral", "DIY / household"].includes(value));
    const outcome = row[used("Did you complete another")];
    return {
      uc, other, need: uc || other,
      noNeed: selected.length > 0 && selected.every(value => value === "No need"),
      route:routeLabels[uc ? (other ? 1 : 0) : (other ? 2 : 3)],
      trigger:row[used("What prompted")] || "Unknown",
      category:row[used("Which service")],
      driver:row[used("What most influenced")] || "Unknown",
      improvement:row[used("What one thing")] || "Unknown",
      outcome:/^yes/i.test(outcome) ? outcomeLabels[0] : /at least 90 days/i.test(outcome) ? outcomeLabels[1] : outcomeLabels[2],
    };
  });
}

const ratioMetric = (n, d) => d ? `${n} / ${d}` : "—";
function cellMetric(n, d) {
  return `<span class="cross-value ${n ? "cross-present" : ""}" style="--intensity:${d ? 9 + Math.round(n / d * 29) : 0}%">${ratioMetric(n,d)}</span>`;
}

function renderDriverTree(rows, repeat, nonrepeat) {
  const known = rows.filter(r => r.need);
  const evidence = [
    {id:"no-need",parent:"",name:"No further need reported",value:ratioMetric(rows.filter(r => r.noNeed).length,rows.length),label:"From Form answers",note:"Respondents selected “No need” in every category asked about. Customers can only rebook when a need arises."},
    {id:"supply-choice",parent:"",name:"Another need reported",value:ratioMetric(known.length,rows.length),label:"Observed in Form",note:"Respondents chose a provider or did it themselves for at least one need."},
    {id:"consider",parent:"supply-choice",name:"Did they consider UC?",value:"Unmeasured",label:"Unknown",note:`${ratioMetric(known.filter(r => !r.uc && r.other).length,known.length)} chose another option only. The Form did not ask whether they considered UC.`},
    {id:"alternative",parent:"supply-choice",name:"Did they choose another option over UC?",value:"Unmeasured",label:"Unknown",note:`${ratioMetric(known.filter(r => r.uc && r.other).length,known.length)} chose UC and another option. The Form cannot tell whether both were for the same need.`},
    {id:"barrier",parent:"supply-choice",name:"Did anything stop the booking?",value:"Unmeasured",label:"Unknown",note:`${ratioMetric(nonrepeat.filter(r => r.uc).length,nonrepeat.length)} reported no repeat and chose UC for a need. We don’t know whether they tried or completed that booking.`},
    {id:"repeat",parent:"supply-choice",name:"Completed another booking",value:ratioMetric(repeat.length,rows.length),label:"Reported in Form",note:"Booking dates and eligibility are unverified."},
    {id:"unknown",parent:"",name:"Too early or unsure",value:ratioMetric(rows.length-repeat.length-nonrepeat.length,rows.length),label:"Unresolved",note:"These responses are left out when comparing reasons for repeat and non-repeat."},
  ];
  const print = parent => `<ul>${evidence.filter(branch => branch.parent === parent).map(branch => `<li>
    <button type="button" class="tree-node" data-stage="${branch.id}" aria-pressed="${branch.id === activeMetricBranch}">
      <span><b>${escape(branch.name)}</b><small>${escape(branch.note)}</small></span>
      <span><strong>${branch.value}</strong><small>${escape(branch.label)}</small></span>
    </button>${evidence.some(child => child.parent === branch.id) ? print(branch.id) : ""}</li>`).join("")}</ul>`;
  get("metric-tree").innerHTML = `<div class="tree-root">First completed booking</div>${print("")}`;
  get("metric-tree").querySelectorAll("button").forEach(button =>
    button.addEventListener("click", () => {
      activeMetricBranch = activeMetricBranch === button.dataset.stage ? "" : button.dataset.stage;
      renderDecisionDashboard();
      get("metric-tree").querySelector(`[data-stage="${button.dataset.stage}"]`)?.focus();
    }));
}

function renderDecisionSensitivity(primary) {
  const values = [
    validationAnalysis(researchInputs.evidence,primary,false),
    validationAnalysis(researchInputs.evidence,primary,true),
    validationAnalysis(researchInputs.evidence,primary,true,true),
  ];
  const definitions = ["All eligible records","Without complaint sites and records marked negative","Also without YouTube"];
  get("decision-sensitivity").innerHTML = table(["Theme",...definitions],
    values[0].results.map((theme,i) => [theme.label,...values.map(result =>
      cellMetric(result.results[i].publicHits.length,result.publicN))]));
}

function renderOpportunityBehavior({publicRecords, results, publicN}) {
  const labels = pathOutcomes.slice(0, 3);
  const groups = new Map(labels.map(label => [label, []]));
  for (const record of publicRecords) {
    const account = publicAccount(record);
    groups.get(reportedActionOutcome(account))?.push(account);
  }
  const included = [...groups.values()].reduce((n, group) => n + group.length, 0);
  const panel = get("metric-behavior");
  if (!included) {
    panel.replaceChildren();
    text("metric-behavior-note", publicN ? "None of the selected public accounts report these behaviors." : "No public accounts in this view.");
    return;
  }
  const columns = [...groups.values()];
  const entries = metricPlans.map(plan => {
    const theme = results.find(result => result.id === plan.id);
    const matches = new Set(theme.publicHits);
    return {plan, theme, hits: columns.map(group => group.filter(account => matches.has(account.record)))};
  });
  panel.innerHTML = table(["Opportunity theme", ...labels.map((label, i) => `${label} (${columns[i].length})`)],
    entries.map(({plan, theme, hits}, row) => [
      plan.title,
      ...hits.map((accounts, column) => {
        const denominator = columns[column].length;
        if (!accounts.length) return cellMetric(0, denominator);
        const percent = (100 * accounts.length / denominator).toFixed(1);
        return `<button type="button" class="segment-link" data-theme-row="${row}" data-behavior="${column}"
          aria-label="${escape(theme.label)} · ${escape(labels[column])} · ${accounts.length} of ${denominator} accounts">${ratioMetric(accounts.length, denominator)} · ${percent}%</button>`;
      }),
    ]));
  panel.querySelectorAll("[data-theme-row]").forEach(button => button.addEventListener("click", () => {
    const {theme, hits} = entries[button.dataset.themeRow];
    const column = Number(button.dataset.behavior);
    openDrawer(`${theme.label} · ${labels[column]}`, hits[column]);
  }));
  text("metric-behavior-note", `${included.toLocaleString()} of ${publicN.toLocaleString()} selected public accounts describe one of these behaviors. The shares describe theme mentions in small groups. They do not measure 90-day repeat rates.`);
}

function refreshFormAnalysis(rows, repeat, nonrepeat) {
  const tally = (group, field) => count(group,field);
  const prepare = group => ({
    n:group.length,reason:tally(group,"driver"),anyNeed:group.filter(r => r.need).length,
    ucRoute:group.filter(r => r.uc).length,outsideRoute:group.filter(r => r.other).length,
  });
  const groups = {repeat:prepare(repeat),noRepeat:prepare(nonrepeat)};
  const cohorts = Object.fromEntries(Object.keys(tally(rows,"category")).map(label => [label,{
    n:rows.filter(r => r.category === label).length,
    repeat:repeat.filter(r => r.category === label).length,
    noRepeat:nonrepeat.filter(r => r.category === label).length,
  }]));
  renderFormValidation({n:rows.length,total:sheetObjects(researchInputs.primary).length,
    followupUnclear:rows.length-repeat.length-nonrepeat.length,groups,cohorts,improvements:tally(rows,"improvement")});
}

let activeMetricBranch = "";
let activeOpportunity = "";

function renderOpportunityMatrix(validation, rows, repeat, nonrepeat) {
  const byTheme = Object.fromEntries(validation.results.map(theme => [theme.id,theme]));
  const availability = group => group.filter(r => r.driver.toLowerCase().includes("availability")).length;
  const supporting = {
    routine:`${ratioMetric(byTheme.routine.publicHits.length,validation.publicN)} public accounts mention a recurring need. Check whether those customers struggled to find the service before prioritizing a shortcut.`,
    access:`Availability or urgency was cited by ${ratioMetric(availability(nonrepeat),nonrepeat.length)} respondents who reported no repeat and ${ratioMetric(availability(repeat),repeat.length)} who reported a repeat. ${ratioMetric(byTheme.access.publicHits.length,validation.publicN)} public accounts mention booking or availability.`,
    trust:`${ratioMetric(byTheme.trust.publicHits.length,validation.publicN)} public accounts and ${ratioMetric(byTheme.trust.formCount,rows.length)} Form respondents mention trust or familiarity.`,
    scope:`${ratioMetric(byTheme.scope.publicHits.length,validation.publicN)} public accounts mention what they expected or what the service included. Check whether these issues affected a new booking.`,
  };
  const selected = activeMetricBranch ? metricPlans.filter(plan => plan.stages.includes(activeMetricBranch)) : metricPlans;
  get("clear-branch").hidden = !activeMetricBranch;
  text("metric-actions-title", activeMetricBranch ? "Showing ideas for this step." : "Select an idea to see why it might help and what supports it.");
  const detail = get("metric-detail");
  if (!selected.length) {
    get("metric-actions").innerHTML = "<p>No idea is linked to this step. How often customers need a service or gaps in follow-up limit what we know.</p>";
    detail.innerHTML = "";
    return;
  }
  if (!selected.some(plan => plan.id === activeOpportunity)) activeOpportunity = selected[0].id;
  get("metric-actions").innerHTML = table(["Opportunity","Who it helps","Public · Form","What the app can change","Confidence"],
    selected.map(plan => {
      const t = byTheme[plan.id];
      return [plan.title,escape(plan.segment),
        `<button class="segment-link" type="button" aria-pressed="${plan.id === activeOpportunity}" data-op="${plan.id}" aria-label="View evidence for ${escape(plan.title)}">${ratioMetric(t.publicHits.length,validation.publicN)} · ${ratioMetric(t.formCount,rows.length)}</button>`,
        escape(plan.address),`<span class="cross-value">${t.score}/100</span>`];
    }));
  get("metric-actions").querySelectorAll("button[data-op]").forEach(button => button.addEventListener("click",() => {
    activeOpportunity = button.dataset.op;
    renderOpportunityMatrix(validation, rows, repeat, nonrepeat);
    get("metric-actions").querySelector(`[data-op="${activeOpportunity}"]`)?.focus();
  }));
  const plan = selected.find(p => p.id === activeOpportunity);
  const t = byTheme[plan.id];
  detail.innerHTML = `<article class="opportunity-detail"><div class="heading"><h4>${escape(plan.title)}</h4><span class="metric-status">${escape(plan.status)}</span></div>
    <dl><dt>Problem</dt><dd>${escape(plan.problem)}</dd><dt>Barrier</dt><dd>${escape(plan.barrier)}</dd><dt>Product change</dt><dd>${escape(plan.change)}</dd><dt>How it could help</dt><dd>${escape(plan.behavior)}</dd><dt>What to measure</dt><dd>${escape(plan.kpi)}</dd></dl>
    <p><b>Finding</b> ${escape(supporting[plan.id])}</p><p><b>Limitation</b> ${escape(plan.constraint)}</p>
    <button id="show-opp-evidence" type="button">Open public evidence (${t.publicHits.length})</button></article>`;
  get("show-opp-evidence").addEventListener("click", () => openDrawer(plan.title, t.publicHits.map(row => ({
    id:row["Evidence ID"],source:row["Source type"],url:row["Source URL"],summary:row["Theme / manual metric tag"],
    note:row["Evidence caveat"],reason:row["Reason as recorded"],
  }))));
}

function renderDecisionDashboard() {
  const primary = researchInputs.primary;
  const rows = metricSample(primary);
  const repeat = rows.filter(r => r.outcome === outcomeLabels[0]);
  const nonrepeat = rows.filter(r => r.outcome === outcomeLabels[1]);
  const selected = selectedPublicGroup();
  const metricEvidence = selected ? {...researchInputs.evidence, eligible: selected.rows.map(row => row.record)} : researchInputs.evidence;
  const validation = validationAnalysis(metricEvidence,primary,get("confidence-without-complaints").checked);
  get("metric-selection").hidden = !selected;
  text("metric-selection-label", selected ? `Public group · ${selected.label} · ${selected.rows.length} of ${researchInputs.accounts.length} accounts` : "");
  renderDecisionSensitivity(primary);
  renderOpportunityBehavior(validation);
  refreshFormAnalysis(rows,repeat,nonrepeat);
  renderDriverTree(rows,repeat,nonrepeat);
  renderOpportunityMatrix(validation,rows,repeat,nonrepeat);
}

get("clear-branch").addEventListener("click",() => { activeMetricBranch=""; renderDecisionDashboard(); });
get("confidence-without-complaints").addEventListener("change", renderDecisionDashboard);
window.addEventListener("validation:data", renderDecisionDashboard);
