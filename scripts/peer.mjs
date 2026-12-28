// Bridge the plugin's two snapshot files to the other computer over SSH.
import { mkdirSync, readFileSync, renameSync, watch, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";

const dir = join(homedir(), ".local", "share", "cloudroom-plugins", "switch-machines-data");
mkdirSync(dir, { recursive: true, mode: 0o700 });
function send() {
  try {
    process.stdout.write(readFileSync(join(dir, "labels.json"), "utf8") + "\n");
  } catch (err) {
    if (err.code !== "ENOENT") throw err;
  }
}
const watcher = watch(dir, (_, name) => { if (!name || name === "labels.json") send(); });
send();
const input = createInterface({ input: process.stdin });
input.on("line", line => {
  const target = join(dir, "incoming.json");
  writeFileSync(target + ".tmp", line, { mode: 0o600 });
  renameSync(target + ".tmp", target);
});
input.on("close", () => watcher.close());
