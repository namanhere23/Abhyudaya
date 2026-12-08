import { districtCentres, stateOutline, type MapPoint } from './district-geography';

// Arc lengths let particles cover the whole border evenly, including the long southern tips.
let perimeter = 0;
const edges = stateOutline.map(([x, y], i) => {
  const [endX, endY] = stateOutline[(i + 1) % stateOutline.length]!;
  const length = Math.hypot(endX - x, endY - y);
  const start = perimeter;
  perimeter += length;
  return { x, y, dx: endX - x, dy: endY - y, start, length };
});

export const districtSpacing = districtCentres.map(([x, y], i) =>
  Math.min(...districtCentres.map(([a, b], j) => (i === j ? Infinity : Math.hypot(a - x, b - y)))),
);

function insideState(x: number, y: number) {
  let inside = false;
  for (const edge of edges) {
    if (edge.y > y !== edge.y + edge.dy > y && x < edge.x + ((y - edge.y) * edge.dx) / edge.dy)
      inside = !inside;
  }
  return inside;
}

/** First place one point per district. Then add dense centres, soft halos and a beaded state edge. */
export function districtParticle(index: number, random: () => number): MapPoint {
  const district = index % districtCentres.length;
  const centre = districtCentres[district]!;
  if (index < districtCentres.length) return centre;

  if (index % 8 === 0) {
    const distance = random() * perimeter;
    const edge = edges.find((e) => distance < e.start + e.length)!;
    const t = (distance - edge.start) / edge.length;
    return [edge.x + t * edge.dx, edge.y + t * edge.dy];
  }

  const spacing = districtSpacing[district]!;
  const spread = random() < 0.56 ? Math.min(15, spacing * 0.19) : Math.min(42, spacing * 0.55);
  for (let attempt = 0; attempt < 5; attempt++) {
    const angle = random() * Math.PI * 2;
    const radius = spread * Math.sqrt(-2 * Math.log(Math.max(1e-9, random())));
    const x = centre[0] + radius * Math.cos(angle);
    const y = centre[1] + radius * Math.sin(angle);
    if (insideState(x, y)) return [x, y];
  }
  return centre;
}
