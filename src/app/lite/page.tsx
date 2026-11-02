import type { Metadata } from "next";
import Link from "next/link";
import { contact } from "@/content/contact";
import { journey } from "@/content/journey";
import { profile } from "@/content/profile";
import { projects } from "@/content/projects";
import { TECH_GROUPS as GROUPS, tech } from "@/content/tech";
import type { Project, TechGroup } from "@/content/types";

export const metadata: Metadata = { title: `${profile.name} — Portfolio (text version)` };

const techName = (id: string) => tech.find((t) => t.id === id)?.name ?? id;
const h2 = "mt-14 text-2xl font-semibold";
const link = "underline underline-offset-2";

function List({ title, items }: { title: string; items: readonly string[] }) {
  if (!items.length) return null;
  return (
    <>
      <h4 className="mt-3 font-medium">{title}</h4>
      <ul className="list-disc pl-5">
        {items.map((i) => (
          <li key={i}>{i}</li>
        ))}
      </ul>
    </>
  );
}

function ProjectEntry({ p }: { p: Project }) {
  return (
    <article className="mt-6">
      <h3 className="text-xl font-semibold">{p.name}</h3>
      {p.summary && <p className="mt-1">{p.summary}</p>}
      {p.problem && (
        <p className="mt-2">
          <strong>Problem:</strong> {p.problem}
        </p>
      )}
      {p.solution && (
        <p className="mt-2">
          <strong>Solution:</strong> {p.solution}
        </p>
      )}
      <List title="Implemented" items={p.implemented} />
      <List title="Planned" items={p.planned} />
      {p.stack.length > 0 && <p className="mt-2">Stack: {p.stack.map(techName).join(", ")}</p>}
      <p className="mt-2 flex gap-4">
        <a className={link} href={p.repo}>
          Source code
        </a>
        {p.live && (
          <a className={link} href={p.live}>
            Live site
          </a>
        )}
      </p>
    </article>
  );
}

// Accessible, no-3D portfolio built from the same content files. Null (unconfirmed) fields are never rendered.
/** CC-BY 4.0 models (ASSETS.md): each credited with its source, author and our changes. */
const CREDITS = [
  {
    title: "Ship steering wheel. Helm",
    url: "https://sketchfab.com/3d-models/ship-steering-wheel-helm-f83afceed8d1483fbe86efcef9265488",
    author: "aryan_yadav",
    authorUrl: "https://sketchfab.com/aryan_yadav",
    changes: "materials consolidated, rescaled, re-encoded",
  },
  {
    title: "Japanese Temple",
    url: "https://sketchfab.com/3d-models/japanese-temple-a210febbec4f454dbd0df1d142be06bc",
    author: "Jainesh Pathak",
    authorUrl: "https://sketchfab.com/spectraut2",
    changes: "recentred, textures reduced to 2048 and re-encoded, rescaled; ReConnect's pagoda",
  },
  {
    title: "Japanese Torii Gate",
    url: "https://sketchfab.com/3d-models/japanese-torii-gate-2027a248de1b4b70985ff97e708fb50d",
    author: "Sahir Virmani",
    authorUrl: "https://sketchfab.com/sahirvirmani",
    changes: "recentred, textures reduced to 1024 and re-encoded, rescaled",
  },
  {
    title: "Sakura Tree 01 - Low Poly Model",
    url: "https://sketchfab.com/3d-models/sakura-tree-01-low-poly-model-147ae7d0d332456a99ec6195e9b0cd4f",
    author: "Jogoss",
    authorUrl: "https://sketchfab.com/thejogoss9",
    changes: "blossom texture edges filled, recentred, textures reduced to 1024 and re-encoded, rescaled",
  },
  {
    title: "Realistic Tree 2 Free",
    url: "https://sketchfab.com/3d-models/realistic-tree-2-free-2cd58e603ae542c78dd9cada46496921",
    author: "Next Spring",
    authorUrl: "https://sketchfab.com/NextSpring",
    changes:
      "leaf texture edges filled, recentred, textures reduced to 1024 and re-encoded, rescaled; impostor views baked",
  },
  {
    title: "Pine Tree",
    url: "https://sketchfab.com/3d-models/pine-tree-d45218a3fab349e5b1de040f29e7b6f9",
    author: "evolveduk",
    authorUrl: "https://sketchfab.com/evolveduk",
    changes:
      "needle texture edges filled, recentred, textures reduced to 1024 and re-encoded, rescaled; impostor views baked",
  },
  {
    title: "Coconut Palm",
    url: "https://sketchfab.com/3d-models/coconut-palm-26e787f2ff2e4c0fb004c3b0210805a3",
    author: "evolveduk",
    authorUrl: "https://sketchfab.com/evolveduk",
    changes: "frond texture edges filled, recentred, textures reduced to 512 and re-encoded, rescaled",
  },
  {
    title: "BOLLARD MOORING",
    url: "https://sketchfab.com/3d-models/bollard-mooring-dd4a62e0ddb74a48abbd4e982541a671",
    author: "Lin14",
    authorUrl: "https://sketchfab.com/healin324",
    changes: "recentred, material converted and recoloured, re-encoded",
  },
  {
    title: "Coiled Rope 2",
    url: "https://sketchfab.com/3d-models/coiled-rope-2-e6fe8fedd3d04b1dac3e32e0dd515cbb",
    author: "TepidGames",
    authorUrl: "https://sketchfab.com/TepidGames",
    changes: "recentred, simplified, re-encoded",
  },
  {
    title: "simple Industry Crane 1",
    url: "https://sketchfab.com/3d-models/simple-industry-crane-1-5d20917b925d4d0dae63e56058af1d11",
    author: "ribot02",
    authorUrl: "https://sketchfab.com/ribot02",
    changes: "recentred, textures reduced to 1024 and re-encoded, rescaled",
  },
  {
    title: "Fisher boat",
    url: "https://sketchfab.com/3d-models/fisher-boat-385b039e95754dca8d8c045ed0c515cf",
    author: "Batuhan13",
    authorUrl: "https://sketchfab.com/Batuhan13",
    changes: "recentred, meshes joined, textures reduced to 512 and re-encoded, rescaled",
  },
  {
    title: "Yatch I (second edition)",
    url: "https://sketchfab.com/3d-models/yatch-i-second-edition-b826e1c52d604c599b893967bed8a254",
    author: "dannzjs",
    authorUrl: "https://sketchfab.com/dannzjs",
    changes: "recentred, simplified, textures reduced to 512 and re-encoded, rescaled",
  },
  {
    title: "Dinghy",
    url: "https://sketchfab.com/3d-models/dinghy-92b24c2f8b874360ab84bf0e881883fe",
    author: "Vlad model’s",
    authorUrl: "https://sketchfab.com/a3flife",
    changes: "recentred, textures reduced to 512 and re-encoded, rescaled",
  },
];

export default function Lite() {
  const ports = projects.filter((p) => p.port !== "log-only");
  const log = projects.filter((p) => p.port === "log-only");

  return (
    <main className="mx-auto max-w-2xl px-4 py-16 text-[#0b2a45]">
      <h1 className="text-4xl font-semibold">{profile.name}</h1>
      <p className="mt-2 text-lg">{profile.identity}</p>
      {profile.tagline && <p className="mt-2">{profile.tagline}</p>}
      {profile.introduction && <p className="mt-4">{profile.introduction}</p>}
      <p className="mt-6">
        <Link href="/" className={link}>
          Open the 3D voyage
        </Link>
      </p>

      <section aria-labelledby="skills">
        <h2 id="skills" className={h2}>
          Skills
        </h2>
        {(Object.keys(GROUPS) as TechGroup[]).map((g) => (
          <div key={g} className="mt-4">
            <h3 className="font-semibold">{GROUPS[g]}</h3>
            <ul className="mt-1">
              {tech
                .filter((t) => t.group === g)
                .map((t) => (
                  <li key={t.id}>
                    {t.name}
                    {t.description && ` — ${t.description}`}
                  </li>
                ))}
            </ul>
          </div>
        ))}
      </section>

      <section aria-labelledby="journey">
        <h2 id="journey" className={h2}>
          Journey
        </h2>
        <ol className="mt-3 space-y-3">
          {journey.map((j) => (
            <li key={j.id}>
              <span className="font-medium">{j.name}</span>
              {j.subtitle && ` · ${j.subtitle}`}
              {j.date && ` · ${j.date}`}
              {j.role && ` · ${j.role === "team-lead" ? "Team lead" : "Participant"}`}
              {j.facts.map((f) => ` · ${f}`)}
              {j.summary && <p>{j.summary}</p>}
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="projects">
        <h2 id="projects" className={h2}>
          Projects
        </h2>
        {ports.map((p) => (
          <ProjectEntry key={p.id} p={p} />
        ))}
        <h3 className="mt-10 text-lg font-semibold">More projects</h3>
        <ul className="mt-2 space-y-1">
          {log.map((p) => (
            <li key={p.id}>
              <a className={link} href={p.repo}>
                {p.name}
              </a>
              {p.summary && ` — ${p.summary}`}
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="contact">
        <h2 id="contact" className={h2}>
          Contact
        </h2>
        <ul className="mt-3 space-y-1">
          {contact.email && (
            <li>
              <a className={link} href={`mailto:${contact.email}`}>
                {contact.email}
              </a>
            </li>
          )}
          <li>
            <a className={link} href={contact.github}>
              GitHub
            </a>
          </li>
          {contact.linkedin && (
            <li>
              <a className={link} href={contact.linkedin}>
                LinkedIn
              </a>
            </li>
          )}
          {contact.resume && (
            <li>
              <a className={link} href={contact.resume}>
                Résumé
              </a>
            </li>
          )}
        </ul>
      </section>

      <footer className="mt-16 border-t border-[#0b2a45]/15 pt-6 text-sm">
        <h2 className="font-semibold">Credits</h2>
        <p className="mt-2">This work uses these models, each licensed under CC BY 4.0:</p>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          {CREDITS.map((c) => (
            <li key={c.url}>
              <a className={link} href={c.url}>
                &ldquo;{c.title}&rdquo;
              </a>{" "}
              by{" "}
              <a className={link} href={c.authorUrl}>
                {c.author}
              </a>
              ,{" "}
              <a className={link} href="http://creativecommons.org/licenses/by/4.0/">
                CC BY 4.0
              </a>{" "}
              (modified: {c.changes}).
            </li>
          ))}
        </ul>
        <p className="mt-2">
          Ship, sky, compass, deck textures, island ground textures, rocks, cliffs and moored ships from{" "}
          <a className={link} href="https://polyhaven.com">
            Poly Haven
          </a>{" "}
          (CC0).
        </p>
      </footer>
    </main>
  );
}
