// Gera app.generated.json a partir de app.json, trocando a whitelist de rede
// pelo endereço do servidor definido em VITE_SERVER_URL (.env ou ambiente).
import { readFileSync, writeFileSync, existsSync } from "node:fs";

function readEnvFile(path) {
  if (!existsSync(path)) return {};
  const env = {};
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (match) env[match[1]] = match[2].replace(/^["']|["']$/g, "");
  }
  return env;
}

const env = { ...readEnvFile(".env"), ...readEnvFile(".env.production"), ...process.env };
const serverUrl = (env.VITE_SERVER_URL ?? "").replace(/\/+$/, "");
if (!/^https:\/\//.test(serverUrl)) {
  console.error("Defina VITE_SERVER_URL (https://...) no app/.env antes de empacotar.");
  process.exit(1);
}

const manifest = JSON.parse(readFileSync("app.json", "utf8"));
for (const permission of manifest.permissions) {
  if (permission.name === "network") permission.whitelist = [new URL(serverUrl).origin];
}
writeFileSync("app.generated.json", JSON.stringify(manifest, null, 2) + "\n");
console.log(`app.generated.json pronto (rede liberada para ${new URL(serverUrl).origin}).`);
