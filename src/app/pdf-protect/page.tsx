import type { Metadata } from "next";
import { PdfProtectTool } from "@/components/tool/pdf-protect-tool";
import { ToolPage } from "@/components/tool-page";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
  title: "PDF Protect — Password Protect a PDF or Remove a Password You Know",
  description:
    "Password-protect a PDF with AES-256 encryption, optional owner password and print/copy/edit permissions. Or make an unlocked copy using the password you are authorised to use. Runs locally in your browser.",
  path: "/pdf-protect/",
  keywords: ["password protect pdf", "encrypt pdf", "remove pdf password", "unlock pdf with password", "secure pdf", "pdf permissions"],
});

const steps = [
  {
    title: "Choose protect or unlock",
    body: "Use Password-protect a PDF to add a password you choose. Use Remove a password (unlock copy) only when you know the current password and own the document or have permission to remove it.",
  },
  {
    title: "Protect: choose passwords and permissions",
    body: "Enter an open password (at least 4 characters) and confirm it. Optionally set a different owner password, and choose whether people who open the PDF can print, copy text, edit or annotate. The tool encrypts with 256-bit AES in a dedicated Web Worker and gives you a new protected file.",
  },
  {
    title: "Unlock: confirm you are authorised and enter the password",
    body: "Choose the protected PDF, type the password that opens it and tick the permission box. The tool asks PDF.js to open the document with that password; wrong or missing passwords are refused. Each page is then rendered and rebuilt into a flattened unlocked copy.",
  },
  {
    title: "Download your new file",
    body: "The protected PDF or unlocked copy is offered as a download. Your original file is never changed. Test the protected download in a PDF reader before deleting anything.",
  },
];

const faqs = [
  {
    question: "Can this tool crack or bypass a password I don't know?",
    answer:
      "No. It never guesses, brute-forces or bypasses passwords. Password-protected files are only opened when you supply the correct password, and the unlock flow also asks you to confirm you own the document or have permission to remove its protection. If you do not know the password, the only route is to contact whoever created or owns the document.",
  },
  {
    question: "Is the encryption real?",
    answer:
      "Yes. Protection uses the MIT-licensed pdf-lib-plus-encrypt library with the revision-5 security handler and 256-bit AES confirmed by opening the result in PDF.js. The password is used only in this browser tab and is never stored, logged or sent anywhere. Because there is no recovery backdoor, forgetting the password means the file cannot be opened — keep a safe copy of the original and your password.",
  },
  {
    question: "What is the difference between the open password and owner password?",
    answer:
      "The open password is required to open the PDF — without it the content is encrypted. The owner password is optional and is meant for the person who controls permissions; a reader that honours owner permissions can unlock full access with it. If you leave the owner password empty, the open password is also used as the owner password. Permissions (print, copy, edit) are flags enforced by well-behaved readers only and are not a security boundary.",
  },
  {
    question: "Why is the unlocked copy flattened?",
    answer:
      "The encryption library can create encrypted PDFs but cannot open existing encrypted ones, so removing a password safely means opening the file with PDF.js using your correct password, rendering each page at 150 DPI and rebuilding a new PDF. The copy opens without a password and has no restrictions, but text is no longer selectable and links/forms are flattened. If you only need to edit a file that is not actually encrypted, use PDF Page Manager instead — it keeps text selectable.",
  },
  {
    question: "Is my PDF or password uploaded?",
    answer:
      "No. Encryption runs in a Web Worker on your device and unlocking renders pages locally with PDF.js. There is no account, no server-side processing and no watermark.",
  },
];

export default function PdfProtectPage() {
  return (
    <ToolPage slug="pdf-protect" steps={steps} faqs={faqs}>
      <PdfProtectTool />
    </ToolPage>
  );
}
