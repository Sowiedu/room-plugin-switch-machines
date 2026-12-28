// Run after room-cli plugin build.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import plugin, { contract, merge } from "../dist/server.js";

test("offline edits survive reload and a reset beats a stale peer", t => {
  const home = mkdtempSync(join(tmpdir(), "switch-machines-"));
  const key = process.platform === "win32" ? "USERPROFILE" : "HOME";
  const original = process.env[key];
  process.env[key] = home;
  t.after(() => {
    if (original === undefined) delete process.env[key];
    else process.env[key] = original;
    rmSync(home, { recursive: true, force: true });
  });
  assert.equal(homedir(), home);
  function mount() {
    let methods, stop;
    plugin({
      rpc: { register(_, handlers) { methods = handlers; } },
      realtime: { publish() {} },
      settings: { define: () => ({ onChange() {} }) },
      background: { service() {} },
      onDispose(fn) { stop = fn; },
    });
    return { ...methods, stop };
  }
  const one = mount();
  const saved = one.rename({ handle: "a", name: "  Office  " });
  one.stop();
  const two = mount();
  t.after(two.stop);
  assert.equal(two.labels()[0].name, "Office");
  const reset = two.rename({ handle: "a", name: "" });
  const remote = [...saved, { handle: "b", name: "Laptop", time: 1 }];
  assert.deepEqual(merge(reset, remote), merge(remote, reset));
  assert.deepEqual(merge(reset, remote).map(row => row.name), ["", "Laptop"]);
});

test("two machines resolve simultaneous edits to the same label the same way", () => {
  const left = [{ handle: "a", name: "Studio", time: 1 }];
  const right = [{ handle: "a", name: "Office", time: 1 }];
  assert.deepEqual(merge(left, right), merge(right, left));
});

test("the RPC rejects invalid labels before writing them", () => {
  const check = contract.rename.input["~standard"].validate;
  for (const name of ["a".repeat(65), "one\ntwo", 5]) {
    assert.ok(check({ handle: "a", name }).issues);
  }
  assert.equal(check({ handle: "a", name: "Studio" }).value.name, "Studio");
});
