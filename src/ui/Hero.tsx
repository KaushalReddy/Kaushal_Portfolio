import { profile } from "@/content/profile";

// Arrival shows only the ship: the name stays for screen readers, search and the tab title (layout metadata), not on screen.
// The visible introduction arrives at the helm in Phase 2.
export function Hero() {
  return (
    <header className="sr-only">
      <h1>{profile.name}</h1>
      <p>{profile.identity}</p>
    </header>
  );
}
