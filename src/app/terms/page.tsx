import type { Metadata } from "next";
import Link from "next/link";
import { StaticPage } from "@/components/static-page";
import { buildMetadata } from "@/lib/seo";
import { siteConfig } from "@/lib/site";

export const metadata: Metadata = buildMetadata({
  title: "Terms of Use",
  description:
    "The terms that apply when you use Student Toolkit's free browser-based tools, including acceptable use, disclaimers and intellectual property.",
  path: "/terms/",
});

export default function TermsPage() {
  return (
    <StaticPage
      eyebrow="Legal"
      title="Terms of Use"
      intro="These terms explain the rules for using Student Toolkit. By using the website or any of its tools, you agree to them. Please read them carefully — they are written to be understandable."
      updated="31 December 2026"
    >
      <h2>1. The service</h2>
      <p>
        Student Toolkit provides free, browser-based utilities for working with images, PDFs and study materials. The
        tools run on your device. We may add, change or remove tools as the project develops, and some tools described
        on the site are planned for future releases and are not yet available.
      </p>

      <h2>2. Free to use</h2>
      <p>
        All available tools are free to use. No account, subscription or payment is required, and we do not add forced
        watermarks to files you export. The service may in future be supported by advertising.
      </p>

      <h2>3. Acceptable use</h2>
      <p>You agree to use Student Toolkit lawfully and responsibly. In particular, you must not:</p>
      <ul>
        <li>Use a tool to process files you have no right to handle, or to violate anyone&rsquo;s privacy or intellectual property rights.</li>
        <li>Attempt to bypass passwords, encryption or access controls on documents you are not authorised to access.</li>
        <li>Use automated means to overload, scrape or disrupt the website or its hosting.</li>
        <li>Upload or process content that is illegal, malicious or harmful.</li>
        <li>Copy, resell or misrepresent the service as your own.</li>
      </ul>

      <h2>4. Your files and content</h2>
      <p>
        You keep all rights to the files you use with Student Toolkit. Because processing happens in your browser, we do
        not receive or claim any rights over those files. You are responsible for keeping your original files safe — we
        recommend keeping a copy before editing or compressing anything important.
      </p>

      <h2>5. Accuracy and availability</h2>
      <p>
        We work hard to make every tool reliable, but the service is provided &ldquo;as is&rdquo; and &ldquo;as
        available&rdquo; without warranties of any kind. File processing depends on your browser and device, and results
        such as compression, cleanup or conversions may not always meet your expectations. Presets, limits and
        instructions are provided for convenience — always check official requirements (for example, application photo
        or document rules) against the relevant authority&rsquo;s published specifications.
      </p>
      <p>
        We do not guarantee that the site will be uninterrupted or error-free, and we may suspend or change it at any
        time.
      </p>

      <h2>6. Limitation of liability</h2>
      <p>
        To the fullest extent permitted by applicable law, Student Toolkit and its contributors are not liable for any
        indirect, incidental or consequential loss arising from your use of the site, including lost files, lost data,
        missed deadlines or rejected applications. Nothing in these terms limits liability that cannot be limited by law.
      </p>

      <h2>7. Intellectual property</h2>
      <p>
        The Student Toolkit name, design, text, templates and software are protected by applicable intellectual property
        laws. We use only original templates and properly licensed fonts and graphics, and we do not bundle official
        university logos. You may not copy or redistribute the site&rsquo;s design or content except as allowed by law.
        Tools that let you upload a logo or other asset are for assets you are entitled to use.
      </p>

      <h2>8. Third-party links and services</h2>
      <p>
        The site may link to third-party websites or, in future, display advertising. We are not responsible for the
        content or practices of third parties. Any future advertising will be kept separate from functional controls
        such as download buttons.
      </p>

      <h2>9. Privacy</h2>
      <p>
        Our <Link href="/privacy/">Privacy Policy</Link> explains how we handle information and forms part of these
        terms.
      </p>

      <h2>10. Changes to these terms</h2>
      <p>
        We may update these terms as the service evolves. The &ldquo;Last updated&rdquo; date shows when they last
        changed. Continuing to use the site after a change means you accept the updated terms.
      </p>

      <h2>11. Governing law</h2>
      <p>
        These terms are governed by the laws of Bangladesh, without regard to conflict-of-law rules. If any provision is
        found unenforceable, the remaining provisions remain in effect.
      </p>

      <h2>12. Contact</h2>
      <p>
        Questions about these terms can be sent to <a href={`mailto:${siteConfig.contactEmail}`}>{siteConfig.contactEmail}</a>.
      </p>
    </StaticPage>
  );
}
