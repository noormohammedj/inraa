// A drafted sample plan (44' x 30'): walls, doors with swings, windows, columns, labels and dimension lines,
// so people can try 2-3D without a drawing of their own.
export const SAMPLE = { name: 'Sample residence', width: 44, depth: 30.4, unit: 'ft' };

export function drawSample() {
  const c = document.createElement('canvas'); c.width = 1400; c.height = 1000;
  const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  const T = 14, ink = '#141414';
  const L = 150, Tp = 120, R = 1250, B = 880;
  const wall = (x0, y0, x1, y1) => { x.fillStyle = ink; x.fillRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0) || T, Math.abs(y1 - y0) || T); };
  // Outer walls (with front door gap 640-730 on the bottom wall)
  wall(L, Tp, R, Tp); wall(L, Tp, L, B); wall(R - T, Tp, R - T, B);
  wall(L, B - T, 640, B - T); wall(730, B - T, R, B - T);
  // Partitions
  wall(560, Tp, 560, 420); wall(560, 500, 560, B);
  wall(900, Tp, 900, 520);
  wall(560, 420, 740, 420); wall(830, 420, 900, 420);
  wall(900, 520, 1010, 520); wall(1100, 520, R, 520);
  wall(L, 560, 290, 560); wall(380, 560, 560, 560);
  // Columns in the hall
  x.fillStyle = ink; for (const [cx, cy] of [[700, 640], [1100, 640]]) x.fillRect(cx - 14, cy - 14, 28, 28);
  // Windows: clear the wall, then the thin three-line window symbol
  const win = (x0, y0, x1, y1) => {
    x.fillStyle = '#fff'; x.fillRect(x0, y0, x1 - x0, y1 - y0);
    x.strokeStyle = ink; x.lineWidth = 1.2; x.beginPath();
    if (x1 - x0 > y1 - y0) for (const f of [0, 0.5, 1]) { const y = y0 + (y1 - y0) * f; x.moveTo(x0, y); x.lineTo(x1, y); }
    else for (const f of [0, 0.5, 1]) { const xx = x0 + (x1 - x0) * f; x.moveTo(xx, y0); x.lineTo(xx, y1); }
    x.stroke();
  };
  win(280, Tp, 420, Tp + T); win(680, Tp, 800, Tp + T); win(1030, Tp, 1150, Tp + T);
  win(L, 700, L + T, 800); win(R - T, 640, R, 760); win(340, B - T, 460, B);
  // Door swings
  x.lineWidth = 1.2; x.strokeStyle = ink;
  // door(hinge, radius, open angle, closed angle): leaf drawn open, arc sweeps to the closed position
  const door = (hx, hy, r, open, shut) => {
    x.beginPath(); x.moveTo(hx, hy); x.lineTo(hx + r * Math.cos(open), hy + r * Math.sin(open));
    x.moveTo(hx + r * Math.cos(Math.min(open, shut)), hy + r * Math.sin(Math.min(open, shut)));
    x.arc(hx, hy, r, Math.min(open, shut), Math.max(open, shut)); x.stroke();
  };
  door(640, B - T, 90, -Math.PI / 2, 0); door(560, 420, 80, 0, Math.PI / 2); door(740, 420, 90, Math.PI / 2, 0);
  door(1010, 520, 90, Math.PI / 2, 0); door(290, 560, 90, -Math.PI / 2, 0);
  // Labels
  x.fillStyle = '#333'; x.font = '400 20px Helvetica, Arial, sans-serif'; x.textAlign = 'center';
  const label = (t, a, b, s) => { x.fillText(t, a, b); if (s) { x.font = '400 15px Helvetica, Arial, sans-serif'; x.fillText(s, a, b + 24); x.font = '400 20px Helvetica, Arial, sans-serif'; } };
  label('BEDROOM 1', 355, 340, "13'-0\" x 14'-6\""); label('BEDROOM 2', 730, 260, "13'-6\" x 11'-6\""); label('KITCHEN', 1075, 330, "11'-0\" x 12'-0\"");
  label('BATH', 355, 730, "7'-0\" x 10'-0\""); label('LIVING / DINING', 900, 720, "22'-0\" x 11'-0\"");
  // Dimension lines
  x.lineWidth = 1; x.strokeStyle = '#555';
  x.beginPath(); x.moveTo(L, 70); x.lineTo(R, 70); x.moveTo(L, 60); x.lineTo(L, 80); x.moveTo(R, 60); x.lineTo(R, 80);
  x.moveTo(90, Tp); x.lineTo(90, B); x.moveTo(80, Tp); x.lineTo(100, Tp); x.moveTo(80, B); x.lineTo(100, B); x.stroke();
  x.fillStyle = '#555'; x.font = '400 17px Helvetica, Arial, sans-serif'; x.fillText("44'-0\"", (L + R) / 2, 60);
  x.save(); x.translate(76, (Tp + B) / 2); x.rotate(-Math.PI / 2); x.fillText("30'-5\"", 0, 0); x.restore();
  x.textAlign = 'left'; x.font = '400 14px Helvetica, Arial, sans-serif'; x.fillText('GROUND FLOOR PLAN   SCALE 1:100', L, 950);
  return c;
}
