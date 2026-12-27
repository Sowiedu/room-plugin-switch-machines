// Local Cloudroom script loop for a dedicated path install of Switch machines.
const fs = require("node:fs");
const path = require("node:path");
const { homedir } = require("node:os");
const { execFileSync } = require("node:child_process");

const repo = "https://github.com/Sowiedu/room-plugin-switch-machines";
const id = "switch-machines";
const root = path.join(homedir(), ".local", "share", "cloudroom-plugins", "room-plugin-switch-machines");
const windows = process.platform === "win32";
const env = { ...process.env, GIT_TERMINAL_PROMPT: "0" };
if (!windows) env.PATH += ":/opt/homebrew/bin:/usr/local/bin";

function run(command, args, cwd, extraEnv = env) {
  return execFileSync(command, args, {
    cwd, env: extraEnv, encoding: "utf8", timeout: 90000, windowsHide: true, windowsVerbatimArguments: command === env.ComSpec,
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function room(args, cwd) {
  if (!windows) return run(env.ROOM_CLI || "room-cli", args, cwd);
  const cli = env.ROOM_CLI_CMD || path.join(homedir(), ".local", "bin", "room-cli.cmd");
  return run(env.ComSpec, ["/d", "/s", "/c", "call", '"%UPDATE_CLI%"'], cwd,
    { ...env, UPDATE_CLI: cli, ROOM_CLI_ARGV: JSON.stringify(args) });
}

function manifest(dir) {
  return JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));
}

function reload(version) {
  const result = JSON.parse(room(["plugin", "reload", id, "--json"]));
  const plugin = result.plugins.find(p => p.id === id);
  if (!result.ok || plugin?.status !== "running" || plugin.version !== version) {
    throw Error("Cloudroom did not load Switch machines " + version);
  }
}

async function update() {
  const response = await fetch(repo + "/releases/latest", {
    method: "HEAD", redirect: "manual", signal: AbortSignal.timeout(15000),
  });
  const target = response.headers.get("location") || "";
  const prefix = repo + "/releases/tag/v";
  const version = target.slice(prefix.length);
  if (!target.startsWith(prefix) || !/^\d+\.\d+\.\d+$/.test(version)) {
    throw Error("Cannot identify the latest stable release (HTTP " + response.status + ")");
  }
  const current = manifest(root);
  if (current.name !== "room-plugin-switch-machines") throw Error("Unexpected local plugin");
  if (version.localeCompare(current.version, "en", { numeric: true }) <= 0) return;

  const installed = JSON.parse(room(["plugin", "list", "--json"])).plugins.find(p => p.id === id);
  if (!installed?.enabled || installed.rootDir !== root) return;
  if (fs.existsSync(path.join(root, ".git")) && run("git", ["status", "--porcelain"], root)) {
    throw Error("Local edits in the installed copy. Update paused.");
  }

  const stage = fs.mkdtempSync(root + ".build-");
  const previous = root + ".previous-" + current.version;
  try {
    run("git", ["clone", "--quiet", "--depth", "1", "--branch", "v" + version, repo + ".git", "."], stage);
    const next = manifest(stage);
    if (next.name !== current.name || next.version !== version) throw Error("Release metadata mismatch");
    const install = ["ci", "--ignore-scripts", "--no-audit", "--no-fund", "--include=dev"];
    if (windows) run(env.ComSpec, ["/d", "/c", "npm.cmd", ...install], stage);
    else run("npm", install, stage);
    room(["plugin", "build"], stage);
    // Keep only production dependencies with each built release.
    if (!next.dependencies && !next.optionalDependencies) {
      fs.rmSync(path.join(stage, "node_modules"), { recursive: true, force: true });
    }
    if (process.argv.includes("--dry-run")) return console.log("Built " + version + " without activating it");

    fs.renameSync(root, previous);
    try {
      fs.renameSync(stage, root);
      reload(version);
    } catch (error) {
      if (fs.existsSync(root)) fs.renameSync(root, stage);
      fs.renameSync(previous, root);
      reload(current.version);
      throw error;
    }
    console.log("Switch machines updated from " + current.version + " to " + version);
  } finally {
    fs.rmSync(stage, { recursive: true, force: true });
  }
}

update().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
