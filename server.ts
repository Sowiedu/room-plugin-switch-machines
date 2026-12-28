import { defineRpcContract, type RoomPluginApi } from "@cloudroom-dev/plugin-sdk";
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, renameSync, watch, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { setTimeout as delay } from "node:timers/promises";

type Edit = { handle: string; name: string };
type Label = Edit & { time: number };
function isEdit(value: unknown): value is Edit {
  if (!value || typeof value !== "object") return false;
  const { handle, name } = value as Edit;
  return typeof handle === "string" && /^[a-z0-9]{1,63}$/.test(handle)
    && typeof name === "string" && name.length <= 64 && !/[\x00-\x1f\x7f]/.test(name);
}

function isLabels(value: unknown): value is Label[] {
  return Array.isArray(value) && value.every(v => isEdit(v) && "time" in v && Number.isSafeInteger(v.time));
}

function schema<T>(check: (value: unknown) => value is T) {
  return { "~standard": {
    version: 1 as const, vendor: "switch-machines",
    types: undefined as { input: T; output: T } | undefined,
    validate: (value: unknown) => check(value) ? { value } : { issues: [{ message: "Invalid machine name." }] },
  } };
}

const output = schema(isLabels);
export const contract = defineRpcContract({
  labels: { input: schema((value): value is null => value === null), output },
  rename: { input: schema(isEdit), output },
});

// A reset is a dated empty label so an offline peer cannot restore the old name.
export function merge(current: Label[], incoming: Label[]) {
  const result = new Map(current.map(row => [row.handle, row]));
  for (const row of incoming) {
    const old = result.get(row.handle);
    if (!old || row.time > old.time || (row.time === old.time && row.name > old.name)) {
      result.set(row.handle, row);
    }
  }
  return Array.from(result.values());
}

export default function plugin(room: RoomPluginApi) {
  const settings = room.settings.define({
    syncPeer: { type: "string", label: "SSH host for name sync (set on one computer)", default: "" },
  });
  const dir = join(homedir(), ".local", "share", "cloudroom-plugins", "switch-machines-data");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = join(dir, "labels.json");
  let labels: Label[] = [];
  try {
    const saved: unknown = JSON.parse(readFileSync(file, "utf8"));
    if (!isLabels(saved)) throw Error("Invalid saved machine names");
    labels = saved;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
  }
  let send: (() => void) | undefined;
  function save(rows: Label[]) {
    const next = merge(labels, rows);
    if (next.every((row, index) => row === labels[index])) return labels;
    writeFileSync(file + ".tmp", JSON.stringify(next), { mode: 0o600 });
    renameSync(file + ".tmp", file);
    labels = next;
    room.realtime.publish("names", null);
    send?.();
    return labels;
  }
  room.rpc.register(contract, {
    labels: () => labels,
    rename({ handle, name }) {
      const previous = labels.find(row => row.handle === handle);
      const time = Math.max(Date.now(), (previous?.time ?? 0) + 1);
      return save([{ handle, name: name.trim(), time }]);
    },
  });

  function receive(line: string) {
    try {
      const rows: unknown = JSON.parse(line);
      if (isLabels(rows)) save(rows);
    } catch {
      room.log.warn("Could not apply synced machine names.");
    }
  }
  // The SSH helper can only deliver snapshots. The plugin owns the local file.
  function inbox() {
    try {
      receive(readFileSync(join(dir, "incoming.json"), "utf8"));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
    }
  }
  const watcher = watch(dir, (_, name) => { if (!name || name === "incoming.json") inbox(); });
  room.onDispose(() => watcher.close());
  inbox();

  let disconnect: (() => void) | undefined;
  settings.onChange(() => disconnect?.());
  room.background.service("sync-names", {
    async start(signal) {
      while (!signal.aborted) {
        const peer = (await settings.get()).syncPeer.trim();
        if (signal.aborted) return;
        await new Promise<void>(resolve => {
          if (!peer) {
            const finish = () => {
              signal.removeEventListener("abort", finish);
              resolve();
            };
            signal.addEventListener("abort", finish, { once: true });
            disconnect = finish;
            return;
          }
          const child = spawn("ssh", ["-oBatchMode=yes", "-oConnectTimeout=30", "-oServerAliveInterval=15",
            "-oServerAliveCountMax=2", "--", peer, "node .local/share/cloudroom-plugins/room-plugin-switch-machines/scripts/peer.mjs"],
            { windowsHide: true, stdio: ["pipe", "pipe", "ignore"] });
          const close = () => { child.kill(); };
          disconnect = close;
          signal.addEventListener("abort", close, { once: true });
          child.on("error", () => room.log.warn("Could not start SSH for machine names."));
          child.stdin.on("error", close);
          createInterface({ input: child.stdout }).on("line", receive);
          send = () => child.stdin.write(JSON.stringify(labels) + "\n");
          send();
          child.on("close", () => {
            signal.removeEventListener("abort", close);
            send = undefined;
            resolve();
          });
        });
        disconnect = undefined;
        if (peer && !signal.aborted) await delay(15000, undefined, { signal }).catch(() => {});
      }
    },
  });
}
