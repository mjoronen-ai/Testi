/** `npm start`: build if the sources are newer than the build, then run and open the browser. */
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const at = (...parts) => path.join(root, ...parts);

function newest(target) {
  if (!existsSync(target)) return 0;
  const info = statSync(target);
  if (!info.isDirectory()) return info.mtimeMs;
  return Math.max(0, ...readdirSync(target).map((name) => newest(path.join(target, name))));
}

function oldest(...files) {
  return Math.min(...files.map((f) => (existsSync(f) ? statSync(f).mtimeMs : 0)));
}

const major = Number(process.versions.node.split(".")[0]);
if (major < 20) {
  console.error(`Hilkulla tarvitsee Node.js 20:n tai uudemman (nyt ${process.versions.node}).`);
  process.exit(1);
}
if (!existsSync(at("node_modules", "fastify"))) {
  console.error("Riippuvuudet puuttuvat. Aja ensin: npm install");
  process.exit(1);
}

const sources = Math.max(...["client", "server", "shared", "package.json", "vite.config.ts"].map((p) => newest(at(p))));
if (sources > oldest(at("dist", "server", "index.js"), at("dist", "client", "index.html"))) {
  console.log("Rakennetaan…");
  const result = spawnSync("npm", ["run", "build"], { cwd: root, stdio: "inherit", shell: process.platform === "win32" });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

process.argv.push("--open");
await import(pathToFileURL(at("dist", "server", "index.js")).href);
