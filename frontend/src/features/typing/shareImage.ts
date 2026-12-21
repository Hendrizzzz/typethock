import { LOGO_CAP, LOGO_REST, LOGO_T } from "../../ui/logoPaths";
import { stemPath } from "../../ui/stems";
import { pacePoints } from "../practice/runDetail";
import type { TypingResult } from "./types";

const SIZE = 1_080;
const PAD = 88;

/** Draws the score card as a picture, entirely in the browser. */
export async function drawShareImage(
  result: TypingResult,
  test: string,
  best: number | null,
): Promise<Blob> {
  await Promise.all([
    document.fonts.load('700 100px "Onest Variable"'),
    document.fonts.load('400 40px "Onest Variable"'),
  ]).catch(() => undefined);
  const canvas = document.createElement("canvas");
  canvas.width = SIZE;
  canvas.height = SIZE;
  const pen = canvas.getContext("2d");
  if (pen === null) throw new Error("This browser cannot draw pictures.");

  const fill = (color: string, path: string, x = 0, y = 0, scale = 1) => {
    pen.save();
    pen.translate(x, y);
    pen.scale(scale, scale);
    pen.fillStyle = color;
    pen.fill(new Path2D(path));
    pen.restore();
  };
  pen.fillStyle = "#1b372f";
  pen.fillRect(0, 0, SIZE, SIZE);

  // Logo
  pen.save();
  pen.translate(PAD, PAD);
  pen.scale(2.1, 2.1);
  pen.fillStyle = "#b5862a";
  pen.beginPath();
  pen.roundRect(0, 1, 32, 31, 8);
  pen.fill();
  pen.fillStyle = "#f4c95f";
  pen.beginPath();
  pen.roundRect(0, 0, 32, 27, 7.5);
  pen.fill();
  pen.fillStyle = "#1b372f";
  pen.fill(new Path2D(LOGO_CAP));
  pen.restore();
  const wordX = PAD + 88;
  const wordY = PAD + 12;
  fill("#eef3ec", LOGO_T, wordX, wordY, 0.42);
  fill("#eef3ec", LOGO_REST, wordX, wordY, 0.42);
  fill("#eef3ec", LOGO_T, wordX + 293 * 0.42, wordY, 0.42);

  // Score
  pen.fillStyle = "#eef3ec";
  pen.textBaseline = "alphabetic";
  pen.font = '700 380px "Onest Variable", sans-serif';
  if ("letterSpacing" in pen) pen.letterSpacing = "-20px";
  pen.fillText(String(Math.round(result.wpm)), PAD - 18, 590);
  if ("letterSpacing" in pen) pen.letterSpacing = "0px";
  pen.fillStyle = "#a9c0b5";
  pen.font = '400 42px "Onest Variable", sans-serif';
  pen.fillText(
    `words per minute, ${result.accuracy.toFixed(1)}% accurate`,
    PAD,
    690,
  );
  pen.fillText(test, PAD, 748, SIZE - PAD * 2);

  // Pace
  const points = pacePoints(result.paceBuckets);
  if (points.length > 1) {
    const width = SIZE - PAD * 2;
    const step = width / points.length;
    const base = SIZE - PAD;
    const top =
      Math.max(20, best ?? 0, ...points.map(({ wpm }) => wpm)) * 1.08;
    if (best !== null) {
      pen.strokeStyle = "#a9c0b5";
      pen.lineWidth = 3;
      pen.setLineDash([3, 10]);
      pen.beginPath();
      pen.moveTo(PAD, base - (best / top) * 170);
      pen.lineTo(SIZE - PAD, base - (best / top) * 170);
      pen.stroke();
    }
    points.forEach(({ wpm }, index) => {
      fill(
        best === null || wpm >= best ? "#eef3ec" : "#6f9587",
        stemPath(
          PAD + step * (index + 0.5),
          base - (wpm / top) * 170,
          base,
          Math.min(44, step * 0.72),
        ),
      );
    });
  }

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob === null) reject(new Error("The picture could not be made."));
      else resolve(blob);
    }, "image/png");
  });
}
