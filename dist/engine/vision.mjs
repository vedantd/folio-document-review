/**
 * Classify the strip under a row of weekly chart ticks. Coordinates come from
 * text layout, but visual evidence is measured on pixels. Never infer the
 * *meaning* of text from this classifier. The policy checks that separately.
 */
import { model } from './weights.mjs';

export const WIDTH = 480, HEIGHT = 34;

export function features(gray) {
  if (gray.length !== WIDTH * HEIGHT) throw new Error('Invalid axis crop');
  // Compress the projection profile into coarse bands, retaining the maximum
  // row and column density to distinguish text from horizontal grid lines.
  const bands = new Array(12).fill(0);
  const cols = new Array(WIDTH).fill(0);
  let ink = 0, maxRow = 0, rows = 0;
  for (let y = 0; y < HEIGHT; y++) {
    let row = 0;
    for (let x = 0; x < WIDTH; x++) {
      if (gray[y * WIDTH + x] >= 172) continue;
      bands[Math.floor(x / 40)]++;
      cols[x]++;
      row++;
    }
    if (row > 4) rows++;
    ink += row;
    maxRow = Math.max(maxRow, row);
  }
  const fraction = bands.map(n => n / (ink || 1));
  return [...fraction, Math.log1p(ink), maxRow / WIDTH, rows / HEIGHT,
    cols.filter(n => n >= 2).length / WIDTH, Math.max(...cols) / HEIGHT];
}

export function predict(gray) {
  const x = features(gray);
  let z = model.intercept;
  for (let i = 0; i < x.length; i++) {
    z += (x[i] - model.mean[i]) / model.scale[i] * model.weights[i];
  }
  const score = 1 / (1 + Math.exp(-z));
  return { model: model.id, score: +score.toFixed(5),
    label: score >= 0.85 ? 'title' : score <= 0.15 ? 'empty' : 'uncertain' };
}
