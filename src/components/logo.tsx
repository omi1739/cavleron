import Link from "next/link";
import { cx } from "@/lib/cx";

export function LogoMark({ className }: { className?: string }) {
  return (
    <span
      className={cx(
        "relative grid h-9 w-9 shrink-0 place-items-center rounded-[10px] bg-brand text-paper shadow-[inset_0_0_0_1px_rgba(255,255,255,0.14),0_1px_0_rgba(0,0,0,0.15)]",
        className,
      )}
      aria-hidden="true"
    >
      <svg viewBox="0 0 24 24" className="h-[22px] w-[22px]" fill="none">
        <path
          d="M7.2 3.6h6.9L18 7.5V19a1.4 1.4 0 0 1-1.4 1.4H7.2A1.4 1.4 0 0 1 5.8 19V5a1.4 1.4 0 0 1 1.4-1.4Z"
          fill="#fffdf9"
        />
        <path d="M14.1 3.6v3.9H18" stroke="#0c6b52" strokeWidth="1.3" strokeLinejoin="round" />
        <path d="m9.1 13 2.1 2.1 3.9-4.4" stroke="#0c6b52" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="18.8" cy="5.2" r="2.4" fill="#e09a2f" stroke="#0c6b52" strokeWidth="1" />
      </svg>
    </span>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <Link
      href="/"
      className={cx("group inline-flex items-center gap-2.5 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand", className)}
      aria-label="Student Toolkit — home"
    >
      <LogoMark />
      <span className="flex flex-col leading-none">
        <span className="font-display text-[20px] font-semibold tracking-[-0.01em] text-ink">Student Toolkit</span>
        <span className="mt-1 hidden text-[10px] font-semibold uppercase tracking-[0.17em] text-ink-faint sm:block">
          Free tools for students
        </span>
      </span>
    </Link>
  );
}
