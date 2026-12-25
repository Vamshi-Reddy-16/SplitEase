const http = require("node:http");
const { spawn } = require("node:child_process");

const port = Number(process.env.SMOKE_PORT || 3100);
if (process.env.SMOKE_HTTP !== "1") {
  const html = require("node:fs").readFileSync("public/index.html", "utf8");
  if (!html.includes("SplitEase") || !html.includes("memberForm") || !html.includes("/js/app.js")) {
    console.error("Smoke failed: canonical frontend entry point is incomplete.");
    process.exit(1);
  }
  console.log("Static smoke passed: canonical SplitEase entry point is present.");
  process.exit(0);
}
const child = spawn(process.execPath, ["server.js"], {
  env: { ...process.env, PORT: String(port), SKIP_DATABASE: "1" },
  stdio: ["ignore", "pipe", "pipe"],
});

function get(path) {
  return new Promise((resolve, reject) => {
    const req = http.get(`http://127.0.0.1:${port}${path}`, (res) => {
      let body = "";
      res.on("data", (chunk) => {
        body += chunk;
      });
      res.on("end", () => resolve({ status: res.statusCode, body }));
    });
    req.on("error", reject);
  });
}

(async () => {
  try {
    for (let attempt = 0; attempt < 20; attempt++) {
      try {
        const page = await get("/");
        if (page.status === 200 && page.body.includes("SplitEase") && page.body.includes("memberForm")) {
          const health = await get("/api/health");
          if (health.status !== 200) throw new Error(`Health returned ${health.status}`);
          console.log("Smoke passed: SplitEase HTML and health endpoint are available.");
          process.exitCode = 0;
          return;
        }
      } catch {}
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error("Application did not become ready.");
  } finally {
    child.kill("SIGTERM");
  }
})().catch((error) => {
  console.error(`Smoke failed: ${error.message}`);
  process.exitCode = 1;
});
