const CMS_API_BASE = "https://data.cms.gov/provider-data/api/1/datastore/query";
const ALLOWED_DATASETS = new Set(["4pq5-n9py", "ijh5-nb2v", "xcdc-v8bm"]);

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") {
    return json(405, { error: "Method not allowed" });
  }

  try {
    const body = JSON.parse(event.body || "{}");
    const { datasetId, payload } = body;

    if (!ALLOWED_DATASETS.has(datasetId)) {
      return json(400, { error: "Dataset is not allowed" });
    }

    const response = await fetch(`${CMS_API_BASE}/${datasetId}/0`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      return json(response.status, { error: `CMS API returned ${response.status}` });
    }

    const data = await response.json();
    return json(200, { results: data.results || [], count: data.count || 0 });
  } catch (error) {
    return json(500, { error: error.message || "Unexpected proxy error" });
  }
};

function json(statusCode, body) {
  return {
    statusCode,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
    body: JSON.stringify(body),
  };
}
