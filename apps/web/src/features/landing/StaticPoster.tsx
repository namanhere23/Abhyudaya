import { LANES, SUN_RAYS } from './formations';

/**
 * Still image of the story for reduced motion, no WebGL or data saver: a sun half-risen behind an
 * eight-lane track, drawn in SVG (a few hundred bytes, no requests). Decorative, so hidden from readers.
 */
export function StaticPoster({ placement = 'landing' }: { placement?: 'landing' | 'sign-in' }) {
  const signIn = placement === 'sign-in';
  const rays = Array.from({ length: SUN_RAYS }, (_, i) => (i / SUN_RAYS) * Math.PI * 2);
  return (
    <svg
      aria-hidden
      viewBox={signIn ? '340 210 1000 680' : '0 0 1600 900'}
      preserveAspectRatio="xMidYMid slice"
      className="absolute inset-0 size-full"
    >
      <defs>
        <radialGradient id="poster-sun" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ffd9a8" />
          <stop offset="55%" stopColor="#f08a24" />
          <stop offset="100%" stopColor="#f08a24" stopOpacity="0" />
        </radialGradient>
        {signIn && (
          <linearGradient id="poster-horizon" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="548" y2="640">
            <stop stopColor="#070b1a" stopOpacity="0" />
            <stop offset="30%" stopColor="#070b1a" stopOpacity="0.08" />
            <stop offset="68%" stopColor="#070b1a" stopOpacity="0.8" />
            <stop offset="100%" stopColor="#070b1a" />
          </linearGradient>
        )}
      </defs>
      <g transform="translate(1060 560)" opacity="0.9">
        {rays.map((th) => (
          <line
            key={th}
            x1={Math.cos(th) * 170}
            y1={Math.sin(th) * 170}
            x2={Math.cos(th) * 330}
            y2={Math.sin(th) * 330}
            stroke="#f7a44a"
            strokeOpacity="0.35"
            strokeWidth="2"
            strokeLinecap="round"
          />
        ))}
        <circle r="150" fill="url(#poster-sun)" />
      </g>
      {signIn ? (
        <rect width="1600" height="900" fill="url(#poster-horizon)" />
      ) : (
        <rect x="0" y="600" width="1600" height="300" fill="#070b1a" />
      )}
      <g transform="translate(1000 700)" fill="none" stroke="#c7d6ff">
        {Array.from({ length: LANES }, (_, lane) => (
          <ellipse
            key={lane}
            rx={520 + lane * 34}
            ry={64 + lane * 9}
            strokeOpacity={0.12 + lane * 0.035}
            strokeWidth="1.5"
            strokeDasharray={lane % 2 ? '2 10' : undefined}
          />
        ))}
      </g>
      {!signIn && <line x1="0" y1="600" x2="1600" y2="600" stroke="#f7a44a" strokeOpacity="0.4" />}
    </svg>
  );
}
