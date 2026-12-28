import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { text } from "node:stream/consumers";
import test from "node:test";

function browserPath() {
  const env = process.env;
  if (env.CHROME_BIN) return env.CHROME_BIN;
  const candidates = [
    ...["Google Chrome", "Brave Browser", "Microsoft Edge", "Chromium"]
      .map(name => `/Applications/${name}.app/Contents/MacOS/${name}`),
    ...[env.PROGRAMFILES, env["PROGRAMFILES(X86)"], env.LOCALAPPDATA].filter(Boolean)
      .flatMap(dir => ["Google/Chrome/Application/chrome.exe", "Microsoft/Edge/Application/msedge.exe"]
        .map(path => join(dir, path))),
    ...env.PATH.split(delimiter).flatMap(dir =>
      ["chromium", "chromium-browser", "google-chrome", "brave-browser"].map(name => join(dir, name))),
  ];
  const browser = candidates.find(existsSync);
  assert.ok(browser, "Set CHROME_BIN to a Chromium browser executable.");
  return browser;
}

test("rename machines inline and switch to the selected computer", async t => {
  const browser = browserPath();
  const html = readFileSync(new URL("./rename.html", import.meta.url));
  const app = readFileSync(new URL("../dist/app.js", import.meta.url));
  const server = createServer((req, res) => {
    if (req.url === "/tests/rename.html?report") {
      res.writeHead(200, { "Content-Type": "text/html" }).end(html);
    } else if (req.url === "/dist/app.js") {
      res.writeHead(200, { "Content-Type": "text/javascript" }).end(app);
    } else if (req.url === "/result" && req.method === "POST") {
      server.emit("result", text(req));
      res.writeHead(204).end();
    } else {
      res.writeHead(404).end();
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const profile = mkdtempSync(join(tmpdir(), "switch-machines-test-"));
  const url = `http://127.0.0.1:${server.address().port}/tests/rename.html?report`;
  const child = spawn(browser, [
    "--headless", "--no-first-run", "--no-default-browser-check", "--mute-audio",
    `--user-data-dir=${profile}`, url,
  ], { stdio: "ignore" });
  const closed = new Promise(resolve => child.once("close", resolve));
  try {
    const report = once(server, "result", { signal: AbortSignal.timeout(15000) });
    const [body] = await Promise.race([
      report,
      once(child, "exit").then(([code, signal]) => {
        throw Error(`Browser exited before reporting a result (${signal ?? code}).`);
      }),
    ]);
    const result = await body;
    assert.equal(result, "PASS", result);
  } finally {
    child.kill();
    await closed;
    rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
  }
});
