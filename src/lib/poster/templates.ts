/**
 * Ready-made poster templates for campus events. Every template scales with
 * the chosen canvas size and uses only original shapes and placeholder text —
 * no third-party artwork, fonts or logos.
 */
import {
  createQrElement,
  createShapeElement,
  createTextElement,
  newElementId,
  type PosterDoc,
  type PosterElement,
  type PosterQrElement,
  type PosterShapeElement,
  type PosterTextElement,
} from "./model";

export type PosterTemplateId =
  | "event"
  | "seminar"
  | "club"
  | "workshop"
  | "coding"
  | "hackathon"
  | "academic"
  | "cultural"
  | "social";

export interface PosterTemplate {
  id: PosterTemplateId;
  name: string;
  description: string;
  background: string;
  /** Builds the element stack for a given canvas size. */
  build: (width: number, height: number, existing: PosterElement[]) => PosterElement[];
}

class Builder {
  readonly elements: PosterElement[] = [];
  private readonly width: number;
  private readonly height: number;
  private readonly unit: number;

  constructor(width: number, height: number, existing: PosterElement[]) {
    this.width = width;
    this.height = height;
    this.unit = Math.min(width, height) / 794;
    this.elements = existing.map((item) => item);
  }

  private id(): string {
    return newElementId(this.elements);
  }

  private push<T extends PosterElement>(element: T): T {
    this.elements.push(element);
    return element;
  }

  text(
    name: string,
    fx: number,
    fy: number,
    fw: number,
    fh: number,
    text: string,
    options: Partial<Omit<PosterTextElement, "type" | "id" | "x" | "y" | "width" | "height" | "text">> = {},
  ): PosterTextElement {
    const u = this.unit;
    return this.push(
      createTextElement({
        id: this.id(),
        name,
        x: Math.round(fx * this.width),
        y: Math.round(fy * this.height),
        width: Math.round(fw * this.width),
        height: Math.round(fh * this.height),
        text,
        fontSize: Math.round((options.fontSize ?? 32) * u),
        ...options,
      }),
    );
  }

  shape(
    name: string,
    fx: number,
    fy: number,
    fw: number,
    fh: number,
    options: Partial<Omit<PosterShapeElement, "type" | "id" | "x" | "y" | "width" | "height">> = {},
  ): PosterShapeElement {
    const u = this.unit;
    return this.push(
      createShapeElement({
        id: this.id(),
        name,
        x: Math.round(fx * this.width),
        y: Math.round(fy * this.height),
        width: Math.round(fw * this.width),
        height: Math.round(fh * this.height),
        radius: Math.round((options.radius ?? 0) * u),
        strokeWidth: Math.round((options.strokeWidth ?? 0) * u),
        ...options,
      }),
    );
  }

  qr(
    name: string,
    fx: number,
    fy: number,
    size: number,
    options: Partial<Omit<PosterQrElement, "type" | "id" | "x" | "y" | "width" | "height">> = {},
  ): PosterQrElement {
    const side = Math.round(size * Math.min(this.width, this.height));
    return this.push(
      createQrElement({
        id: this.id(),
        name,
        x: Math.round(fx * this.width),
        y: Math.round(fy * this.height),
        width: side,
        height: side,
        ...options,
      }),
    );
  }
}

const buildCommon = (
  background: string,
  build: (b: Builder, width: number, height: number) => void,
): PosterTemplate["build"] => {
  return (width, height, existing) => {
    const builder = new Builder(width, height, existing);
    build(builder, width, height);
    return builder.elements;
  };
};

export const POSTER_TEMPLATES: PosterTemplate[] = [
  {
    id: "event",
    name: "Campus event",
    description: "Bold blocks, a big title and room for date, venue and a QR code.",
    background: "#0e2a3a",
    build: buildCommon("#0e2a3a", (b) => {
      b.shape("Top accent", 0, 0, 1, 0.032, { fill: "#e09a2f", radius: 0 });
      b.shape("Corner circle", 0.68, 0.07, 0.36, 0.18, { shape: "ellipse", fill: "#17465f", radius: 0 });
      b.text("Eyebrow", 0.09, 0.1, 0.6, 0.05, "DEPARTMENT OF CSE PRESENTS", {
        fontSize: 20,
        color: "#f4c26b",
        fontWeight: 700,
      });
      b.text("Title", 0.09, 0.17, 0.82, 0.26, "CAMPUS\nTECH FEST", {
        fontSize: 92,
        color: "#ffffff",
        fontWeight: 700,
        lineHeight: 1.02,
      });
      b.shape("Divider", 0.09, 0.47, 0.18, 0.012, { fill: "#e09a2f", radius: 0 });
      b.text("Subtitle", 0.09, 0.51, 0.7, 0.08, "Talks, demos, robotics and a live code sprint", {
        fontSize: 26,
        color: "#cfe3ec",
        fontWeight: 400,
      });
      b.shape("Info card", 0.09, 0.64, 0.82, 0.2, { fill: "#12384d", radius: 24 });
      b.text("Date", 0.14, 0.68, 0.42, 0.07, "Friday, 12 June 2026\n10:00 AM – 5:00 PM", {
        fontSize: 26,
        color: "#ffffff",
        lineHeight: 1.35,
      });
      b.text("Venue", 0.56, 0.68, 0.32, 0.07, "Main Auditorium\nCampus A", {
        fontSize: 26,
        color: "#ffffff",
        lineHeight: 1.35,
      });
      b.text("Footer", 0.09, 0.89, 0.7, 0.05, "Register at the club desk · Free entry", {
        fontSize: 22,
        color: "#cfe3ec",
        fontWeight: 700,
      });
      b.qr("Registration QR", 0.78, 0.86, 0.11, { background: "#ffffff" });
    }),
  },
  {
    id: "seminar",
    name: "Research seminar",
    description: "Clean academic layout with a serif title and readable details.",
    background: "#f6f3eb",
    build: buildCommon("#f6f3eb", (b) => {
      b.shape("Top band", 0, 0, 1, 0.16, { fill: "#0c6b52", radius: 0 });
      b.text("Host", 0.09, 0.055, 0.82, 0.06, "DEPARTMENT OF PHYSICS · SEMINAR SERIES", {
        fontSize: 20,
        color: "#d6efe5",
        fontWeight: 700,
      });
      b.text("Title", 0.09, 0.22, 0.82, 0.18, "Quantum Materials\nand the Next Decade", {
        fontSize: 60,
        fontFamily: "serif",
        color: "#16242d",
        fontWeight: 400,
        lineHeight: 1.08,
      });
      b.shape("Rule", 0.09, 0.44, 0.82, 0.006, { fill: "#c8bfae", radius: 0 });
      b.text("Speaker", 0.09, 0.48, 0.78, 0.09, "Dr. Nusrat Jahan\nProfessor, Department of Physics", {
        fontSize: 28,
        color: "#0c6b52",
        fontWeight: 700,
        lineHeight: 1.3,
      });
      b.text(
        "Abstract",
        0.09,
        0.6,
        0.8,
        0.16,
        "A public lecture on how atomically thin materials are shaping new sensors, batteries and quantum devices — with live demonstrations and time for questions.",
        { fontSize: 22, color: "#4b5b66", fontWeight: 400, lineHeight: 1.45 },
      );
      b.shape("Date chip", 0.09, 0.81, 0.82, 0.1, { fill: "#fffdf9", stroke: "#c8bfae", strokeWidth: 2, radius: 16 });
      b.text("When where", 0.12, 0.835, 0.76, 0.06, "Thursday, 18 June · 3:30 PM · Physics Seminar Room 204", {
        fontSize: 22,
        color: "#16242d",
        fontWeight: 400,
      });
      b.text("Footer", 0.09, 0.93, 0.82, 0.04, "Open to all students and faculty · Refreshments provided", {
        fontSize: 17,
        color: "#6e7b84",
        fontWeight: 400,
      });
    }),
  },
  {
    id: "club",
    name: "Club recruitment",
    description: "Friendly green layout for club membership drives.",
    background: "#e2f0ea",
    build: buildCommon("#e2f0ea", (b) => {
      b.shape("Big circle", 0.5, 0.02, 0.42, 0.18, { shape: "ellipse", fill: "#c7e3d7", radius: 0 });
      b.text("Club", 0.09, 0.08, 0.7, 0.05, "DEBATE & PUBLIC SPEAKING CLUB", {
        fontSize: 20,
        color: "#0c6b52",
        fontWeight: 700,
      });
      b.text("Title", 0.09, 0.15, 0.82, 0.22, "Find your\nvoice.", {
        fontSize: 104,
        fontFamily: "serif",
        color: "#074b3a",
        fontWeight: 400,
        lineHeight: 1,
      });
      b.text("Body", 0.09, 0.42, 0.78, 0.12, "Weekly debates, public speaking practice, workshops and inter-university tournaments. No experience needed — just bring your curiosity.", {
        fontSize: 24,
        color: "#2c4a42",
        fontWeight: 400,
        lineHeight: 1.45,
      });
      b.shape("Card", 0.09, 0.59, 0.82, 0.24, { fill: "#0c6b52", radius: 28 });
      b.text("Benefits", 0.14, 0.64, 0.72, 0.14, "✓ Weekly practice sessions\n✓ Mentors and feedback\n✓ Inter-university team", {
        fontSize: 26,
        color: "#ffffff",
        fontWeight: 400,
        lineHeight: 1.5,
      });
      b.shape("Footer strip", 0.09, 0.87, 0.82, 0.07, { fill: "#fffdf9", radius: 16 });
      b.text("Info", 0.13, 0.888, 0.74, 0.04, "Sign-up: Room 302, Student Centre · Deadline 25 June", {
        fontSize: 20,
        color: "#16242d",
        fontWeight: 700,
      });
    }),
  },
  {
    id: "workshop",
    name: "Workshop",
    description: "Warm, hands-on look with a clear schedule and a QR code.",
    background: "#fbf0dc",
    build: buildCommon("#fbf0dc", (b) => {
      b.shape("Header block", 0, 0, 1, 0.28, { fill: "#16242d", radius: 0 });
      b.text("Kicker", 0.08, 0.06, 0.6, 0.04, "HANDS-ON WORKSHOP", {
        fontSize: 20,
        color: "#f4c26b",
        fontWeight: 700,
      });
      b.text("Title", 0.08, 0.11, 0.84, 0.14, "Build your first\nmobile app", {
        fontSize: 62,
        color: "#fffdf9",
        fontWeight: 700,
        lineHeight: 1.08,
      });
      b.text("Intro", 0.08, 0.33, 0.84, 0.09, "A practical 2-day bootcamp for beginners. Bring a laptop — we provide the starter project, snacks and mentors.", {
        fontSize: 23,
        color: "#3e4c55",
        fontWeight: 400,
        lineHeight: 1.45,
      });
      b.shape("Agenda card", 0.08, 0.49, 0.54, 0.33, { fill: "#fffdf9", radius: 20, stroke: "#e6d7ba", strokeWidth: 2 });
      b.text("Agenda", 0.11, 0.52, 0.48, 0.28, "DAY 1 — Design & prototype\n• Layout basics\n• Wireframes\n\nDAY 2 — Build & launch\n• Screens and navigation\n• Install on your phone", {
        fontSize: 21,
        color: "#16242d",
        fontWeight: 400,
        lineHeight: 1.45,
      });
      b.qr("Info QR", 0.67, 0.5, 0.2, { background: "#fffdf9" });
      b.text("QR label", 0.65, 0.72, 0.26, 0.06, "Scan for the\nstarter kit", {
        fontSize: 19,
        color: "#3e4c55",
        align: "center",
        fontWeight: 400,
        lineHeight: 1.3,
      });
      b.shape("Footer bar", 0.08, 0.87, 0.84, 0.075, { fill: "#e09a2f", radius: 16 });
      b.text("When where", 0.11, 0.888, 0.78, 0.04, "21–22 July · Computer Lab 2 · 9:30 AM – 4:00 PM", {
        fontSize: 21,
        color: "#2a1b05",
        fontWeight: 700,
      });
    }),
  },
  {
    id: "coding",
    name: "Programming contest",
    description: "Dark terminal-style poster for coding contests and ICPC practice.",
    background: "#0b1622",
    build: buildCommon("#0b1622", (b) => {
      b.shape("Top glow bar", 0, 0, 1, 0.012, { fill: "#7ee787", radius: 0 });
      b.text("Prompt", 0.08, 0.07, 0.84, 0.05, "> registration_open()", {
        fontSize: 22,
        color: "#7ee787",
        fontWeight: 700,
      });
      b.text("Title", 0.08, 0.14, 0.84, 0.24, "CODE\nSPRINT 2026", {
        fontSize: 96,
        color: "#ffffff",
        fontWeight: 700,
        lineHeight: 1.02,
      });
      b.shape("Code card", 0.08, 0.42, 0.84, 0.24, { fill: "#111f2f", radius: 18, stroke: "#24405c", strokeWidth: 2 });
      b.text("Details", 0.12, 0.455, 0.76, 0.18, "const contest = {\n  date: \"24 July 2026\",\n  time: \"10:00 AM – 1:00 PM\",\n  team: \"1–3 members\",\n  venue: \"Lab 3\"\n};", {
        fontSize: 23,
        color: "#9fd0ff",
        fontWeight: 400,
        lineHeight: 1.42,
      });
      b.shape("Prize chip", 0.08, 0.71, 0.4, 0.09, { fill: "#7ee787", radius: 14 });
      b.text("Prize", 0.1, 0.733, 0.36, 0.05, "Prizes & certificates", {
        fontSize: 22,
        color: "#0b1622",
        fontWeight: 700,
      });
      b.text("Themes", 0.52, 0.72, 0.4, 0.07, "Graphs · DP · Greedy\nBeginner-friendly set", {
        fontSize: 20,
        color: "#c9d7e6",
        fontWeight: 400,
        lineHeight: 1.4,
      });
      b.text("Footer", 0.08, 0.88, 0.62, 0.05, "Register by 20 July · CSE Programming Club", {
        fontSize: 21,
        color: "#9fd0ff",
        fontWeight: 700,
      });
      b.qr("Registration QR", 0.78, 0.83, 0.14, { background: "#ffffff", color: "#0b1622" });
    }),
  },
  {
    id: "hackathon",
    name: "Hackathon",
    description: "High-energy purple and orange design for 24-hour hackathons.",
    background: "#2a1650",
    build: buildCommon("#2a1650", (b) => {
      b.shape("Orange slab", 0, 0, 0.38, 0.05, { fill: "#ff8a3d", radius: 0 });
      b.shape("Purple circle", 0.64, 0.04, 0.46, 0.22, { shape: "ellipse", fill: "#43237a", radius: 0 });
      b.text("Kicker", 0.08, 0.09, 0.7, 0.05, "24 HOURS · ONE CAMPUS · BIG IDEAS", {
        fontSize: 20,
        color: "#ffb27a",
        fontWeight: 700,
      });
      b.text("Title", 0.08, 0.15, 0.84, 0.2, "HACK\nTHE CAMPUS", {
        fontSize: 92,
        color: "#ffffff",
        fontWeight: 700,
        lineHeight: 1,
      });
      b.text("Subtitle", 0.08, 0.39, 0.8, 0.07, "Build something useful for student life in a single day. Designers, coders and first-timers welcome.", {
        fontSize: 25,
        color: "#e0d4f7",
        fontWeight: 400,
        lineHeight: 1.4,
      });
      b.shape("Track 1", 0.08, 0.52, 0.4, 0.13, { fill: "#ff8a3d", radius: 18 });
      b.text("Track 1 text", 0.11, 0.55, 0.34, 0.08, "01 · Campus life\n02 · Learning", {
        fontSize: 23,
        color: "#2a1650",
        fontWeight: 700,
        lineHeight: 1.4,
      });
      b.shape("Track 2", 0.52, 0.52, 0.4, 0.13, { fill: "#ffffff", radius: 18 });
      b.text("Track 2 text", 0.55, 0.55, 0.34, 0.08, "03 · Sustainability\n04 · Open track", {
        fontSize: 23,
        color: "#2a1650",
        fontWeight: 700,
        lineHeight: 1.4,
      });
      b.shape("Info bar", 0.08, 0.72, 0.84, 0.1, { fill: "#1d0e39", radius: 18 });
      b.text("Info", 0.11, 0.745, 0.8, 0.06, "Sat 8 August · 9:00 AM to 9:00 AM · Innovation Hub · Teams of up to 4", {
        fontSize: 21,
        color: "#ffffff",
        fontWeight: 400,
      });
      b.text("Footer", 0.08, 0.87, 0.7, 0.05, "Free food · Mentors · Prizes for top 3 teams", {
        fontSize: 21,
        color: "#ffb27a",
        fontWeight: 700,
      });
    }),
  },
  {
    id: "academic",
    name: "Academic competition",
    description: "Formal navy and gold poster for olympiads and quizzes.",
    background: "#fffdf9",
    build: buildCommon("#fffdf9", (b) => {
      b.shape("Top rule", 0, 0, 1, 0.018, { fill: "#14284b", radius: 0 });
      b.shape("Bottom rule", 0, 0.982, 1, 0.018, { fill: "#14284b", radius: 0 });
      b.shape("Gold frame", 0.06, 0.05, 0.88, 0.9, { fill: null, stroke: "#c9a227", strokeWidth: 3, radius: 4 });
      b.text("Presenter", 0.1, 0.09, 0.8, 0.04, "INTER-UNIVERSITY MATHEMATICS OLYMPIAD", {
        fontSize: 19,
        color: "#14284b",
        align: "center",
        fontWeight: 700,
      });
      b.text("Year", 0.1, 0.14, 0.8, 0.05, "2026", {
        fontSize: 30,
        fontFamily: "serif",
        color: "#c9a227",
        align: "center",
        fontWeight: 700,
      });
      b.text("Title", 0.11, 0.21, 0.78, 0.16, "Think. Solve.\nExcel.", {
        fontSize: 78,
        fontFamily: "serif",
        color: "#14284b",
        align: "center",
        fontWeight: 400,
        lineHeight: 1.05,
      });
      b.shape("Gold divider", 0.38, 0.385, 0.24, 0.005, { fill: "#c9a227", radius: 0 });
      b.text("Rounds", 0.13, 0.42, 0.74, 0.12, "Rounds: Written (2 hours) · Rapid fire (30 minutes)\nCategories: Junior · Senior · Open", {
        fontSize: 23,
        color: "#2d3b52",
        align: "center",
        fontWeight: 400,
        lineHeight: 1.5,
      });
      b.text("Date", 0.13, 0.57, 0.74, 0.06, "Friday, 4 September · 10:00 AM", {
        fontSize: 27,
        color: "#14284b",
        align: "center",
        fontWeight: 700,
      });
      b.text("Venue", 0.13, 0.635, 0.74, 0.05, "Central Auditorium · Registration is free", {
        fontSize: 22,
        color: "#4b5567",
        align: "center",
        fontWeight: 400,
      });
      b.shape("Prizes box", 0.2, 0.72, 0.6, 0.1, { fill: "#f4efe2", radius: 12 });
      b.text("Prizes", 0.22, 0.745, 0.56, 0.06, "Certificates and book vouchers for the top 10 finalists", {
        fontSize: 20,
        color: "#14284b",
        align: "center",
        fontWeight: 400,
      });
      b.text("Footer", 0.1, 0.87, 0.8, 0.04, "Register by 28 August at the Department of Mathematics", {
        fontSize: 18,
        color: "#4b5567",
        align: "center",
        fontWeight: 700,
      });
    }),
  },
  {
    id: "cultural",
    name: "Cultural program",
    description: "Warm, festive design for cultural nights and stage programs.",
    background: "#511a2b",
    build: buildCommon("#511a2b", (b) => {
      b.shape("Gold circle", 0.6, 0.05, 0.42, 0.16, { shape: "ellipse", fill: "#d9a441", radius: 0 });
      b.shape("Deep circle", 0.66, 0.075, 0.3, 0.12, { shape: "ellipse", fill: "#6b2338", radius: 0 });
      b.text("Club", 0.09, 0.08, 0.6, 0.04, "CULTURAL CLUB PRESENTS", {
        fontSize: 20,
        color: "#f0c36d",
        fontWeight: 700,
      });
      b.text("Title", 0.09, 0.14, 0.82, 0.22, "Srabon\nSandhya", {
        fontSize: 104,
        fontFamily: "serif",
        color: "#fff4df",
        fontWeight: 400,
        lineHeight: 1,
      });
      b.text("Subtitle", 0.09, 0.39, 0.78, 0.07, "An evening of music, dance and poetry", {
        fontSize: 29,
        fontFamily: "serif",
        color: "#f0c36d",
        fontWeight: 400,
      });
      b.shape("Gold line", 0.09, 0.48, 0.82, 0.006, { fill: "#d9a441", radius: 0 });
      b.text("Highlights", 0.09, 0.52, 0.82, 0.14, "• Live band and solo performances\n• Folk and contemporary dance\n• Poetry recitation and open mic", {
        fontSize: 25,
        color: "#fbe8d8",
        fontWeight: 400,
        lineHeight: 1.55,
      });
      b.shape("Info box", 0.09, 0.71, 0.82, 0.13, { fill: "#6b2338", radius: 20, stroke: "#d9a441", strokeWidth: 2 });
      b.text("Date venue", 0.13, 0.745, 0.74, 0.08, "Saturday, 25 July · 6:00 PM\nCentral Auditorium", {
        fontSize: 25,
        color: "#fff4df",
        fontWeight: 700,
        lineHeight: 1.35,
      });
      b.text("Footer", 0.09, 0.88, 0.82, 0.05, "Tickets at the Student Centre · Members free", {
        fontSize: 21,
        color: "#f0c36d",
        fontWeight: 400,
      });
    }),
  },
  {
    id: "social",
    name: "Social awareness",
    description: "Clear, friendly layout for blood drives, clean-ups and charity events.",
    background: "#f4efe6",
    build: buildCommon("#f4efe6", (b) => {
      b.shape("Red card", 0.07, 0.07, 0.86, 0.48, { fill: "#b3261e", radius: 34 });
      b.text("Kicker", 0.12, 0.11, 0.7, 0.04, "STUDENT VOLUNTEERS PRESENT", {
        fontSize: 19,
        color: "#ffd9d4",
        fontWeight: 700,
      });
      b.text("Title", 0.12, 0.17, 0.76, 0.2, "Donate blood,\nsave a life.", {
        fontSize: 74,
        color: "#ffffff",
        fontWeight: 700,
        lineHeight: 1.05,
      });
      b.text("Subtitle", 0.12, 0.4, 0.74, 0.08, "One hour of your time can help up to three patients.", {
        fontSize: 24,
        color: "#ffe7e3",
        fontWeight: 400,
        lineHeight: 1.4,
      });
      b.text("Who", 0.09, 0.59, 0.54, 0.16, "Who can donate?\nHealthy students aged 18+ weighing 50 kg or more.", {
        fontSize: 23,
        color: "#16242d",
        fontWeight: 400,
        lineHeight: 1.45,
      });
      b.shape("Info strip", 0.07, 0.76, 0.86, 0.105, { fill: "#fffdf9", radius: 18, stroke: "#e0d9ca", strokeWidth: 2 });
      b.text("When where", 0.11, 0.788, 0.78, 0.06, "Monday, 20 July · 9:00 AM – 3:00 PM · Student Centre Hall", {
        fontSize: 22,
        color: "#16242d",
        fontWeight: 700,
      });
      b.text("Footer", 0.09, 0.9, 0.55, 0.05, "Bring your student ID · Snacks provided", {
        fontSize: 20,
        color: "#4b5b66",
        fontWeight: 400,
      });
      b.qr("Sign-up QR", 0.75, 0.58, 0.15, { background: "#fffdf9", color: "#b3261e" });
    }),
  },
];

export function getPosterTemplate(id: PosterTemplateId): PosterTemplate {
  return POSTER_TEMPLATES.find((item) => item.id === id) ?? POSTER_TEMPLATES[0];
}

export function createPosterFromTemplate(
  templateId: PosterTemplateId,
  width: number,
  height: number,
): PosterDoc {
  const template = getPosterTemplate(templateId);
  return {
    width,
    height,
    background: template.background,
    elements: template.build(width, height, []),
  };
}

export function createEmptyPoster(width: number, height: number): PosterDoc {
  return { width, height, background: "#fffdf9", elements: [] };
}
