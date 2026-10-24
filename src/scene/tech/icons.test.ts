import { expect, test } from "vitest";
import { LAYOUTS, coreReveal, iconReveal, linkReveal, pathToCore } from "./icons";

test("every node reaches MY STACK through earlier nodes", () => {
  for (const { nodes } of Object.values(LAYOUTS)) {
    const parents = nodes.map((n) => n[3]);
    parents.forEach((p, i) => {
      expect(p).toBeLessThan(i); // parents draw first, so the network grows outward in content order
      const path = pathToCore(parents, i);
      expect(path[0]).toBe(i);
      expect(parents[path.at(-1)!]).toBe(-1);
    });
  }
  expect(pathToCore([-1, 0, 1], 2)).toEqual([2, 1, 0]);
});

test("the entrance: MY STACK, then each link draws out before its node appears; all settled at the end", () => {
  for (const { nodes } of Object.values(LAYOUTS)) {
    const n = nodes.length;
    const parents = nodes.map((x) => x[3]);
    for (let r = 0; r <= 1; r += 0.01) {
      parents.forEach((p, i) => {
        if (linkReveal(r, i, parents) > 0)
          expect(p < 0 ? coreReveal(r) : iconReveal(r, p, parents)).toBeGreaterThan(0.5);
        if (iconReveal(r, i, parents) > 0) expect(linkReveal(r, i, parents)).toBeGreaterThan(0.5);
      });
    }
    expect([
      coreReveal(0),
      ...parents.map((_, i) => linkReveal(0, i, parents) + iconReveal(0, i, parents)),
    ]).toEqual(Array(n + 1).fill(0));
    expect(parents.every((_, i) => linkReveal(1, i, parents) === 1 && iconReveal(1, i, parents) === 1)).toBe(
      true,
    );
  }
});
