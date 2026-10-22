import { existsSync, readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";

// audio.ts, public/audio and ASSETS.md must agree: every cue's file exists and is credited, every file is used.
test("every audio file is used by a cue, exists, and has an ASSETS.md row", () => {
  const source = readFileSync("src/audio/audio.ts", "utf8");
  const referenced = [...source.matchAll(/"\/audio\/([^"]+)"/g)].map((m) => m[1]);
  const files = readdirSync("public/audio");
  const ledger = readFileSync("ASSETS.md", "utf8");
  expect(referenced.length).toBeGreaterThan(0);
  for (const f of referenced) expect(existsSync(`public/audio/${f}`), f).toBe(true);
  for (const f of files) {
    expect(referenced, `${f} is not used by any cue`).toContain(f);
    expect(ledger, `${f} has no ASSETS.md row`).toContain(`public/audio/${f}`);
  }
  for (const row of ledger.matchAll(/public\/audio\/([^\s|]+)/g))
    expect(files, `ASSETS.md lists ${row[1]}`).toContain(row[1]);
});
