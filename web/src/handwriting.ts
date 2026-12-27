/** One pencil stroke and how far along the line it starts. */
export type Stroke = [path: string, x: number];

/** Letters drawn by hand for this page, not taken from a font. Each has its strokes and its width. */
const LETTERS: Record<string, [strokes: string[], width: number]> = {
  L: [["M4 9 C1 42 0 72 3 100 C18 102 32 100 48 96"], 62],
  C: [["M60 26 C34 -4 -3 16 0 60 C2 107 40 113 64 88"], 82],
  Q: [["M34 8 C-10 6 -12 104 32 104 C76 104 76 8 30 8", "M40 80 C50 92 58 102 70 110"], 86],
  F: [["M6 10 C4 42 3 72 4 103", "M5 11 L50 8", "M5 54 L40 52"], 58],
  I: [["M5 8 C4 40 4 72 6 103"], 24],
  a: [["M40 54 C26 40 0 46 1 76 C2 108 36 106 41 72", "M41 48 L43 102"], 60],
  e: [["M2 74 L44 71 C44 44 2 38 1 74 C0 106 34 108 46 89"], 62],
  i: [["M3 48 L4 102", "M3 27 L4 31"], 22],
  k: [["M3 4 L4 102", "M38 48 L5 78 L40 102"], 54],
  l: [["M3 4 L4 102"], 22],
  m: [["M1 48 L2 101 L2 72 C6 44 32 42 33 66 L33 101 L33 72 C37 44 62 42 64 66 L65 101"], 82],
  n: [["M1 48 L2 101 L2 74 C6 42 39 38 40 66 L41 101"], 64],
  o: [["M25 46 C-7 44 -8 103 24 103 C56 103 55 45 22 46"], 64],
  r: [["M1 48 L2 101 L2 74 C5 54 16 45 30 50"], 40],
  s: [["M36 54 C22 41 2 47 4 60 C6 75 38 70 37 87 C36 104 10 105 0 92"], 53],
  u: [["M2 48 C0 70 -2 102 20 102 C34 102 40 88 41 70", "M42 47 L43 102"], 60],
  w: [["M0 48 C6 68 10 84 15 101 L30 60 L44 101 C50 84 55 68 60 47"], 72],
  y: [["M2 48 L22 96", "M44 47 L20 118 C14 134 4 134 -2 126"], 54],
};

/** Null if a letter has not been drawn, so the page can show plain text instead. */
export function handwritten(text: string): { strokes: Stroke[]; width: number } | null {
  let width = 0;
  const strokes: Stroke[] = [];
  for (const letter of text) {
    const drawn = LETTERS[letter];
    if (!drawn) return null;
    for (const path of drawn[0]) strokes.push([path, width]);
    width += drawn[1];
  }
  return { strokes, width };
}

/** A flourish whose shape comes from a real signature. A different signature gives a different shape. */
export function flourish(signature: string, width: number): string {
  const codes = [...signature.replace(/[^A-Za-z0-9]/g, "")].slice(0, 18).map((c) => c.charCodeAt(0));
  const points = codes.map((code, i) => ({ x: (i / (codes.length - 1)) * width + ((code * 7) % 13) - 6, y: ((code * 31) % 29) - 14 }));
  if (points.length < 3) return "";
  const middles = points.slice(1, -1).map((p, i) => `Q${p.x} ${p.y} ${(p.x + points[i + 2]!.x) / 2} ${(p.y + points[i + 2]!.y) / 2}`);
  return `M${points[0]!.x} ${points[0]!.y}${middles.join("")}`;
}
