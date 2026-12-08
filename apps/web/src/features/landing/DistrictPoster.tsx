import { districtCentres, stateOutline } from './district-geography';
import { districtSpacing } from './district-particles';
import { rng } from './formations';

// Reuse a small scatter of pinpoints at different angles and scales in the motion-free illustration.
const random = rng(75);
const dust = Array.from({ length: 48 }, () => {
  const angle = random() * Math.PI * 2;
  const radius = Math.sqrt(-2 * Math.log(Math.max(1e-9, random()))) * 0.37;
  return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
});
const outline = stateOutline.map((p) => p.join(',')).join(' ');
const hues = ['#d6e0ff', '#ffad63', '#82d6b2'];

/** The same district centres and silhouette as the WebGL scene, for reduced motion and data saver. */
export function DistrictPoster() {
  return (
    <svg className="landing-district-poster" viewBox="0 0 1000 1000" aria-hidden="true">
      <defs>
        <clipPath id="district-poster-clip">
          <polygon points={outline} />
        </clipPath>
        <g id="district-poster-dust">
          {dust.map(({ x, y }, i) => (
            <circle key={i} cx={x} cy={y} r={i % 6 === 0 ? 0.044 : 0.027} fill={hues[i % 5] ?? hues[0]} />
          ))}
        </g>
      </defs>
      <polygon
        points={outline}
        fill="#849fe6"
        fillOpacity=".035"
        stroke="#aabfea"
        strokeWidth="2.6"
        strokeDasharray=".4 6"
        strokeLinecap="round"
      />
      <g clipPath="url(#district-poster-clip)">
        {districtCentres.map(([x, y], i) => (
          <g key={i} transform={`translate(${x} ${y})`}>
            <use
              href="#district-poster-dust"
              transform={`rotate(${i * 137}) scale(${Math.min(62, districtSpacing[i]! * 0.8)})`}
            />
            <circle r="2.4" fill="#ffe3bf" />
          </g>
        ))}
      </g>
    </svg>
  );
}
