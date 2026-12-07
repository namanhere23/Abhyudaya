/**
 * Glicko-2 ratings for head-to-head sports (PRD FR-CMP-06), after Glickman, "Example of the Glicko-2
 * system" (2012). Ratings are on the Glicko scale (1500 / 350); the maths runs on the Glicko-2 scale.
 */

export interface Glicko2Settings {
  /** System constant τ: how much volatility may change in one period (0.3–1.2). */
  tau: number;
  initialRating: number;
  initialRd: number;
  initialVolatility: number;
}

export interface Glicko2Rating {
  rating: number;
  rd: number;
  volatility: number;
}

export interface Glicko2Game {
  opponent: { rating: number; rd: number };
  /** 1 win, 0.5 draw, 0 loss. */
  score: number;
}

const SCALE = 173.7178;
const EPSILON = 0.000001;

const g = (phi: number) => 1 / Math.sqrt(1 + (3 * phi * phi) / (Math.PI * Math.PI));
const e = (mu: number, muJ: number, phiJ: number) => 1 / (1 + Math.exp(-g(phiJ) * (mu - muJ)));

/** One rating period for one player. With no games, only the deviation grows. */
export function glicko2Update(
  p: Glicko2Rating,
  games: readonly Glicko2Game[],
  st: Glicko2Settings,
): Glicko2Rating {
  const mu = (p.rating - st.initialRating) / SCALE;
  const phi = p.rd / SCALE;
  const sigma = p.volatility;
  if (!games.length) {
    const phiStar = Math.sqrt(phi * phi + sigma * sigma);
    return { rating: p.rating, rd: Math.min(phiStar * SCALE, st.initialRd), volatility: sigma };
  }
  let vInv = 0;
  let deltaSum = 0;
  for (const game of games) {
    const muJ = (game.opponent.rating - st.initialRating) / SCALE;
    const phiJ = game.opponent.rd / SCALE;
    const gj = g(phiJ);
    const ej = e(mu, muJ, phiJ);
    vInv += gj * gj * ej * (1 - ej);
    deltaSum += gj * (game.score - ej);
  }
  const v = 1 / vInv;
  const delta = v * deltaSum;

  // Step 5: new volatility by the Illinois algorithm.
  const a = Math.log(sigma * sigma);
  const tau2 = st.tau * st.tau;
  const f = (x: number) => {
    const ex = Math.exp(x);
    const d = phi * phi + v + ex;
    return (ex * (delta * delta - phi * phi - v - ex)) / (2 * d * d) - (x - a) / tau2;
  };
  let A = a;
  let B: number;
  if (delta * delta > phi * phi + v) B = Math.log(delta * delta - phi * phi - v);
  else {
    let k = 1;
    while (f(a - k * st.tau) < 0) k++;
    B = a - k * st.tau;
  }
  let fA = f(A);
  let fB = f(B);
  while (Math.abs(B - A) > EPSILON) {
    const C = A + ((A - B) * fA) / (fB - fA);
    const fC = f(C);
    if (fC * fB <= 0) {
      A = B;
      fA = fB;
    } else fA /= 2;
    B = C;
    fB = fC;
  }
  const sigmaNew = Math.exp(A / 2);

  const phiStar = Math.sqrt(phi * phi + sigmaNew * sigmaNew);
  const phiNew = 1 / Math.sqrt(1 / (phiStar * phiStar) + 1 / v);
  const muNew = mu + phiNew * phiNew * deltaSum;
  return { rating: muNew * SCALE + st.initialRating, rd: phiNew * SCALE, volatility: sigmaNew };
}

export interface RatedBout {
  athleteId: string;
  /** null for an opponent outside the registry: rated as a new player. */
  opponentId: string | null;
  outcome: 'win' | 'loss' | 'draw';
  date: string;
}

export interface RatingSnapshot extends Glicko2Rating {
  athleteId: string;
  periodEnd: string;
  bouts: number;
}

const SCORE = { win: 1, draw: 0.5, loss: 0 } as const;

/**
 * Ratings period by period from each athlete's own bout rows. Within a period every game uses the
 * opponents' ratings from the start of the period, as Glicko-2 requires. Returns one snapshot per rated
 * athlete per period end (`periodEnds` sorted ascending; a bout belongs to the first period ending on or
 * after its date).
 */
export function ratePeriods(
  bouts: readonly RatedBout[],
  periodEnds: readonly string[],
  st: Glicko2Settings,
): RatingSnapshot[] {
  const current = new Map<string, Glicko2Rating & { bouts: number }>();
  const fresh = () => ({
    rating: st.initialRating,
    rd: st.initialRd,
    volatility: st.initialVolatility,
    bouts: 0,
  });
  const out: RatingSnapshot[] = [];
  const sorted = [...bouts].sort((a, b) => a.date.localeCompare(b.date));
  let i = 0;
  for (const end of periodEnds) {
    const inPeriod: RatedBout[] = [];
    while (i < sorted.length && sorted[i]!.date <= end) inPeriod.push(sorted[i++]!);
    const before = new Map(current);
    const players = new Set([...before.keys(), ...inPeriod.map((b) => b.athleteId)]);
    for (const id of players) {
      const own = inPeriod.filter((b) => b.athleteId === id);
      const p = before.get(id) ?? fresh();
      const games = own.map((b) => {
        const o = (b.opponentId && before.get(b.opponentId)) || fresh();
        return { opponent: { rating: o.rating, rd: o.rd }, score: SCORE[b.outcome] };
      });
      const next = glicko2Update(p, games, st);
      const total = p.bouts + own.length;
      current.set(id, { ...next, bouts: total });
      out.push({ athleteId: id, periodEnd: end, ...next, bouts: total });
    }
  }
  return out;
}
