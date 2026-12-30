/**
 * Draws a weekly schedule (class routine or study timetable) as a PNG canvas.
 */
import { DAY_NAMES, DAY_SHORT } from "./planner";

export interface WeekRow {
  day: number;
  start: string;
  end: string;
  title: string;
  /** Secondary line, e.g. "Room 305 · Dr. Rahman". */
  detail: string;
}

export function drawWeeklyPng(options: { heading: string; subtitle: string; rows: WeekRow[]; emptyText: string }): Promise<Blob> {
  const width = 1240;
  const header = 160;
  const rowHeight = 160;
  const height = header + rowHeight * 7 + 50;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return Promise.reject(new Error("Your browser cannot draw the image."));

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#0c6b52";
  ctx.fillRect(0, 0, width, 12);
  ctx.fillStyle = "#16242d";
  ctx.font = "600 44px Georgia";
  ctx.fillText(options.heading, 50, 86);
  ctx.fillStyle = "#6e7b84";
  ctx.font = "500 22px system-ui, sans-serif";
  ctx.fillText(options.subtitle, 50, 122);

  DAY_NAMES.forEach((dayName, index) => {
    const top = header + index * rowHeight;
    ctx.strokeStyle = "#e0d9ca";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(40, top);
    ctx.lineTo(width - 40, top);
    ctx.stroke();

    ctx.fillStyle = "#0c6b52";
    ctx.font = "700 26px Georgia";
    ctx.fillText(DAY_SHORT[index], 50, top + 46);
    ctx.fillStyle = "#4b5b66";
    ctx.font = "500 16px system-ui, sans-serif";
    ctx.fillText(dayName, 50, top + 70);

    const items = options.rows
      .filter((row) => row.day === index)
      .sort((a, b) => a.start.localeCompare(b.start));
    if (items.length === 0) {
      ctx.fillStyle = "#c8bfae";
      ctx.font = "500 22px system-ui, sans-serif";
      ctx.fillText(options.emptyText, 170, top + 46);
      return;
    }
    items.slice(0, 4).forEach((row, line) => {
      const y = top + 42 + line * 30;
      ctx.fillStyle = "#16242d";
      ctx.font = "600 22px system-ui, sans-serif";
      ctx.fillText(`${row.start || "—"}–${row.end || "—"}`, 170, y);
      ctx.fillText(row.title.slice(0, 34), 420, y);
      if (row.detail) {
        ctx.fillStyle = "#4b5b66";
        ctx.font = "500 19px system-ui, sans-serif";
        ctx.fillText(row.detail.slice(0, 44), 800, y);
      }
    });
  });

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("The image could not be created. Please try again."))),
      "image/png",
    );
  });
}
