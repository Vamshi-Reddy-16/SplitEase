const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const files = ["server.js", "app.js", "config.js", "routes", "models", "lib", "tests", "scripts"];
const jsFiles = [];
function collect(entry) {
  const absolute = path.resolve(entry);
  if (!fs.existsSync(absolute)) return;
  const stat = fs.statSync(absolute);
  if (stat.isDirectory()) fs.readdirSync(absolute).forEach((file) => collect(path.join(entry, file)));
  else if (absolute.endsWith(".js")) jsFiles.push(absolute);
}
files.forEach(collect);
let failed = false;
for (const file of jsFiles) {
  const result = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
  if (result.status !== 0) {
    failed = true;
    process.stderr.write(result.stderr);
  }
}
if (failed) process.exit(1);
console.log(`Syntax lint passed for ${jsFiles.length} JavaScript files.`);
