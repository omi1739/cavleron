import type { Metadata } from "next";
import { AttendanceCalculatorTool } from "@/components/tool/attendance-calculator-tool";
import { ToolPage } from "@/components/tool-page";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
  title: "Attendance Calculator — Percentage & How Many Classes You Can Miss",
  description:
    "Check your attendance percentage, see how many classes you can still miss and how many you need to attend to reach your department's requirement. Free and in-browser.",
  path: "/attendance-calculator/",
  keywords: ["attendance calculator", "attendance percentage", "how many classes can i miss", "university attendance"],
});

const steps = [
  {
    title: "Enter your numbers",
    body: "Type how many classes you have attended and how many have been held so far, then the percentage your department requires (many use 75%).",
  },
  {
    title: "See the result",
    body: "The calculator shows your current percentage and either how many more classes you can miss or how many in a row you must attend to get back above the line.",
  },
  {
    title: "Know the limits",
    body: "It assumes each future class you attend adds to both numbers. If your department counts attendance differently, treat this as a guide and confirm with your teacher.",
  },
];

const faqs = [
  {
    question: "How is the percentage calculated?",
    answer: "Attended classes divided by classes held, times 100. For example, 18 of 20 is 90%.",
  },
  {
    question: "How do you work out how many I can miss?",
    answer:
      "Divide your attended classes by the required fraction, round down, and subtract the classes held so far. At 90% with a 75% requirement, 18 ÷ 0.75 = 24, so with 20 classes held you can miss 4 more.",
  },
  {
    question: "Why does it say 100% can no longer be reached?",
    answer:
      "If a department requires 100% attendance and you have already missed a class, no number of future classes can bring the average back to 100%. The tool says so plainly instead of guessing.",
  },
];

export default function AttendanceCalculatorPage() {
  return (
    <ToolPage slug="attendance-calculator" steps={steps} faqs={faqs} wide>
      <AttendanceCalculatorTool />
    </ToolPage>
  );
}
