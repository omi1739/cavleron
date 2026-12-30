import type { Metadata } from "next";
import { RoutineMakerTool } from "@/components/tool/routine-maker-tool";
import { ToolPage } from "@/components/tool-page";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
  title: "Class Routine Maker — Build a Weekly Routine and Download a PNG",
  description:
    "Build your weekly class routine with days, times, subjects, rooms and teachers, then download it as a sharp PNG for printing. Saves in your browser only.",
  path: "/routine-maker/",
  keywords: ["class routine maker", "weekly routine", "timetable maker", "class schedule maker"],
});

const steps = [
  {
    title: "Add each class",
    body: "Pick the day and times, type the subject, room and (optionally) the teacher, and press Add class. Repeat for the whole week.",
  },
  {
    title: "Check the week view",
    body: "Your classes are grouped by day and sorted by start time. Press the × on a class to remove it.",
  },
  {
    title: "Download or print the PNG",
    body: "Press Download routine as PNG to get a clean, high-resolution timetable image you can print or share with classmates.",
  },
];

const faqs = [
  {
    question: "Where is my routine saved?",
    answer:
      "In this browser's local storage only, so it is still there when you return on the same device and browser. It is not uploaded and does not sync between devices.",
  },
  {
    question: "Why is Friday the last day?",
    answer:
      "The week runs Saturday to Friday, matching the university week in Bangladesh. Saturday comes first so the weekend sits at the start of the grid.",
  },
  {
    question: "Can I edit a class after adding it?",
    answer: "Remove it with the × button and add it again with the corrected times or room — this keeps the form simple and safe.",
  },
];

export default function RoutineMakerPage() {
  return (
    <ToolPage slug="routine-maker" steps={steps} faqs={faqs} wide>
      <RoutineMakerTool />
    </ToolPage>
  );
}
