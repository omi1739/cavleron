/**
 * Export one scanned/uploaded page as a downloadable JPG or PNG, applying the
 * page's rotation and flattening transparency onto white for JPG.
 *
 * When the source is already the requested format and needs no rotation it is
 * returned untouched, so exporting a wrong-extension-free original is instant.
 */
export async function exportPageAsFormat(
  source: Blob,
  rotationDegrees: number,
  format: "jpeg" | "png",
  jpegQuality = 0.96,
): Promise<Blob> {
  const rotation = (((Math.round(rotationDegrees / 90) * 90) % 360) + 360) % 360;
  const targetMime = format === "jpeg" ? "image/jpeg" : "image/png";
  if (rotation === 0 && source.type === targetMime) return source;

  const bitmap = await createImageBitmap(source);
  try {
    const swapped = rotation === 90 || rotation === 270;
    const canvas = document.createElement("canvas");
    canvas.width = swapped ? bitmap.height : bitmap.width;
    canvas.height = swapped ? bitmap.width : bitmap.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Your browser could not prepare this image for download.");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((rotation * Math.PI) / 180);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, targetMime, format === "jpeg" ? jpegQuality : undefined),
    );
    if (!blob) throw new Error("This page is too large for your browser to export as an image.");
    return blob;
  } finally {
    bitmap.close();
  }
}
