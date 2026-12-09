import { z } from 'zod';

/**
 * Shapes shared by the browser, the API and the server-side recompute for match analysis (P25). Court
 * geometry, thresholds and detector settings are reference data (`video.match_courts`,
 * `video.match_analysis`, `video.match_detection`), never constants in code.
 */

const num = z.number().finite();
const px = z.tuple([num, num]);

/** Technical ceiling on frames per clip; the configured `maxMinutes` is the operative limit. */
export const MATCH_MAX_FRAMES = 36_000;

export const courtDefinition = z.object({
  sport: z.string().min(1),
  name: z.string().min(1),
  nameHi: z.string().min(1),
  /** Extent across the court (x, metres) and along it (y, metres); the net or midline is at length / 2. */
  width: z.number().positive(),
  length: z.number().positive(),
  netHeight: z.number().min(0),
  projectile: z.enum(['ball', 'shuttle', 'none']),
  /** Whether the ball may bounce during play (bounces separate flights; volleys need no bounce). */
  bounces: z.boolean(),
  shotRules: z.enum(['racket', 'none']),
  playersPerSide: z.number().int().min(1).max(12),
  /** In/out area for landings, [x1, y1, x2, y2] in metres. */
  inBounds: z.tuple([num, num, num, num]),
  keypoints: z.record(z.string(), px),
  /** Keypoints offered for clicking, in order; any four or more of them place the court. */
  calibration: z.array(z.string()).min(4),
  /** Court markings for drawing, [x1, y1, x2, y2] in metres. */
  lines: z.array(z.tuple([num, num, num, num])),
  /** Colour filter for the ball detector; null means motion only. */
  ballColour: z
    .object({
      hueMin: z.number().min(0).max(360).optional(),
      hueMax: z.number().min(0).max(360).optional(),
      minSaturation: z.number().min(0).max(255).optional(),
      maxSaturation: z.number().min(0).max(255).optional(),
      minValue: z.number().min(0).max(255).optional(),
    })
    .nullable(),
});
export type CourtDefinition = z.infer<typeof courtDefinition>;
export const courtDefinitions = z.record(z.string(), courtDefinition);

export const matchSettings = z.object({
  minFps: z.number().positive(),
  maxMinutes: z.number().positive(),
  maxReprojectionPx: z.number().positive(),
  courtMarginM: z.number().min(0),
  players: z.object({
    smoothingS: z.number().min(0),
    maxGapS: z.number().min(0),
    maxSpeedMs: z.number().positive(),
    sprintSpeedMs: z.number().positive(),
    heatmapCellM: z.number().positive(),
    coverageMinDwellS: z.number().min(0),
    minTrackletS: z.number().min(0),
    linkMaxGapS: z.number().min(0),
    linkColourWeight: z.number().min(0),
    /** Players stand inside the court (grown by this margin) for at least this share of the time; */
    /** an umpire or a coach beside it does not, however long they are seen. */
    inCourtMarginM: z.number().min(0),
    minInCourtShare: z.number().min(0).max(1),
    /** Teams come from the side of the net each player keeps during the opening seconds. */
    teamWindowS: z.number().positive(),
  }),
  tracker: z.object({
    highScore: z.number().min(0).max(1),
    lowScore: z.number().min(0).max(1),
    matchIou: z.number().min(0).max(1),
    lowMatchIou: z.number().min(0).max(1),
    maxLostS: z.number().min(0),
    alpha: z.number().min(0).max(1),
    beta: z.number().min(0).max(1),
  }),
  ball: z.object({
    /** Distances are fractions of the image diagonal. */
    gate: z.number().positive(),
    /** A flight starts only on detections that move at least this far a frame. */
    startMinStep: z.number().min(0),
    maxMissS: z.number().min(0),
    maxGapS: z.number().min(0),
    outlier: z.number().positive(),
    /** In flight the on-screen velocity changes by less than this from one point to the next (fraction of the diagonal per frame). */
    flightMaxKick: z.number().positive(),
    /** This many sharp changes in a row are noise, not a hit, a bounce or a smash slowing down. */
    erraticRunPoints: z.number().int().min(2),
    /** A stretch needs this many points before it can be told from a chance line-up of blobs. */
    minFlightPoints: z.number().int().min(3),
    turnWindow: z.number().int().min(1),
    turnMinDeg: z.number().min(0).max(180),
    turnMinStep: z.number().min(0),
    /**
     * Smallest change of the ball's on-screen velocity across a turn. One flight's arc bends gently, even
     * where it seems to reverse at the top of a lob towards the camera; a hit or a bounce changes it at once.
     */
    turnMinKick: z.number().min(0),
    stopStep: z.number().min(0),
    stopS: z.number().min(0),
  }),
  flight: z.object({
    minPoints: z.number().int().min(3),
    maxRmsPx: z.number().positive(),
    priorPx: z.number().positive(),
    hitSigmaM: z.number().positive(),
    heightSigmaM: z.number().positive(),
    hitHeightM: z.number().min(0),
    overheadHeightM: z.number().min(0),
    /** Terminal velocity per projectile (m/s) for quadratic air drag; null for none. */
    terminalMs: z.record(z.string(), z.number().positive().nullable()),
  }),
  shots: z.object({
    hitReach: z.number().positive(),
    overheadMargin: z.number(),
    smashMinKmh: z.number().positive(),
    smashMinDownDeg: z.number().min(0),
    smash2dHeightsPerS: z.number().positive(),
  }),
  rallies: z.object({
    gapS: z.number().positive(),
    minShots: z.number().int().min(0),
    minS: z.number().min(0),
    /** A rally whose fitted last flight ends below this height is taken to have landed there. */
    landingMaxHeightM: z.number().min(0),
  }),
  findings: z.object({
    lowCoveragePct: z.number(),
    backhandSharePct: z.number(),
    longRallyShots: z.number(),
    shortRallyShots: z.number(),
    sprintSharePct: z.number(),
    lowTrackingPct: z.number(),
    lowBallPct: z.number(),
    /** Forehands and backhands a player needs before their backhand share is reported. */
    minSidedShots: z.number().int().min(0),
    /** Below this share of hits with a pose, shot types are flagged as uncertain. */
    minPosePct: z.number().min(0).max(100),
  }),
  /** How much tracked players, the ball and poses at contact count towards an analysis's confidence. */
  confidenceWeights: z.object({
    players: z.number().min(0),
    ball: z.number().min(0),
    pose: z.number().min(0),
  }),
});
export type MatchSettings = z.infer<typeof matchSettings>;

export const matchDetection = z.object({
  personModel: z.object({ modelUrl: z.string().min(1), version: z.string().min(1) }),
  personMinScore: z.number().min(0).max(1),
  analysisFps: z.number().positive(),
  /** People and poses are detected on every n-th analysed frame, the ball on every frame. */
  personEvery: z.number().int().positive(),
  maxPeoplePerFrame: z.number().int().positive(),
  poseCropPx: z.number().int().positive(),
  /** People are looked for on the court and this far above it (a player's height with a raised racket). */
  cropHeadroomM: z.number().min(0),
  ball: z.object({
    workWidthPx: z.number().int().positive(),
    diffThreshold: z.number().min(0).max(255),
    minAreaPx: z.number().min(0),
    maxAreaPx: z.number().positive(),
    maxCandidates: z.number().int().positive(),
  }),
});
export type MatchDetection = z.infer<typeof matchDetection>;

/** Six pose points per frame in pixels: nose, left and right shoulder, left and right wrist (x, y each). */
export const POSE_SUMMARY = {
  nose: 0,
  leftShoulder: 2,
  rightShoulder: 4,
  leftWrist: 6,
  rightWrist: 8,
} as const;
export type PoseSummary = readonly number[];

export const matchPlayerTrack = z.object({
  key: z.string().regex(/^P\d{1,2}$/),
  team: z.enum(['A', 'B']),
  hand: z.enum(['right', 'left']),
  /** First frame of `samples`. */
  start: z.number().int().min(0),
  /** Per frame from `start`: foot point and apparent body height in pixels, or null where lost. */
  samples: z.array(z.tuple([num, num, num]).nullable()).max(MATCH_MAX_FRAMES),
  /** Per frame from `start`: the pose summary (10 numbers) or null. */
  pose: z.array(z.array(num).length(10).nullable()).max(MATCH_MAX_FRAMES).optional(),
  /** Mean shirt colour (RGB), used only to keep identities apart. */
  colour: z.tuple([num, num, num]).optional(),
});
export type MatchPlayerTrack = z.infer<typeof matchPlayerTrack>;

export const matchObservations = z
  .object({
    /** Frames per second of the analysed frames (not necessarily the file's frame rate). */
    fps: z.number().positive().max(240),
    frameCount: z.number().int().min(10).max(MATCH_MAX_FRAMES),
    width: z.number().int().positive().max(8192),
    height: z.number().int().positive().max(8192),
    modelVersion: z.string().min(1).max(120),
    players: z.array(matchPlayerTrack).min(1).max(24),
    /** Ball or shuttle per frame in pixels; empty when the sport has none. */
    ball: z.array(px.nullable()).max(MATCH_MAX_FRAMES),
  })
  .refine((o) => o.ball.length === 0 || o.ball.length === o.frameCount, {
    path: ['ball'],
    message: 'Provide one ball entry per frame, or none',
  })
  .refine((o) => o.players.every((p) => p.start + p.samples.length <= o.frameCount), {
    path: ['players'],
    message: 'A player track runs past the last frame',
  })
  .refine((o) => o.players.every((p) => !p.pose || p.pose.length === p.samples.length), {
    path: ['players'],
    message: 'Provide one pose entry per sample',
  })
  .refine((o) => new Set(o.players.map((p) => p.key)).size === o.players.length, {
    path: ['players'],
    message: 'Player keys must be unique',
  });
export type MatchObservations = z.infer<typeof matchObservations>;

export const matchCalibrationInput = z.object({
  courtCode: z.string().min(1).max(60),
  /** Court keypoint id → clicked pixel. */
  points: z.record(z.string().min(1).max(40), px),
});
export type MatchCalibrationInput = z.infer<typeof matchCalibrationInput>;
