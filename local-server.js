const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");

const ROOT = __dirname;
const PORT = Number(process.env.PORT || 4173);
const CMS_API_BASE = "https://data.cms.gov/provider-data/api/1/datastore/query";
const ALLOWED_DATASETS = new Set(["4pq5-n9py", "ijh5-nb2v", "xcdc-v8bm"]);

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};

http
  .createServer(async (req, res) => {
    try {
      const url = new URL(req.url, `http://${req.headers.host}`);

      if (url.pathname === "/.netlify/functions/cms-proxy") {
        await handleCmsProxy(req, res);
        return;
      }

      await serveStatic(url.pathname, res);
    } catch (error) {
      sendJson(res, 500, { error: error.message || "Server error" });
    }
  })
  .listen(PORT, "127.0.0.1", () => {
    console.log(`Medelite app running at http://127.0.0.1:${PORT}`);
  });

async function handleCmsProxy(req, res) {
  if (req.method !== "POST") {
    sendJson(res, 405, { error: "Method not allowed" });
    return;
  }

  const body = await readBody(req);
  const { datasetId, payload } = JSON.parse(body || "{}");

  if (!ALLOWED_DATASETS.has(datasetId)) {
    sendJson(res, 400, { error: "Dataset is not allowed" });
    return;
  }

  const cmsResponse = await fetch(`${CMS_API_BASE}/${datasetId}/0`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  const cmsBody = await cmsResponse.text();
  res.writeHead(cmsResponse.status, {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
  });
  res.end(cmsBody);
}

async function serveStatic(requestPath, res) {
  const safePath = requestPath === "/" ? "/index.html" : requestPath;
  const filePath = path.normalize(path.join(ROOT, safePath));

  if (!filePath.startsWith(ROOT)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  try {
    const data = await fs.readFile(filePath);
    const extension = path.extname(filePath).toLowerCase();
    res.writeHead(200, { "Content-Type": MIME_TYPES[extension] || "application/octet-stream" });
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end("Not found");
  }
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (chunk) => {
      data += chunk;
    });
    req.on("end", () => resolve(data));
    req.on("error", reject);
  });
}

function sendJson(res, statusCode, body) {
  res.writeHead(statusCode, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}
