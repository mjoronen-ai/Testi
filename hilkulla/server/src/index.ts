import { spawn } from "node:child_process";
import path from "node:path";
import { createApp } from "./app.ts";
import { dataDir, loadContent } from "./data-loader.ts";
import { lanAddresses } from "./network.ts";
import { rootDir } from "./paths.ts";

/** Opening a browser is a convenience; failing to do so must never matter. */
function openBrowser(url: string) {
  const [command, ...args] =
    process.platform === "darwin" ? ["open", url]
    : process.platform === "win32" ? ["cmd", "/c", "start", "", url]
    : ["xdg-open", url];
  try {
    spawn(command!, args, { stdio: "ignore", detached: true }).on("error", () => {}).unref();
  } catch {
    // no browser here
  }
}

let content;
try {
  content = loadContent();
} catch (error) {
  console.error((error as Error).message);
  process.exit(1);
}

const publicUrl = process.env.PUBLIC_URL?.trim() || null;
const wanted = Number(process.env.PORT) || 3000;
const options = {
  content,
  publicUrl,
  clientDir: path.join(rootDir(), "dist", "client"),
  logFile: path.join(dataDir(), "tunnistamattomat.log"),
  joinPort: Number(process.env.JOIN_PORT) || undefined,
};

async function listen() {
  // A fixed PORT must be honoured; otherwise take the next free one.
  for (let port = wanted; ; port++) {
    try {
      return await createApp({ ...options, port });
    } catch (error) {
      const busy = (error as NodeJS.ErrnoException).code === "EADDRINUSE";
      if (!busy || process.env.PORT || port > wanted + 20) throw error;
    }
  }
}

const app = await listen();
const local = `http://localhost:${app.port}`;
const lan = lanAddresses()[0];
console.log("\n  HILKULLA on käynnissä\n");
console.log(`  Isäntäruutu:  ${publicUrl ?? local}`);
console.log(`  Liittyminen:  ${publicUrl ? `${publicUrl.replace(/\/+$/, "")}/liity` : lan ? `http://${lan.address}:${app.port}/liity` : `${local}/liity`}`);
console.log("\n  Lopeta painamalla Ctrl+C.\n");

if (process.argv.includes("--open") && !process.env.NO_OPEN && !process.env.CI && !publicUrl) openBrowser(local);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    const force = setTimeout(() => process.exit(0), 2000);
    force.unref();
    app.close().finally(() => process.exit(0));
  });
}
