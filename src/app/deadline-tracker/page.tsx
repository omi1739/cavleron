import type { Metadata } from "next";
import { DeadlineTrackerTool } from "@/components/tool/deadline-tracker-tool";
import { ToolPage } from "@/components/tool-page";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
  title: "Assignment Deadline Tracker — Keep Due Dates in One Place",
  description:
    "Track assignment deadlines with due dates, courses and done ticks. See what is due next and how many days are left. Free, private and saved in your browser.",
  path: "/deadline-tracker/",
  keywords: ["assignment deadline tracker", "assignment tracker", "deadline list", "student planner"],
});

const steps = [
  {
    title: "Add an assignment",
    body: "Type the assignment title, the course and the due date, then press Add deadline. An empty course name is fine.",
  },
  {
    title: "Tick things off",
    body: "Tick the box when an assignment is finished — done items move to the bottom and stop showing a due badge.",
  },
  {
    title: "See what needs attention",
    body: "Open assignments are sorted by due date. Green means you have time, amber means it is close, red means it is due now or overdue.",
  },
];

const faqs = [
  {
    question: "Where are my deadlines stored?",
    answer:
      "In this browser's local storage on your device. Nothing is uploaded and there is no account — clearing your browser data removes the list.",
  },
  {
    question: "How are the “days left” badges calculated?",
    answer:
      "From today's date on your device to the due date you chose. “Due tomorrow” means the due date is the next calendar day.",
  },
  {
    question: "Can it remind me automatically?",
    answer:
      "Not at the moment — there are no browser notifications. Open the page to check your list; it is one tap away from the home page.",
  },
];

export default function DeadlineTrackerPage() {
  return (
    <ToolPage slug="deadline-tracker" steps={steps} faqs={faqs} wide>
      <DeadlineTrackerTool />
    </ToolPage>
  );
}
