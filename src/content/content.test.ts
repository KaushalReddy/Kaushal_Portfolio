import { expect, test } from "vitest";
import { contact } from "./contact";
import { journey } from "./journey";
import { profile } from "./profile";
import { projects, type ProjectId } from "./projects";
import { tech, type TechId } from "./tech";

function pending(value: unknown, path: string): string[] {
  if (value === null) return [path];
  if (typeof value !== "object") return [];
  return Object.entries(value).flatMap(([k, v]) =>
    pending(v, Array.isArray(value) ? `${path}[${(v as { id?: string })?.id ?? k}]` : `${path}.${k}`),
  );
}

// Update this list deliberately as facts are confirmed; every entry must stay hidden in production UI.
test("pending (null) content fields", () => {
  const all = [
    ...pending(profile, "profile"),
    ...pending(tech, "tech"),
    ...pending(journey, "journey"),
    ...pending(projects, "projects"),
    ...pending(contact, "contact"),
  ];
  console.log(`${all.length} pending fields:\n${all.join("\n")}`);
  expect(all).toMatchSnapshot();
});

test("ids are unique and references are type-checked", () => {
  for (const list of [tech, journey, projects]) expect(new Set(list.map((x) => x.id)).size).toBe(list.length);
  // @ts-expect-error unknown tech id
  const badTech: TechId = "jquery";
  // @ts-expect-error unknown project id
  const badProject: ProjectId = "apex";
  expect([badTech, badProject]).toHaveLength(2);
});
