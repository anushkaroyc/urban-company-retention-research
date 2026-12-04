"use strict";

const get = id => document.getElementById(id);
const text = (id, value) => { get(id).textContent = value; };
const entities = {"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"};
const escape = value => String(value ?? "").replace(/[&<>"']/g, char => entities[char]);
const count = (rows, key) => Object.fromEntries([...new Set(rows.map(row => row[key]))]
  .map(value => [value, rows.filter(row => row[key] === value).length]));
const actions = [
  "Same UC service", "Multiple UC categories", "Two completed UC services", "Routine UC use",
  "Competitor", "Local provider for same fault", "Local fix after refund", "Local provider",
  "Did it themselves", "No return for that service", "Retried after a failed booking",
  "Prior use, sequence unknown", "Tried checkout, outcome unknown",
  "Recommendation only", "Intention only", "Next action unknown",
];
const timings = ["Routine described", "Approximate booking interval", "Verified 90-day pair",
  "Unverified booking pair", "Refund or corrective work", "No completed pair reported", "Occasion only", "Timing unknown"];
const actionsWithoutObservedBehavior = new Set(["Recommendation only", "Intention only", "Next action unknown"]);
function refreshPublicFilters() {
  for (const [id, field] of [["service", "category"], ["platform", "source"]]) {
    const select = get(id);
    const current = select.value;
    const options = [...new Set(researchInputs.accounts.map(row => row[field]))].sort();
    select.length = 1;
    for (const option of options) select.append(new Option(option, option));
    select.value = options.includes(current) ? current : "";
  }
}

function currentRows() {
  const service = get("service").value;
  const platform = get("platform").value;
  const mode = get("mode").value;
  return researchInputs.accounts.filter(row =>
    (!service || row.category === service) &&
    (!platform || row.source === platform) &&
    (mode !== "curated" || row.curated) &&
    (mode !== "no-complaint" || !row.complaint) &&
    (mode !== "actions" || row.direct?.length || (row.action && !actionsWithoutObservedBehavior.has(row.action))));
}

function chart(id, counts, order, onSelect) {
  const max = Math.max(1, ...Object.values(counts));
  get(id).innerHTML = order.map(label => {
    const n = counts[label] || 0;
    const clickable = Boolean(onSelect && n);
    const type = clickable ? "button" : "div";
    const attrs = clickable ? ` type="button" data-label="${escape(label)}"` : "";
    return `<${type} class="dot-row"${attrs}><span>${escape(label)}</span><span class="dot-track" aria-hidden="true"><i style="left:${100*n/max}%"></i></span><b>${n}</b></${type}>`;
  }).join("");
  get(id).querySelectorAll("button").forEach(button =>
    button.addEventListener("click", () => onSelect(button.dataset.label)));
}

function renderActionCoverage(labelId, buttonId, total, unclear) {
  text(labelId, total ? `${(total - unclear.length).toLocaleString()} of ${total.toLocaleString()} accounts shown` : "");
  const button = get(buttonId);
  button.hidden = !unclear.length;
  button.textContent = `${unclear.length.toLocaleString()} unclear or intent only`;
  button.onclick = unclear.length ? () => openDrawer(unclearActionLabel, unclear) : null;
}

function renderPathFlow(accounts) {
  const reported = [];
  const unclear = [];
  for (const row of accounts) {
    const outcome = reportedActionOutcome(row);
    if (outcome) reported.push({row, outcome});
    else unclear.push(row);
  }
  renderActionCoverage("path-denominator", "path-unclear", accounts.length, unclear);
  if (!reported.length) {
    get("paths-chart").innerHTML = accounts.length ?
      "<p>No accounts in this view report a next action for the flow.</p>" : "<p>No accounts match these filters.</p>";
    return;
  }
  const namedCounts = count(reported.map(({row}) => row).filter(row =>
    !["Unspecified", "Multiple categories"].includes(row.category)), "category");
  const named = Object.keys(namedCounts).sort((a,b) => namedCounts[b] - namedCounts[a] || a.localeCompare(b)).slice(0,4);
  const rows = reported.map(({row, outcome}) => ({row, outcome, category: row.category === "Unspecified" ?
    "Service unspecified" : named.includes(row.category) ? row.category : "Other services"}));
  const categories = [...named, "Other services", "Service unspecified"].filter(category => rows.some(row => row.category === category));
  const outcomes = pathOutcomes.filter(outcome => rows.some(row => row.outcome === outcome));
  const rowHeight = Math.min(12, 250 / rows.length);
  const offset = 14;
  const gap = 22;
  function positions(labels, key) {
    let top = offset;
    return Object.fromEntries(labels.map(label => {
      const height = rows.filter(row => row[key] === label).length * rowHeight;
      const pos = {start:top,height,cursor:top};
      top += height + gap;
      return [label,pos];
    }));
  }
  const left = positions(categories,"category");
  const right = positions(outcomes,"outcome");
  const height = rows.length * rowHeight + Math.max(categories.length,outcomes.length) * gap + offset;
  const links = [];
  for (const category of categories) {
    for (const action of outcomes) {
      const bucket = rows.filter(row => row.category === category && row.outcome === action);
      if (!bucket.length) continue;
      const size = bucket.length * rowHeight;
      const start = left[category].cursor + size/2, end = right[action].cursor + size/2;
      left[category].cursor += size;
      right[action].cursor += size;
      links.push({category,action,bucket:bucket.map(({row}) => row),start,end,size});
    }
  }
  get("paths-chart").innerHTML = `<svg viewBox="0 0 670 ${height}" role="group" aria-label="Service category and reported next action">
    ${links.map((link,i) => `<path d="M178 ${link.start} C285 ${link.start} 323 ${link.end} 428 ${link.end}" stroke-width="${link.size}" data-path="${i}" tabindex="0" role="button" aria-label="${escape(link.category + " to " + link.action + ", " + link.bucket.length + " records")}"><title>${escape(link.category + " · " + link.action + " · " + link.bucket.length)}</title></path>`).join("")}
    ${Object.entries(left).map(([name,pos])=>`<rect x="169" y="${pos.start}" width="9" height="${pos.height}"/><text x="161" y="${pos.start+pos.height/2+4}" text-anchor="end">${escape(name)} · ${Math.round(pos.height/rowHeight)}</text>`).join("")}
    ${Object.entries(right).map(([name,pos])=>`<rect x="428" y="${pos.start}" width="9" height="${pos.height}"/><text x="446" y="${pos.start+pos.height/2+4}">${escape(name)} · ${Math.round(pos.height/rowHeight)}</text>`).join("")}</svg>`;
  get("paths-chart").querySelectorAll("[data-path]").forEach(path => {
    const link = links[path.dataset.path];
    const show = () => openDrawer(link.category+" · "+link.action,link.bucket);
    path.addEventListener("click",show);
    path.addEventListener("keydown",event => {
      if (event.key === "Enter" || event.key === " ") { event.preventDefault(); show(); }
    });
  });
}

function account(row) {
  const details = [
    ["Next action as recorded", row.reportedAction],
    ["Reason for booking", row.trigger],
    ["Expected result", row.expectation],
    ["Reason", row.reason],
    ["Timing", row.interval],
  ].filter(([, value]) => value && value !== "Unknown");
  const sourceLink = /^https?:\/\//i.test(row.url || "") ?
    `<a href="${escape(row.url)}" target="_blank" rel="noopener noreferrer">Open source</a>` : "";
  return `<article class="account">
    <h3>${escape(row.id)} · ${escape(row.source)}${row.service ? " · " + escape(row.service) : ""}</h3>
    ${row.action ? `<p>${escape(row.action)} · ${escape(row.timing)}</p>` : ""}
    ${row.quote ? `<blockquote>${escape(row.quote)}</blockquote>` : ""}
    ${row.summary ? `<p>${escape(row.summary)}</p>` : ""}
    ${details.map(([label, value]) => `<p><span class="details-label">${escape(label)}</span> · ${escape(value)}</p>`).join("")}
    ${row.note ? `<p class="caption">${escape(row.note)}</p>` : ""}
    ${sourceLink}</article>`;
}

function openDrawer(title, rows, context = "") {
  text("drawer-title", title);
  get("drawer-content").innerHTML = context + (rows.length ? rows.map(account).join("") :
    '<p class="empty">No accounts match these filters.</p>');
  get("evidence").showModal();
  get("evidence").scrollTop = 0;
}

function table(headings, rows) {
  const header = headings.map(label => `<th scope="col">${escape(label)}</th>`).join("");
  const body = rows.map(([label, ...cells]) => `<tr><th scope="row">${escape(label)}</th>${cells.map(cell => `<td>${cell}</td>`).join("")}</tr>`).join("");
  return `<table><thead><tr>${header}</tr></thead><tbody>${body}</tbody></table>`;
}

function renderPaths(rows) {
  renderPathFlow(rows);
  chart("timing-chart", count(rows, "timing"), timings, label => openDrawer(label, rows.filter(row => row.timing === label)));
  const segment = get("segment").value;
  const groups = Object.keys(count(rows, segment)).sort((a, b) => (a === "Unknown") - (b === "Unknown") || a.localeCompare(b));
  const shownActions = actions.filter(action => rows.some(row => row.action === action));
  const heads = ["Segment", "Accounts", ...shownActions];
  const cells = groups.map((group, gi) => {
    const selected = rows.filter(row => row[segment] === group);
    return [group, selected.length, ...shownActions.map((action, ai) => {
      const n = selected.filter(row => row.action === action).length;
      return n ? `<button class="cell-button" data-group="${gi}" data-action="${ai}" aria-label="${escape(group + ", " + action + ", " + n + " accounts")}">${n}</button>` : "–";
    })];
  });
  get("matrix").innerHTML = cells.length ? table(heads, cells) : "<p>No accounts match these filters.</p>";
  get("matrix").querySelectorAll("button").forEach(button => {
    button.addEventListener("click", () => {
      const group = groups[button.dataset.group];
      const action = shownActions[button.dataset.action];
      openDrawer(group + " · " + action, rows.filter(row => row[segment] === group && row.action === action));
    });
  });
}

function showTab(target = location.hash.slice(1)) {
  const tabs = ["analysis", "paths", "validation", "metric-analysis", "confidence"];
  const active = target === "opportunities" ? "metric-analysis" : tabs.includes(target) ? target : "metric-analysis";
  for (const tab of tabs) {
    get(tab).hidden = tab !== active;
    if (tab === active) get("nav-" + tab).setAttribute("aria-current", "page");
    else get("nav-" + tab).removeAttribute("aria-current");
  }
  get("filters").hidden = ["validation", "analysis", "confidence", "metric-analysis"].includes(active);
}

function renderPublic() {
  renderPaths(currentRows());
}

for (const id of ["service", "platform", "mode", "segment"]) get(id).addEventListener("change", renderPublic);
get("reset").addEventListener("click", () => {
  for (const id of ["service", "platform", "mode"]) get(id).value = "";
  renderPublic();
});
get("evidence").addEventListener("click", event => { if (event.target === get("evidence")) get("evidence").close(); });
for (const link of document.querySelectorAll(".tabs a, .brand")) {
  link.addEventListener("click", event => {
    event.preventDefault();
    showTab(link.getAttribute("href").slice(1));
  });
}
window.addEventListener("secondary:data", () => {
  if (get("evidence").open) get("evidence").close();
  get("drawer-content").replaceChildren();
  refreshPublicFilters();
  renderPublic();
});
refreshPublicFilters();
renderPublic();
showTab();
