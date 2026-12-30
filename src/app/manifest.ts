import type { MetadataRoute } from "next";
import { siteConfig } from "@/lib/site";

export const dynamic = "force-static";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Student Toolkit — Free Document, PDF & Student Tools",
    short_name: "Student Toolkit",
    description: siteConfig.description,
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f6f3eb",
    theme_color: "#0c6b52",
    categories: ["productivity", "utilities", "education"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Photo Resizer", short_name: "Resize", url: "/photo-resizer/", description: "Resize a photo to exact dimensions" },
      { name: "Image Compression", short_name: "Compress", url: "/image-compress/", description: "Compress images to a target size" },
      { name: "PDF Merge", short_name: "Merge PDF", url: "/pdf-merge/", description: "Combine PDF files into one" },
    ],
  };
}
