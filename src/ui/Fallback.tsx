import Link from "next/link";

export function Fallback() {
  return (
    <div className="fixed inset-x-0 bottom-[calc(var(--safe-b)+2.5rem)] z-10 flex justify-center px-4">
      <p className="rounded-2xl bg-white/80 px-5 py-4 text-center text-[#0b2a45] backdrop-blur">
        Your browser can&apos;t display the 3D voyage.{" "}
        <Link href="/lite" className="font-semibold underline">
          View the full portfolio
        </Link>
      </p>
    </div>
  );
}
