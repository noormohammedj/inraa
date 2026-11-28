// Drafted sample plans, described in feet and drawn like a CAD print: filled walls, door swings,
// three-line windows, columns, room labels and a dimension line. Used for the sales-page renders and the demo.
const S = 18, M = 110, INK = '#141414';

export const PLANS = {
  temple: {
    name: 'Temple hall', w: 80, h: 60,
    walls: [[0, 0, 80, .75], [0, 59.25, 80, .75], [0, 0, .75, 60], [79.25, 0, .75, 60],
      [30, 0, .75, 18], [49.25, 0, .75, 18], [30, 17.25, 20, .75],
      [17.25, 0, .75, 20], [0, 19.25, 18, .75], [62, 0, .75, 20], [62, 19.25, 18, .75],
      [0, 48, 14, .6], [13.4, 48, .6, 12], [66, 48, 14, .6], [66, 48, .6, 12]],
    doors: [[35.5, 59.25, 9, .75, -1], [37, 17.25, 6, .75, 1], [17.25, 14, .75, 3, 1], [62, 14, .75, 3, -1], [13.4, 52, .6, 3, 1], [66, 52, .6, 3, -1]],
    windows: [[0, 26, .75, 6], [0, 38, .75, 6], [79.25, 26, .75, 6], [79.25, 38, .75, 6], [5, 0, 7, .75], [68, 0, 7, .75], [22, 59.25, 6, .75], [52, 59.25, 6, .75]],
    columns: [10, 20, 30, 48, 58, 68].flatMap(x => [[x, 29], [x, 42]]),
    col: 1.75,
    labels: [['SANCTUM', 40, 9], ['OFFICE', 9, 10], ['STORE', 71, 10], ['MAIN HALL', 40, 36, "78'-6\" x 40'-0\""], ['SHOES', 7, 54], ['SEVA', 73, 54]],
  },
  villa: {
    name: 'Villa', w: 56, h: 42,
    walls: [[0, 0, 56, .75], [0, 41.25, 56, .75], [0, 0, .75, 42], [55.25, 0, .75, 42],
      [0, 22, 56, .6], [18, 0, .6, 22], [36, 0, .6, 22], [18, 14, 18, .6], [30, 22, .6, 20], [42, 22, .6, 20]],
    doors: [[12, 41.25, 4, .75, -1], [8, 22, 3, .6, -1], [24, 22, 3, .6, -1], [26, 14, 3, .6, -1], [44, 22, 3, .6, -1], [30, 28, .6, 4, 1], [42, 30, .6, 4, 1]],
    windows: [[5, 0, 6, .75], [22, 0, 6, .75], [42, 0, 7, .75], [0, 28, .75, 7], [55.25, 6, .75, 6], [55.25, 30, .75, 6], [36, 41.25, 5, .75], [22, 41.25, 5, .75]],
    labels: [['MASTER BED', 9, 10, "17'-6\" x 21'-6\""], ['BED 2', 27, 7], ['BATH', 27, 18], ['BED 3', 46, 10], ['LIVING', 15, 32, "29'-6\" x 19'-0\""], ['DINING', 36, 32], ['KITCHEN', 49, 32]],
  },
  apartment: {
    name: '2 BHK apartment', w: 34, h: 28,
    walls: [[0, 0, 34, .75], [0, 27.25, 34, .75], [0, 0, .75, 28], [33.25, 0, .75, 28],
      [0, 12, 20, .5], [14, 0, .5, 12], [20, 0, .5, 28], [20, 16, 14, .5]],
    doors: [[6, 12, 3, .5, -1], [14, 6, .5, 2.6, 1], [20, 18, .5, 3, -1], [25, 16, 3, .5, 1], [3, 27.25, 3.5, .75, -1]],
    windows: [[4, 0, 6, .75], [24, 0, 6, .75], [0, 16, .75, 6], [33.25, 20, .75, 5], [10, 27.25, 6, .75]],
    labels: [['BEDROOM', 7, 6], ['BATH', 17, 5], ['BEDROOM 2', 27, 8, "13'-0\" x 15'-6\""], ['LIVING', 10, 20, "19'-6\" x 15'-0\""], ['KITCHEN', 27, 22]],
  },
};

export function drawPlan(key) {
  const p = PLANS[key], X = f => M + f * S;
  const c = document.createElement('canvas'); c.width = p.w * S + M * 2; c.height = p.h * S + M * 2 + 40;
  const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  x.fillStyle = INK;
  for (const [a, b, w, h] of p.walls) x.fillRect(X(a), X(b), w * S, h * S);
  for (const [cx, cy] of p.columns || []) x.fillRect(X(cx - p.col / 2), X(cy - p.col / 2), p.col * S, p.col * S);
  // doors: clear the opening, draw the open leaf and its swing (side = which way it opens)
  x.lineWidth = 1.2; x.strokeStyle = INK;
  for (const [a, b, w, h, side] of p.doors) {
    x.fillStyle = '#fff'; x.fillRect(X(a), X(b), w * S, h * S);
    const horiz = w > h, r = (horiz ? w : h) * S;
    const hx = X(a), hy = horiz ? X(b + (side > 0 ? h : 0)) : X(b), hx2 = horiz ? hx : X(a + (side > 0 ? w : 0));
    x.beginPath();
    if (horiz) { x.moveTo(hx, hy); x.lineTo(hx, hy + side * r); x.moveTo(hx + r, hy); x.arc(hx, hy, r, 0, side * Math.PI / 2, side < 0); }
    else { x.moveTo(hx2, hy); x.lineTo(hx2 + side * r, hy); x.moveTo(hx2, hy + r); x.arc(hx2, hy, r, Math.PI / 2, side > 0 ? 0 : Math.PI, side > 0); }
    x.stroke();
  }
  for (const [a, b, w, h] of p.windows) {
    x.fillStyle = '#fff'; x.fillRect(X(a), X(b), w * S, h * S);
    x.beginPath();
    for (const f of [0, .5, 1]) {
      if (w > h) { const y = X(b) + h * S * f; x.moveTo(X(a), y); x.lineTo(X(a + w), y); }
      else { const xx = X(a) + w * S * f; x.moveTo(xx, X(b)); x.lineTo(xx, X(b + h)); }
    }
    x.stroke();
  }
  x.fillStyle = '#333'; x.textAlign = 'center';
  for (const [t, a, b, d] of p.labels) {
    x.font = '400 19px Helvetica, Arial, sans-serif'; x.fillText(t, X(a), X(b));
    if (d) { x.font = '400 14px Helvetica, Arial, sans-serif'; x.fillText(d, X(a), X(b) + 22); }
  }
  x.strokeStyle = '#555'; x.lineWidth = 1; x.beginPath();
  x.moveTo(X(0), M - 44); x.lineTo(X(p.w), M - 44); x.moveTo(X(0), M - 54); x.lineTo(X(0), M - 34); x.moveTo(X(p.w), M - 54); x.lineTo(X(p.w), M - 34); x.stroke();
  x.fillStyle = '#555'; x.font = '400 16px Helvetica, Arial, sans-serif'; x.fillText(`${p.w}'-0"`, X(p.w / 2), M - 54);
  x.textAlign = 'left'; x.font = '400 14px Helvetica, Arial, sans-serif'; x.fillText(`${p.name.toUpperCase()}   GROUND FLOOR PLAN`, X(0), c.height - 30);
  return c;
}
