"use client";

import { useRouter } from "next/navigation";
import { Icon } from "./icons";

export function BackButton() {
  const router = useRouter();
  return (
    <button
      type="button"
      onClick={() => router.back()}
      className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-soft transition-colors hover:text-ink"
    >
      <Icon name="arrowRight" className="h-4 w-4 rotate-180" />
      Back
    </button>
  );
}
