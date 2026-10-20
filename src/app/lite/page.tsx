import type { Metadata } from "next";
import Link from "next/link";
import { profile } from "@/content/profile";

export const metadata: Metadata = { title: `${profile.name} — Portfolio (text version)` };

// Accessible, no-3D portfolio built from the same content files. Sections fill in as content lands (Phases 3–6).
export default function Lite() {
  return (
    <main className="mx-auto max-w-2xl px-4 py-16 text-[#0b2a45]">
      <h1 className="text-4xl font-semibold">{profile.name}</h1>
      <p className="mt-2 text-lg">{profile.identity}</p>
      {profile.tagline && <p className="mt-2">{profile.tagline}</p>}
      <p className="mt-10">
        <Link href="/" className="underline">
          Open the 3D voyage
        </Link>
      </p>
    </main>
  );
}
