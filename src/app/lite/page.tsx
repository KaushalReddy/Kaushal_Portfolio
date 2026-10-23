import type { Metadata } from "next";
import Link from "next/link";
import { contact } from "@/content/contact";
import { journey } from "@/content/journey";
import { profile } from "@/content/profile";
import { projects } from "@/content/projects";
import { tech } from "@/content/tech";
import type { Project, TechGroup } from "@/content/types";

export const metadata: Metadata = { title: `${profile.name} — Portfolio (text version)` };

const GROUPS: Record<TechGroup, string> = {
  frontend: "Frontend",
  backend: "Backend",
  data: "Data",
  languages: "Languages",
  tools: "Tools",
};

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
                    {t.usage && ` — ${t.usage}`}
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
              {j.date && ` · ${j.date}`}
              {j.location && ` · ${j.location}`}
              {j.role && ` · ${j.role === "team-lead" ? "Team lead" : "Participant"}`}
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
        <p className="mt-2">
          This work is based on{" "}
          <a
            className={link}
            href="https://sketchfab.com/3d-models/ship-steering-wheel-helm-f83afceed8d1483fbe86efcef9265488"
          >
            &ldquo;Ship steering wheel. Helm&rdquo;
          </a>{" "}
          by{" "}
          <a className={link} href="https://sketchfab.com/aryan_yadav">
            aryan_yadav
          </a>
          , licensed under{" "}
          <a className={link} href="http://creativecommons.org/licenses/by/4.0/">
            CC BY 4.0
          </a>{" "}
          (modified: materials consolidated, rescaled, re-encoded).
        </p>
        <p className="mt-2">
          Ship, sky, compass and deck textures from{" "}
          <a className={link} href="https://polyhaven.com">
            Poly Haven
          </a>{" "}
          (CC0).
        </p>
      </footer>
    </main>
  );
}
