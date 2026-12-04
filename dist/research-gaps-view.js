"use strict";

{
  const base = get("gap-audit-base");
  const status = get("gap-audit-status");
  const matrix = get("gap-audit-matrix");
  const fileInput = get("gap-evidence-file");
  const chooseFile = get("gap-choose-file");
  const fileName = get("gap-file-name");
  const baselineFile = "urban_company_secondary_research_dashboard_ready.csv";
  let requestId = 0;

  function state(message, warning = false) {
    status.textContent = message;
    status.dataset.state = warning ? "warning" : "ready";
  }

  function displayAudit(audit) {
    const {collected, eligible, findings} = audit;
    base.textContent = `${eligible.toLocaleString()} eligible records out of ${collected.toLocaleString()} Evidence rows. Each count shows its own total.`;
    matrix.hidden = false;
    if (!findings.length) {
      matrix.textContent = eligible ? "These checks found no gaps." : "The Evidence tab has no eligible records.";
      return;
    }
    const measure = ({label, count, total, highlight}) => {
      const percent = (100 * count / total).toFixed(1).replace(/\.0$/, "");
      return `<span class="gap-cell-detail"><span class="gap-chip ${escape(highlight)}">${count}/${total} · ${percent}%</span> ${escape(label)}</span>`;
    };
    matrix.innerHTML = `<table class="gap-matrix">
      <thead><tr><th scope="col">Research gap</th><th scope="col">Evidence</th><th scope="col">Limitation</th><th scope="col">Why it matters</th><th scope="col">Severity</th></tr></thead>
      <tbody>${findings.map(({gap, measures, evidence, limitation, relevance, severity, rationale}) => `<tr data-severity="${escape(severity)}">
        <th scope="row">${escape(gap)}</th>
        <td>${measures.map(measure).join("")}<span class="gap-cell-detail">${escape(evidence)}</span></td>
        <td>${escape(limitation)}</td><td>${escape(relevance)}</td>
        <td><span class="gap-chip gap-severity ${severity.toLowerCase()}">${escape(severity)}</span><span class="gap-cell-detail">${escape(rationale)}</span></td>
      </tr>`).join("")}</tbody></table>`;
  }

  function applyEvidence(matrix, filename, source) {
    const evidence = secondaryEvidence(matrix);
    const audit = analyzeResearchGaps(evidence);
    if (!audit.collected) throw new Error(`${filename} contains no rows with an Evidence ID.`);
    if (!audit.eligible) {
      const counts = new Map();
      for (const row of evidence.records) {
        const label = row["Analysis status"] || "(blank)";
        counts.set(label, (counts.get(label) || 0) + 1);
      }
      const statuses = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 4)
        .map(([label, count]) => `“${label.length > 64 ? label.slice(0, 63) + "…" : label}” (${count.toLocaleString()})`);
      const suffix = counts.size > statuses.length ? ", and others" : "";
      throw new Error(`${filename} has ${audit.collected.toLocaleString()} Evidence rows and no eligible records. Analysis status values found: ${statuses.join(", ")}${suffix}. Eligible rows use one of these statuses: ${publicEvidenceStatuses.join(", ")}. Source-traced rows also need a source URL, a native source ID, and the review text.`);
    }
    researchInputs.accounts = evidence.eligible.map(publicAccount);
    researchInputs.evidence = evidence;
    researchInputs.evidenceSource = source;
    fileName.textContent = filename;
    displayAudit(audit);
    window.dispatchEvent(new Event("secondary:data"));
    return audit;
  }

  chooseFile.addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", async () => {
    const [file] = fileInput.files;
    if (!file) return;
    chooseFile.disabled = true;
    const attempt = ++requestId;
    state("Reading the Evidence CSV…");
    try {
      const csv = (await file.text()).replace(/^\uFEFF/, "");
      if (attempt !== requestId) return;
      const audit = applyEvidence(readValidationCsv(csv), file.name, "Uploaded CSV");
      state(`${file.name} loaded · ${audit.eligible.toLocaleString()} eligible public records. Secondary research views updated for this session.`);
    } catch (error) {
      if (attempt === requestId) state(`${error.message} The dashboard kept the previous data.`, true);
    } finally {
      fileInput.value = "";
      chooseFile.disabled = false;
    }
  });

  async function loadBaseline() {
    chooseFile.disabled = true;
    try {
      const embedded = get("streamlit-baseline");
      const csv = JSON.parse(embedded.textContent);
      const audit = applyEvidence(readValidationCsv(csv), baselineFile, "Built-in baseline");
      state(`Built-in baseline loaded · ${audit.eligible.toLocaleString()} eligible public records.`);
    } catch (error) {
      researchInputs.evidenceSource = "Baseline unavailable";
      showResearchSources();
      fileName.textContent = "No CSV loaded";
      state(`${error.message} Upload an Evidence CSV to load the secondary views.`, true);
    } finally {
      chooseFile.disabled = false;
    }
  }

  loadBaseline();
}
