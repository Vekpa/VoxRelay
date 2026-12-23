const fs = require("node:fs");
const path = require("node:path");

const dashboard = process.argv[2] || path.resolve(__dirname, "../dashboard");
const directory = path.join(dashboard, ".next/static/css");
const css = fs.readdirSync(directory)
  .filter((file) => file.endsWith(".css"))
  .map((file) => fs.readFileSync(path.join(directory, file), "utf8"))
  .join("\n");
const required = [".flex{", ".grid{", ".items-center{", ".min-h-screen{", ".rounded-2xl{"];
const missing = required.filter((selector) => !css.includes(selector));
if (missing.length) {
  console.error(`Dashboard CSS is incomplete. Missing: ${missing.join(", ")}`);
  process.exit(1);
}
console.log(`Dashboard CSS verified: ${Buffer.byteLength(css)} bytes, all required layout utilities present.`);
