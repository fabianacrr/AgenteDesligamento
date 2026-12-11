import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import dotenv from "dotenv";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const env = dotenv.parse(await fs.readFile(path.join(root, ".env")));
const origin = new URL(env.APP_ORIGIN || "http://localhost:5173");
if (
  !["localhost", "127.0.0.1"].includes(origin.hostname) ||
  origin.protocol !== "http:"
)
  throw Error(
    "Este instalador é para uso local com APP_ORIGIN=http://localhost:porta.",
  );
const port = Number(origin.port || 80);
if (port === Number(env.PORT || 3001))
  throw Error(
    "Frontend e backend devem usar portas diferentes neste instalador.",
  );
await fs.access(path.join(root, "dist/server/index.js"));
const quote = (value) =>
  '"' +
  value.replaceAll("%", "%%").replaceAll("\\", "\\\\").replaceAll('"', '\\"') +
  '"';
const generated = path.join(root, ".data", "services");
await fs.mkdir(generated, { recursive: true, mode: 0o700 });
const unit = (description, command) => `[Unit]
Description=${description}
After=network-online.target
Wants=network-online.target
StartLimitIntervalSec=60
StartLimitBurst=5

[Service]
Type=simple
WorkingDirectory=${root.replaceAll("%", "%%")}
ExecStart=${command}
Restart=on-failure
RestartSec=5
TimeoutStopSec=35
KillMode=control-group
UMask=0077

[Install]
WantedBy=default.target
`;
const definitions = {
  "escuta-backend.service": unit(
    "Escuta de Saida - backend local",
    `${quote(process.execPath)} ${quote(path.join(root, "dist/server/index.js"))}`,
  ),
  "escuta-frontend.service": unit(
    "Escuta de Saida - frontend local",
    `${quote(process.execPath)} ${quote(path.join(root, "node_modules/vite/bin/vite.js"))} --host 0.0.0.0 --port ${port} --strictPort`,
  ),
};
for (const [name, contents] of Object.entries(definitions))
  await fs.writeFile(path.join(generated, name), contents, { mode: 0o600 });
console.log(
  "Unidades locais preparadas em .data/services. Não incluem senhas nem tokens.",
);
if (process.argv.includes("--install")) {
  const destination = path.join(os.homedir(), ".config/systemd/user");
  await fs.mkdir(destination, { recursive: true });
  for (const name of Object.keys(definitions))
    await fs.copyFile(path.join(generated, name), path.join(destination, name));
  execFileSync("systemctl", ["--user", "daemon-reload"], { stdio: "inherit" });
  execFileSync("systemctl", ["--user", "enable", ...Object.keys(definitions)], {
    stdio: "inherit",
  });
  console.log(
    "Serviços instalados e habilitados para iniciar na sessão do usuário.",
  );
  console.log(
    "Inicie com npm run services:start após encerrar os servidores antigos.",
  );
}
