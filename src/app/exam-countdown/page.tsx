import type { Metadata } from "next";
import { ExamCountdownTool } from "@/components/tool/exam-countdown-tool";
import { ToolPage } from "@/components/tool-page";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
  title: "Exam Countdown — Live Countdown to Your Exams",
  description:
    "Add your exam dates and see a live countdown to each one. Saved in your browser, no account, no notifications permission needed, free.",
  path: "/exam-countdown/",
  keywords: ["exam countdown", "exam timer", "days until exam", "exam date tracker"],
});

const steps = [
  {
    title: "Add an exam",
    body: "Type the exam name, pick the date and start time, and optionally the room. Press Add exam.",
  },
  {
    title: "Watch the countdown",
    body: "Each exam shows a live countdown in days, hours, minutes and seconds while this page is open, plus a badge like “Due today” or “3 days left”.",
  },
  {
    title: "Come back any time",
    body: "Exams are stored in this browser's local storage, so the list is still there the next time you open this page on the same device.",
  },
];

const faqs = [
  {
    question: "Will I get a notification?",
    answer:
      "No. This tool does not ask for notification permission — the countdown only runs while the page is open. That keeps things simple and avoids asking for permissions you may not want to grant.",
  },
  {
    question: "How is the countdown calculated?",
    answer:
      "From your device's clock to the exam date and start time you entered (local time). If your device clock is wrong, the countdown will be off by the same amount.",
  },
  {
    question: "Is my exam list uploaded?",
    answer: "No. The list is stored only in your browser and is never sent to a server.",
  },
];

export default function ExamCountdownPage() {
  return (
    <ToolPage slug="exam-countdown" steps={steps} faqs={faqs} wide>
      <ExamCountdownTool />
    </ToolPage>
  );
}
