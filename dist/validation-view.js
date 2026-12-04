"use strict";

function showResearchSources() {
  text("confidence-status", `Evidence: ${researchInputs.evidenceSource} · Form: ${researchInputs.primarySource}`);
}

function showConfidenceMix() {
  const result = validationAnalysis(researchInputs.evidence, researchInputs.primary, get("confidence-without-complaints").checked);
  const {results, formN, publicN} = result;
  const percentage = (n, d) => d ? n / d * 100 : 0;
  const label = (n, d) => d ? `${n}/${d} · ${percentage(n, d).toFixed(1)}%` : "No eligible records";
  text("confidence-negative", `The filter would remove ${result.omitted} of ${result.publicAll} eligible public records. Of ${result.rated} records with a sentiment label, ${result.negative} are marked negative. Filtering shows whether complaints affect the findings. Posts still reflect who chose to speak up.`);
  text("confidence-silent", `${result.nonrepeatUC} of ${result.nonrepeat} respondents who reported no repeat still chose UC for another need. That could mean an attempt or a completed job. A lack of public posts says little about whether customers returned. The Form reflects only the people it reached.`);
  get("confidence-bars").innerHTML = results.map(theme => `<div class="theme-bars">
    <strong>${escape(theme.label)}</strong><div>${[[theme.publicHits.length, publicN], [theme.formCount, formN]].map(([n, d], i) =>
      `<div class="theme-bar"><span class="track" aria-hidden="true"><span class="theme-fill series-${i}" style="width:${d ? percentage(n,d) : 0}%"></span></span><span>${label(n,d)}</span></div>`).join("")}</div>
  </div>`).join("");
  get("confidence-heat").innerHTML = table(["Theme","Source comparison","Confidence"],
    results.map(t => [t.label, `<span class="agreement ${t.agreement === "Converges on theme" ? "converges" : ""}">${escape(t.agreement === "Converges on theme" ? "Seen in both sources" : t.agreement)}</span>`,
      `<button class="cell-button score score-${t.score}" data-theme="${t.id}" aria-label="${escape(t.label)}, confidence ${t.score} out of 100">${t.score}/100</button>`]));
  get("confidence-heat").querySelectorAll("button").forEach(button => button.addEventListener("click", () => {
    const t = results.find(theme => theme.id === button.dataset.theme);
    openDrawer(t.label, t.publicHits.map(r => ({
      id:r["Evidence ID"], source:r["Source type"], url:r["Source URL"],
      summary:r["Theme / manual metric tag"], note:r["Evidence caveat"],
    })), `<div class="drawer-intro"><p>Secondary research ${label(t.publicHits.length, publicN)}. Google Form ${label(t.formCount, formN)}.</p><p>${escape(t.leverage)}</p><ul>${t.checks.map(([ok, reason]) => `<li>${ok ? "Met" : "Unmet"} · ${escape(reason)}</li>`).join("")}</ul></div>`);
  }));
  renderConfidenceScatter(results);
  const checks = result.evalRows;
  const compared = checks.filter(row => row.actual).length;
  const matches = checks.filter(row => row.matches).length;
  text("confidence-eval-summary", compared ?
    `${matches} of ${compared} examples with a saved AI label agreed with the reviewer.` :
    "There are no saved AI labels for these examples in the current evidence.");
  get("confidence-eval").innerHTML = table(["Review ID", "What the reviewer found", "What AI marked", "Did they agree?"],
    checks.map(row => [row.id, escape(row.label), escape(row.matches ? row.plainTag : row.actual || "No saved label"),
      row.matches ? "Yes" : row.actual ? "No" : "Could not check"]));
}

function renderConfidenceScatter(results) {
  const x = score => 42 + score * 2.82;
  const y = score => 155 - (score - 1) * 64;
  const groups = new Map();
  for (const theme of results) {
    if (!theme.publicHits.length && !theme.formCount) continue;
    const key = `${theme.score}/${theme.impact}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(theme);
  }
  const xGrid = [0,25,50,75,100].map(score =>
    `<path d="M${x(score)} 27V155"/><text x="${x(score)}" y="174" text-anchor="middle">${score}</text>`).join("");
  const yGrid = [1,2,3].map(score =>
    `<path d="M42 ${y(score)}H324"/><text x="27" y="${y(score)+4}" text-anchor="middle">${score}</text>`).join("");
  const points = [...groups.values()].map(group => {
    const [t] = group;
    const name = group.map(a => a.label).join(", ");
    return `<circle cx="${x(t.score)}" cy="${y(t.impact)}" r="${group.length > 1 ? 8 : 5}" tabindex="0" aria-label="${escape(name)}, confidence ${t.score}, impact ${t.impact}"><title>${escape(name)}</title></circle>`;
  }).join("");
  get("confidence-scatter").innerHTML = `<svg viewBox="0 0 350 200" role="img" aria-label="Estimated impact, 1 to 3, versus evidence confidence, 0 to 100">${xGrid}${yGrid}${points}<text x="180" y="194" text-anchor="middle">Confidence</text></svg>
    <ul class="scatter-labels">${[...groups.values()].map(group => `<li>${escape(group.map(t => t.label).join(", "))} <b>${group[0].score}/100 · ${group[0].impact}/3</b></li>`).join("")}</ul>`;
}

const primaryUpload = get("primary-form-file");
const choosePrimary = get("primary-choose-file");
choosePrimary.addEventListener("click", () => primaryUpload.click());
primaryUpload.addEventListener("change", async () => {
  const [file] = primaryUpload.files;
  if (!file) return;
  choosePrimary.disabled = true;
  text("primary-upload-status", "Reading CSV…");
  try {
    const rows = readValidationCsv((await file.text()).replace(/^\uFEFF/, ""));
    const {formN} = validationAnalysis(researchInputs.evidence, rows, false);
    if (!sheetObjects(rows).length) throw new Error("The CSV has no response rows.");

    researchInputs.primary = rows;
    researchInputs.primarySource = "Uploaded CSV";
    text("primary-file-name", file.name);
    text("primary-upload-status", `Loaded ${formN.toLocaleString()} eligible Form responses.`);
    window.dispatchEvent(new Event("validation:data"));
  } catch (error) {
    text("primary-upload-status", `${error.message} Still using the active Form responses.`);
  } finally {
    primaryUpload.value = "";
    choosePrimary.disabled = false;
  }
});

get("confidence-without-complaints").addEventListener("change", showConfidenceMix);
for (const event of ["secondary:data", "validation:data"]) {
  window.addEventListener(event, () => {
    showResearchSources();
    showConfidenceMix();
  });
}
showResearchSources();
showConfidenceMix();
