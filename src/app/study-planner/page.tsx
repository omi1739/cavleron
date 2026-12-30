import type { Metadata } from "next";
import { StudyPlannerTool } from "@/components/tool/study-planner-tool";
import { ToolPage } from "@/components/tool-page";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
  title: "Study Planner — Weekly Study Timetable and Session Planner",
  description:
    "Plan your week with a simple study timetable: add study sessions by day and time, see total planned hours and download the plan as a PNG. Saved in your browser only.",
  path: "/study-planner/",
  keywords: ["study planner", "study timetable", "weekly study plan", "study schedule maker"],
});

const steps = [
  {
    title: "Add study sessions",
    body: "Choose the day and times, type what you will study and an optional note, then press Add session.",
  },
  {
    title: "Review your week",
    body: "Sessions are grouped by day and sorted by time, with the total planned hours shown at the top of the form.",
  },
  {
    title: "Download your plan",
    body: "Press Download plan as PNG for a printable timetable image. Everything stays on your device.",
  },
];

const faqs = [
  {
    question: "How long should a study session be?",
    answer:
      "Many students find 45–60 minutes of focused work followed by a short break works well. The planner lets you set whatever fits your subject and energy level.",
  },
  {
    question: "Is my plan private?",
    answer:
      "Yes. Sessions are stored in this browser's local storage and never uploaded. Clearing the plan removes them from your device.",
  },
  {
    question: "Can I set reminders?",
    answer:
      "Not yet — this planner does not use browser notifications, so there are no notification permissions to grant. Use the PNG as a visible reminder on your desk or phone wallpaper.",
  },
];

export default function StudyPlannerPage() {
  return (
    <ToolPage slug="study-planner" steps={steps} faqs={faqs} wide>
      <StudyPlannerTool />
    </ToolPage>
  );
}
