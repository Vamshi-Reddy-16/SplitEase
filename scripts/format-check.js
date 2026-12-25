const fs = require("node:fs");
const path = require("node:path");

const files = ["server.js", "app.js", "config.js", "routes", "models", "lib", "tests", "scripts", "docs"];
const violations = [];
function inspect(entry) {
  const absolute = path.resolve(entry);
  if (!fs.existsSync(absolute)) return;
  const stat = fs.statSync(absolute);
  if (stat.isDirectory()) fs.readdirSync(absolute).forEach((file) => inspect(path.join(entry, file)));
  else if (/\.(js|json|md)$/.test(absolute)) {
    const content = fs.readFileSync(absolute, "utf8");
    if (/[ \t]+\n/.test(content) || !content.endsWith("\n")) violations.push(entry);
  }
}
files.forEach(inspect);
if (violations.length) {
  console.error(`Formatting check failed for: ${violations.join(", ")}`);
  process.exit(1);
}
console.log("Formatting baseline check passed.");
