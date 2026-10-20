import { ExperienceLoader } from "@/scene/ExperienceLoader";
import { Hero } from "@/ui/Hero";

export default function Home() {
  return (
    <main>
      <Hero />
      <ExperienceLoader />
      <noscript>
        <p className="fixed inset-x-0 bottom-10 text-center">
          <a href="/lite">View the portfolio without JavaScript</a>
        </p>
      </noscript>
    </main>
  );
}
