/** Server with reload on 3001 and Vite on 5173; phones use the Vite port. */
import { spawn } from "node:child_process";

const run = (command, args, env) =>
  spawn(command, args, { stdio: "inherit", shell: process.platform === "win32", env: { ...process.env, ...env } });

const children = [
  run("npx", ["tsx", "watch", "server/src/index.ts"], { PORT: "3001", JOIN_PORT: "5173" }),
  run("npx", ["vite"], { SERVER_PORT: "3001" }),
];
for (const child of children) child.on("exit", (code) => process.exit(code ?? 0));
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => children.forEach((c) => c.kill()));
