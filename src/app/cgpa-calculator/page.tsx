import type { Metadata } from "next";
import { CgpaCalculatorTool } from "@/components/tool/cgpa-calculator-tool";
import { ToolPage } from "@/components/tool-page";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
  title: "CGPA Calculator — Cumulative GPA Across Semesters",
  description:
    "Work out your cumulative GPA from each semester's credit hours and GPA. Free, instant and private — the calculator runs entirely in your browser.",
  path: "/cgpa-calculator/",
  keywords: ["cgpa calculator", "cumulative gpa", "semester gpa calculator", "university cgpa"],
});

const steps = [
  {
    title: "Add your semesters",
    body: "Press Add semester for each completed term and type its total credit hours and GPA.",
  },
  {
    title: "Read your CGPA",
    body: "The CGPA is weighted by each semester's credit hours and updates as you type. The total credits and grade points show your working.",
  },
  {
    title: "Know the assumptions",
    body: "This assumes every semester counts in full. Your university may exclude retakes or transfer credits — check its rules before relying on the figure.",
  },
];

const faqs = [
  {
    question: "How is CGPA different from GPA?",
    answer:
      "A GPA covers one semester or term. A CGPA combines all semesters so far, weighting each one by the credit hours you took in it — a 20-credit term counts twice as much as a 10-credit term.",
  },
  {
    question: "What if a semester had a retake?",
    answer:
      "Enter the credits and GPA exactly as they appear on your transcript for that semester. If your university replaces a grade instead of averaging both attempts, use the replaced grade in the GPA you enter.",
  },
  {
    question: "Is anything saved or uploaded?",
    answer: "No — the calculator is a plain in-browser calculation. Nothing is saved, and nothing is sent to a server.",
  },
];

export default function CgpaCalculatorPage() {
  return (
    <ToolPage slug="cgpa-calculator" steps={steps} faqs={faqs} wide>
      <CgpaCalculatorTool />
    </ToolPage>
  );
}
