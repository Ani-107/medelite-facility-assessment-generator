const CMS_API_BASE = "https://data.cms.gov/provider-data/api/1/datastore/query";

const DATASETS = {
  provider: "4pq5-n9py",
  claims: "ijh5-nb2v",
  averages: "xcdc-v8bm",
};

const SAMPLE_INPUTS = {
  ccn: "686123",
  facilityOverride: "",
  emr: "PCC",
  currentCensus: "112",
  patientType: "Long-term & Short-term",
  previousCoverage: "Yes",
  providerPerformance: "About 30 patients/day",
  medicalCoverage: "Optometry, PCP, Podiatry",
};

const CLAIM_METRICS = {
  521: {
    label: "Short Term Hospitalization",
    key: "strHospitalization",
    format: "percent",
    source: "facility",
  },
  522: {
    label: "STR ED Visit",
    key: "strEd",
    format: "percent",
    source: "facility",
  },
  551: {
    label: "LT Hospitalization",
    key: "ltHospitalization",
    format: "rate",
    source: "facility",
  },
  552: {
    label: "ED Visit",
    key: "ltEd",
    format: "rate",
    source: "facility",
  },
};

const AVERAGE_KEYS = {
  strHospitalization: "percentage_of_short_stay_residents_who_were_rehospitalized",
  strEd: "percentage_of_short_stay_residents_who_had_an_outpatient_em",
  ltHospitalization: "number_of_hospitalizations_per_1000_longstay_resident_days",
  ltEd: "number_of_outpatient_emergency_department_visits_per_1000_l",
};

const state = {
  provider: null,
  claims: [],
  averages: [],
  loadedAt: null,
};

const els = {
  form: document.querySelector("#assessment-form"),
  ccn: document.querySelector("#ccn"),
  lookupButton: document.querySelector("#lookup-button"),
  downloadButton: document.querySelector("#download-button"),
  resetButton: document.querySelector("#reset-button"),
  status: document.querySelector("#status"),
  stateCode: document.querySelector("#state-code"),
  previewName: document.querySelector("#preview-name"),
  medicareLink: document.querySelector("#medicare-link"),
  facilityProfile: document.querySelector("#facility-profile"),
  ratingCards: document.querySelector("#rating-cards"),
  metricsGrid: document.querySelector("#metrics-grid"),
};

function init() {
  if (window.lucide) {
    window.lucide.createIcons();
  }

  els.lookupButton.addEventListener("click", handleLookup);
  els.downloadButton.addEventListener("click", handleDownload);
  els.resetButton.addEventListener("click", resetSample);
  els.form.addEventListener("input", renderPreview);
  els.form.addEventListener("submit", (event) => event.preventDefault());

  renderPreview();
}

function getFormValues() {
  return Object.fromEntries(new FormData(els.form).entries());
}

function resetSample() {
  Object.entries(SAMPLE_INPUTS).forEach(([id, value]) => {
    const input = document.querySelector(`#${id}`);
    if (input) input.value = value;
  });
  state.provider = null;
  state.claims = [];
  state.averages = [];
  state.loadedAt = null;
  els.downloadButton.disabled = true;
  setStatus("Ready to look up CMS data.");
  renderPreview();
}

async function handleLookup() {
  const ccn = normalizeCcn(els.ccn.value);
  if (!/^\d{6}$/.test(ccn)) {
    setStatus("Enter a valid 6-digit CCN.", "error");
    return;
  }

  els.lookupButton.disabled = true;
  els.downloadButton.disabled = true;
  setStatus(`Fetching CMS data for CCN ${ccn}...`);

  try {
    const providerRows = await queryCms(DATASETS.provider, [
      { property: "cms_certification_number_ccn", value: ccn, operator: "=" },
    ]);

    if (!providerRows.length) {
      throw new Error(`No CMS provider found for CCN ${ccn}.`);
    }

    state.provider = providerRows[0];

    const [claimRows, averageRows] = await Promise.all([
      queryCms(DATASETS.claims, [
        { property: "cms_certification_number_ccn", value: ccn, operator: "=" },
      ], 12).catch(() => []),
      queryCms(DATASETS.averages, [
        { property: "state_or_nation", value: [state.provider.state, "NATION"], operator: "in" },
      ], 2).catch(() => []),
    ]);

    state.claims = claimRows;
    state.averages = averageRows;
    state.loadedAt = new Date();

    setStatus(`Loaded ${formatFacilityName(state.provider.provider_name)} from live CMS data.`);
    els.downloadButton.disabled = false;
    renderPreview();
  } catch (error) {
    console.error(error);
    state.provider = null;
    state.claims = [];
    state.averages = [];
    setStatus(error.message || "CMS lookup failed. Please try again.", "error");
    renderPreview();
  } finally {
    els.lookupButton.disabled = false;
  }
}

async function queryCms(datasetId, conditions, limit = 1) {
  const payload = {
    conditions,
    limit,
    schema: false,
    count: true,
    results: true,
    keys: true,
    rowIds: false,
  };

  const proxyRows = await queryNetlifyProxy(datasetId, payload);
  if (proxyRows) return proxyRows;

  try {
    const response = await fetch(`${CMS_API_BASE}/${datasetId}/0`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      throw new Error(`CMS API returned ${response.status}.`);
    }

    const data = await response.json();
    return data.results || [];
  } catch (directError) {
    throw directError;
  }
}

async function queryNetlifyProxy(datasetId, payload) {
  try {
    const response = await fetch("/.netlify/functions/cms-proxy", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ datasetId, payload }),
    });

    if (!response.ok) return null;
    const data = await response.json();
    return data.results || [];
  } catch {
    return null;
  }
}

function setStatus(message, tone = "success") {
  els.status.textContent = message;
  els.status.classList.remove("warning", "error");
  if (tone === "warning" || tone === "error") {
    els.status.classList.add(tone);
  }
}

function renderPreview() {
  const form = getFormValues();
  const provider = state.provider;

  if (!provider) {
    els.stateCode.textContent = "--";
    els.previewName.textContent = "Run lookup to populate facility data";
    els.medicareLink.href = "#";
    els.facilityProfile.innerHTML = placeholderRows([
      "Location",
      "EMR",
      "Census Capacity",
      "Current Census",
      "Type of Patient",
      "Previous Coverage from Medelite",
      "Previous Provider Performance from Medelite",
      "Medical Coverage",
    ]);
    renderRatings({});
    renderMetrics({});
    return;
  }

  const report = buildReportModel(provider, form);
  els.stateCode.textContent = report.state;
  els.previewName.textContent = report.facilityName;
  els.medicareLink.href = report.medicareUrl;
  els.facilityProfile.innerHTML = definitionRows(report.profileRows);
  renderRatings(report.ratings);
  renderMetrics(report.metrics);
}

function buildReportModel(provider, form) {
  const ccn = normalizeCcn(form.ccn || provider.cms_certification_number_ccn);
  const stateCode = provider.state || "--";
  const medicareUrl = `https://www.medicare.gov/care-compare/details/nursing-home/${ccn}`;
  const facilityName = (form.facilityOverride || "").trim() || formatFacilityName(provider.provider_name);
  const metrics = buildMetrics();

  return {
    ccn,
    state: stateCode,
    facilityName,
    medicareUrl,
    profileRows: [
      ["Location", formatAddress(provider)],
      ["EMR", form.emr || "N/A"],
      ["Census Capacity", valueOrNA(provider.number_of_certified_beds)],
      ["Current Census", form.currentCensus || "N/A"],
      ["Type of Patient", form.patientType || "N/A"],
      ["Previous Coverage from Medelite", form.previousCoverage || "N/A"],
      ["Previous Provider Performance from Medelite", form.providerPerformance || "N/A"],
      ["Medical Coverage", form.medicalCoverage || "N/A"],
    ],
    ratings: {
      "Overall Star Rating": provider.overall_rating,
      "Health Inspection": provider.health_inspection_rating,
      Staffing: provider.staffing_rating,
      "Quality of Resident Care": provider.qm_rating,
    },
    metrics,
  };
}

function buildMetrics() {
  const metrics = {};
  const stateAverage = state.averages.find((row) => row.state_or_nation !== "NATION") || {};
  const nationalAverage = state.averages.find((row) => row.state_or_nation === "NATION") || {};

  state.claims.forEach((row) => {
    const config = CLAIM_METRICS[row.measure_code];
    if (!config) return;
    metrics[config.label] = formatMetric(row.adjusted_score, config.format);
  });

  metrics["STR National Avg. for Hospitalization"] = formatMetric(
    getAverage(nationalAverage, AVERAGE_KEYS.strHospitalization),
    "percent",
  );
  metrics["STR State Avg. for Hospitalization"] = formatMetric(
    getAverage(stateAverage, AVERAGE_KEYS.strHospitalization),
    "percent",
  );
  metrics["STR ED Visits National Avg."] = formatMetric(
    getAverage(nationalAverage, AVERAGE_KEYS.strEd),
    "percent",
  );
  metrics["STR ED Visits State Avg."] = formatMetric(
    getAverage(stateAverage, AVERAGE_KEYS.strEd),
    "percent",
  );
  metrics["LT National Avg. for Hospitalization"] = formatMetric(
    getAverage(nationalAverage, AVERAGE_KEYS.ltHospitalization),
    "rate",
  );
  metrics["LT State Avg. for Hospitalization"] = formatMetric(
    getAverage(stateAverage, AVERAGE_KEYS.ltHospitalization),
    "rate",
  );
  metrics["LT ED Visits National Avg."] = formatMetric(getAverage(nationalAverage, AVERAGE_KEYS.ltEd), "rate");
  metrics["LT ED Visits State Avg."] = formatMetric(getAverage(stateAverage, AVERAGE_KEYS.ltEd), "rate");

  const orderedLabels = [
    "Short Term Hospitalization",
    "STR National Avg. for Hospitalization",
    "STR State Avg. for Hospitalization",
    "STR ED Visit",
    "STR ED Visits National Avg.",
    "STR ED Visits State Avg.",
    "LT Hospitalization",
    "LT National Avg. for Hospitalization",
    "LT State Avg. for Hospitalization",
    "ED Visit",
    "LT ED Visits National Avg.",
    "LT ED Visits State Avg.",
  ];

  return Object.fromEntries(orderedLabels.map((label) => [label, metrics[label] || "N/A"]));
}

function getAverage(row, keyPrefix) {
  const key = Object.keys(row).find((item) => item.startsWith(keyPrefix));
  return key ? row[key] : "";
}

function renderRatings(ratings) {
  const entries = Object.entries(ratings);
  const fallback = [
    ["Overall Star Rating", "N/A"],
    ["Health Inspection", "N/A"],
    ["Staffing", "N/A"],
    ["Quality of Resident Care", "N/A"],
  ];

  els.ratingCards.innerHTML = (entries.length ? entries : fallback)
    .map(([label, value]) => {
      const numeric = Number(value);
      const stars = Number.isFinite(numeric) ? "★".repeat(Math.max(0, Math.min(5, numeric))) : "N/A";
      return `
        <article class="rating-card">
          <span>${escapeHtml(label)}</span>
          <strong>${escapeHtml(valueOrNA(value))}</strong>
          <div class="stars" aria-label="${escapeHtml(valueOrNA(value))} out of 5">${stars}</div>
        </article>
      `;
    })
    .join("");
}

function renderMetrics(metrics) {
  const entries = Object.entries(metrics);
  const fallback = [
    "Short Term Hospitalization",
    "STR National Avg. for Hospitalization",
    "STR State Avg. for Hospitalization",
    "STR ED Visit",
    "STR ED Visits National Avg.",
    "STR ED Visits State Avg.",
    "LT Hospitalization",
    "LT National Avg. for Hospitalization",
    "LT State Avg. for Hospitalization",
    "ED Visit",
    "LT ED Visits National Avg.",
    "LT ED Visits State Avg.",
  ].map((label) => [label, "N/A"]);

  els.metricsGrid.innerHTML = (entries.length ? entries : fallback)
    .map(
      ([label, value]) => `
        <div class="metric-item">
          <span>${escapeHtml(label)}</span>
          <strong>${escapeHtml(valueOrNA(value))}</strong>
        </div>
      `,
    )
    .join("");
}

function definitionRows(rows) {
  return rows.map(([label, value]) => `<dt>${escapeHtml(label)}</dt><dd>${escapeHtml(valueOrNA(value))}</dd>`).join("");
}

function placeholderRows(labels) {
  return labels.map((label) => `<dt>${escapeHtml(label)}</dt><dd>N/A</dd>`).join("");
}

function handleDownload() {
  if (!state.provider || !window.jspdf) return;
  const report = buildReportModel(state.provider, getFormValues());
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: "pt", format: "letter" });

  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 48;
  const contentWidth = pageWidth - margin * 2;
  let y = 46;

  doc.setFillColor(11, 59, 74);
  doc.rect(0, 0, pageWidth, 122, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.text("INFINITE", margin, y);
  doc.setFontSize(9);
  doc.text("— Managed by MEDELITE", margin + 102, y);
  y += 45;
  doc.setFontSize(17);
  doc.text("FACILITY ASSESSMENT SNAPSHOT", margin, y);
  doc.setFontSize(14);
  doc.text(report.state, pageWidth - margin - 20, y, { align: "right" });

  y = 152;
  doc.setTextColor(20, 32, 46);
  doc.setDrawColor(184, 58, 75);
  doc.setLineWidth(3);
  doc.line(margin, y - 6, margin, y + 36);
  doc.setFontSize(8);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(102, 112, 133);
  doc.text("NAME OF FACILITY", margin + 14, y);
  doc.setTextColor(20, 32, 46);
  doc.setFontSize(16);
  doc.text(splitText(doc, report.facilityName, contentWidth - 28), margin + 14, y + 22);

  y += 70;
  y = drawKeyValueTable(doc, "Facility Profile", report.profileRows, margin, y, contentWidth);
  y += 18;
  y = drawKeyValueTable(doc, "Star Ratings", Object.entries(report.ratings), margin, y, contentWidth);
  y += 18;
  y = drawKeyValueTable(doc, "Hospitalization & ED Metrics", Object.entries(report.metrics), margin, y, contentWidth);

  const sourceY = Math.min(y + 24, 740);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(20, 108, 114);
  doc.textWithLink("Official Medicare Care Compare Source", margin, sourceY, { url: report.medicareUrl });
  doc.setTextColor(102, 112, 133);
  doc.setFont("helvetica", "normal");
  doc.text(`CCN ${report.ccn} | Generated ${new Date().toLocaleDateString()}`, margin, sourceY + 16);

  doc.save(`${report.ccn}-facility-assessment-snapshot.pdf`);
}

function drawKeyValueTable(doc, title, rows, x, y, width) {
  const labelWidth = 210;
  const valueWidth = width - labelWidth;
  const rowHeight = 26;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(11, 59, 74);
  doc.text(title.toUpperCase(), x, y);
  y += 12;

  rows.forEach(([label, rawValue], index) => {
    if (y > 720) {
      doc.addPage();
      y = 48;
    }

    const value = valueOrNA(rawValue);
    const valueLines = splitText(doc, value, valueWidth - 18);
    const height = Math.max(rowHeight, valueLines.length * 12 + 14);

    doc.setDrawColor(216, 222, 232);
    doc.setLineWidth(0.5);
    doc.setFillColor(index % 2 === 0 ? 246 : 255, index % 2 === 0 ? 248 : 255, index % 2 === 0 ? 251 : 255);
    doc.rect(x, y, labelWidth, height, "FD");
    doc.rect(x + labelWidth, y, valueWidth, height, "D");

    doc.setFontSize(8.5);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(52, 64, 84);
    doc.text(splitText(doc, String(label), labelWidth - 18), x + 9, y + 16);

    doc.setFont("helvetica", "normal");
    doc.setTextColor(20, 32, 46);
    doc.text(valueLines, x + labelWidth + 9, y + 16);

    y += height;
  });

  return y;
}

function splitText(doc, text, width) {
  return doc.splitTextToSize(String(text || "N/A"), width);
}

function formatFacilityName(name) {
  return titleCase(name || "");
}

function formatAddress(provider) {
  if (!provider) return "N/A";
  const street = titleCase(provider.provider_address || "");
  const city = titleCase(provider.citytown || "");
  const parts = [street, city, provider.state, provider.zip_code].filter(Boolean);
  if (!parts.length) return "N/A";
  return `${street}, ${city}, ${provider.state || ""} ${provider.zip_code || ""}`.trim();
}

function titleCase(value) {
  const keepUpper = new Set(["LLC", "PCP", "PCC", "SW", "SE", "NW", "NE", "FL", "ED", "CMS"]);
  return String(value || "")
    .toLowerCase()
    .split(" ")
    .map((word) => {
      const cleaned = word.replace(/[^a-z0-9]/gi, "").toUpperCase();
      if (keepUpper.has(cleaned)) return word.toUpperCase();
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(" ");
}

function formatMetric(value, kind) {
  if (value === undefined || value === null || value === "") return "N/A";
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return String(value);
  if (kind === "percent") return `${numeric.toFixed(1)}%`;
  return numeric.toFixed(2);
}

function valueOrNA(value) {
  if (value === undefined || value === null || value === "") return "N/A";
  return String(value);
}

function normalizeCcn(value) {
  return String(value || "").replace(/\D/g, "").slice(0, 6);
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

init();
