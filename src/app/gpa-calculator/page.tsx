import type { Metadata } from "next";
import { GpaCalculatorTool } from "@/components/tool/gpa-calculator-tool";
import { ToolPage } from "@/components/tool-page";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
  title: "GPA Calculator — Credit-Weighted Grade Point Average",
  description:
    "Calculate your semester GPA from course credits and letter grades. Free, instant and private — everything runs in your browser and nothing is sent to a server.",
  path: "/gpa-calculator/",
  keywords: ["gpa calculator", "grade point average", "semester gpa", "cgpa calculator"],
});

const steps = [
  {
    title: "Add each course",
    body: "Press Add course for every subject this term and type its credit hours and letter grade.",
  },
  {
    title: "Read your GPA",
    body: "The GPA updates as you type, weighted by credit hours. The total credits and quality points are shown so you can double-check your maths.",
  },
  {
    title: "Check the scale",
    body: "The default scale is a common UGC-style 4.00 scale. If your university publishes different grade points, check its rules — the result is a guide, not an official transcript.",
  },
];

const faqs = [
  {
    question: "How is GPA calculated?",
    answer:
      "Multiply each course's credit hours by its grade points, add those up, then divide by the total credit hours. A 3-credit A (4.00) and a 1-credit B (3.00) give (12 + 3) / 4 = 3.75.",
  },
  {
    question: "Which grade scale is used?",
    answer:
      "A+ 4.00, A 4.00, A− 3.70, B+ 3.30, B 3.00, B− 2.70, C+ 2.30, C 2.00, C− 1.70, D+ 1.30, D 1.00 and F 0.00. Many universities in Bangladesh use this scale, but confirm your own university's published grade points.",
  },
  {
    question: "Is my data uploaded?",
    answer: "No. The calculator runs completely in your browser and the courses are not sent anywhere or saved.",
  },
];

export default function GpaCalculatorPage() {
  return (
    <ToolPage slug="gpa-calculator" steps={steps} faqs={faqs} wide>
      <GpaCalculatorTool />
    </ToolPage>
  );
}
