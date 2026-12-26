const http = require("node:http");

const extraction = {
  merchant: "Synthetic Cafe",
  receipt_date: "2026-01-01",
  currency: "INR",
  line_items: [{ description: "Lunch", amount_minor: 10000 }],
  subtotal_minor: 10000,
  discount_minor: 0,
  tax_minor: 1800,
  tip_minor: 0,
  total_minor: 11800,
  provenance: "fixture-playwright",
};
const server = http.createServer((req, res) => {
  if (req.url === "/health") return res.end(JSON.stringify({ status: "ok" }));
  if (req.method === "POST" && req.url === "/v1/receipts/extract") {
    res.setHeader("content-type", "application/json");
    return res.end(JSON.stringify({ receipt_id: `playwright-${Date.now()}`, duplicate: false, extraction }));
  }
  res.statusCode = 404;
  res.end(JSON.stringify({ detail: "Not found" }));
});
server.listen(8091, "127.0.0.1");
