import type { Metadata } from "next";
import Link from "next/link";
import { StaticPage } from "@/components/static-page";
import { buildMetadata } from "@/lib/seo";
import { siteConfig } from "@/lib/site";

export const metadata: Metadata = buildMetadata({
  title: "Privacy Policy",
  description:
    "How Student Toolkit handles your files and data: tools run in your browser, files are not uploaded to our servers, and no account is required.",
  path: "/privacy/",
});

export default function PrivacyPage() {
  return (
    <StaticPage
      eyebrow="Legal"
      title="Privacy Policy"
      intro="Student Toolkit is built so that the documents you bring to it stay with you. This policy explains what that means in plain language, including where limited data is still involved."
      updated="31 December 2026"
    >
      <div className="rounded-2xl border border-brand/20 bg-brand-soft/60 p-5 text-sm leading-relaxed text-brand-deep">
        <strong className="text-brand-deep">The short version:</strong> the tools on this site process your files
        inside your browser. Those files are not uploaded to our servers. You do not need an account, and we do not run
        advertising or analytics scripts on the site at this time.
      </div>

      <h2>1. Who we are</h2>
      <p>
        Student Toolkit (&ldquo;we&rdquo;, &ldquo;us&rdquo;, &ldquo;our&rdquo;) is a free, browser-based collection of
        document, PDF and study tools available at <strong>{siteConfig.url.replace(/^https?:\/\//, "")}</strong>. For
        privacy questions, contact us at{" "}
        <a href={`mailto:${siteConfig.contactEmail}`}>{siteConfig.contactEmail}</a>.
      </p>

      <h2>2. Your files are processed on your device</h2>
      <p>
        When you choose an image, signature or PDF in one of our tools, your browser reads the file and processes it
        locally using standard browser technologies such as Canvas, Web Workers and WebAssembly-style JavaScript
        libraries. The file contents are not sent to our servers, and we do not operate any server-side
        file-processing API.
      </p>
      <p>
        Because the processing happens on your device, its security depends in part on your own device and browser. Keep
        your browser and operating system updated, and avoid using tools on shared or public computers when working with
        sensitive documents.
      </p>
      <p>
        <strong>Camera access (document scanner and ID card scanner).</strong> These tools ask your browser for camera
        permission only after you press Start camera — never when the page opens. The microphone is never requested.
        The live camera stream is switched off when you close the scanner panel or leave the page, and the photos you
        capture stay in your browser&rsquo;s memory for processing and download; they are not uploaded or saved. You can
        always use the gallery/file picker instead of the camera.
      </p>

      <h2>3. Information we do not collect</h2>
      <ul>
        <li>We do not require or offer user accounts, so we do not collect names, email addresses or passwords.</li>
        <li>We do not receive, store or log the documents, photos, signatures or PDFs you process.</li>
        <li>
          Tools that let you save your work — cover page designs, exam dates, assignment deadlines, class routines and
          study plans — keep that data only in your own browser&rsquo;s storage on your device. You can delete it inside
          the tool or through your browser settings.
        </li>
        <li>We do not use advertising networks, third-party analytics or tracking pixels in the current release.</li>
      </ul>

      <h2>4. Information that hosting providers process</h2>
      <p>
        Like any website, our static hosting provider must process basic technical data in order to deliver the site
        to you. This typically includes your IP address, browser type, the requested page, the time of the request and
        standard security logs. We use this only to keep the site available and secure, and we do not combine it with
        any other information to identify you.
      </p>
      <p>
        Fonts, styles and scripts are served from the same website. We do not embed third-party fonts, advertisements or
        tracking scripts at this time.
      </p>

      <h2>5. Cookies and local storage</h2>
      <p>
        We do not set cookies in the current release. Some browser features we rely on (such as offline support through
        a service worker) may cache the application&rsquo;s own pages and static assets on your device so the site loads
        quickly and works without a connection. Application caching does not include files you select for processing.
      </p>
      <p>
        Future features &mdash; for example, sharing designs between devices &mdash; may change this. Any browser storage
        we do use stays on your device and can be deleted by you at any time, from inside the tool or through your
        browser&rsquo;s site-data settings. Browser storage is not encrypted by the application, so do not save
        sensitive information on a shared device.
      </p>

      <h2>6. Advertising and analytics</h2>
      <p>
        Student Toolkit is intended to remain free and may in future be supported by advertising and privacy-conscious
        analytics. If we introduce either, we will update this policy first, add an appropriate cookie or consent notice
        where required, and make sure that file contents, filenames and personal document information are never sent to
        advertising or analytics providers. We will not place ads beside download controls or inside processing
        interfaces.
      </p>

      <h2>7. Children&rsquo;s privacy</h2>
      <p>
        The site is intended for students and general users and is not directed at children below the age required to
        consent to online services in their country. We do not knowingly collect personal information from children.
      </p>

      <h2>8. Your rights and choices</h2>
      <p>
        Because we do not hold an account for you or store your documents, there is usually no personal data for us to
        export or delete. If you contact us by email, we will use your message only to respond and will delete it when it
        is no longer needed. You may ask us about any personal data we hold by contacting{" "}
        <a href={`mailto:${siteConfig.contactEmail}`}>{siteConfig.contactEmail}</a>.
      </p>

      <h2>9. Changes to this policy</h2>
      <p>
        We may update this policy as the product evolves, for example when new releases add local storage features or
        when advertising is introduced. The &ldquo;Last updated&rdquo; date at the top of this page shows when it last
        changed. Significant changes will be highlighted on this page.
      </p>

      <h2>10. Contact</h2>
      <p>
        Questions or concerns about privacy can be sent to <a href={`mailto:${siteConfig.contactEmail}`}>{siteConfig.contactEmail}</a>{" "}
        or through our <Link href="/contact/">contact page</Link>.
      </p>
    </StaticPage>
  );
}
