/**
 * Anatomical front/back figure geometry, drawn as flat 2D muscle shapes.
 * Each figure is 200 wide x 440 tall. Shapes are drawn for the viewer's left
 * half and mirrored across x = 100. `region` matches ids in data/seed.json;
 * shapes without a region are decorative muscle (kind 'deco') or tendon.
 */
export interface Shape { region?: string; kind: 'muscle' | 'deco' | 'tendon' | 'bone'; d: string }

// Left half outline as cubic segments [c1x, c1y, c2x, c2y, x, y], starting at the top of the head.
const OUTLINE_START: [number, number] = [100, 10];
const OUTLINE: number[][] = [
  [90, 10, 84, 18, 84, 30],      // skull
  [84, 40, 87, 47, 92, 51],      // jaw
  [92, 54, 91, 57, 91, 60],      // neck
  [84, 66, 70, 70, 62, 72],      // trapezius slope
  [50, 74, 42, 82, 42, 96],      // shoulder
  [41, 110, 40, 130, 38, 150],   // upper arm, outer
  [36, 162, 33, 176, 30, 196],   // forearm, outer
  [28, 212, 26, 222, 24, 232],   // wrist
  [20, 242, 18, 256, 21, 268],   // hand, outer
  [24, 278, 32, 280, 35, 272],   // fingertips
  [38, 262, 39, 248, 38, 236],   // hand, inner
  [42, 222, 48, 206, 52, 192],   // forearm, inner
  [56, 180, 59, 168, 58, 158],   // elbow, inner
  [60, 140, 62, 120, 64, 104],   // upper arm, inner (armpit)
  [66, 120, 67, 140, 69, 160],   // torso side
  [71, 175, 72, 186, 70, 198],   // waist
  [66, 210, 63, 222, 62, 236],   // hip
  [60, 256, 60, 284, 64, 306],   // thigh, outer
  [66, 320, 66, 330, 66, 340],   // knee, outer
  [64, 356, 66, 380, 72, 400],   // calf, outer
  [72, 408, 66, 420, 68, 426],   // ankle and foot, outer
  [74, 431, 86, 431, 88, 424],   // foot
  [88, 414, 86, 406, 86, 400],   // ankle, inner
  [90, 380, 94, 356, 90, 336],   // calf, inner
  [90, 320, 92, 300, 94, 284],   // thigh, inner
  [96, 268, 98, 254, 100, 244]   // crotch
];

/** Full-body outline: the left half followed by its mirror image, as one closed path. */
export function silhouettePath(): string {
  const f = (n: number) => Math.round(n * 100) / 100;
  let d = `M${OUTLINE_START[0]} ${OUTLINE_START[1]}`;
  for (const s of OUTLINE) d += ` C${s[0]} ${s[1]} ${s[2]} ${s[3]} ${s[4]} ${s[5]}`;
  const pts: [number, number][] = [OUTLINE_START, ...OUTLINE.map(s => [s[4], s[5]] as [number, number])];
  for (let i = OUTLINE.length - 1; i >= 0; i--) {
    const s = OUTLINE[i];
    const [x, y] = pts[i];
    d += ` C${f(200 - s[2])} ${s[3]} ${f(200 - s[0])} ${s[1]} ${f(200 - x)} ${y}`;
  }
  return d + ' Z';
}

const m = (region: string, d: string): Shape => ({ region, kind: 'muscle', d });
const deco = (d: string): Shape => ({ kind: 'deco', d });
const tendon = (d: string): Shape => ({ kind: 'tendon', d });
const bone = (d: string): Shape => ({ kind: 'bone', d });

// Head, hands and feet are drawn pale, like an anatomy chart.
const HEAD = bone('M100 11 C90.5 11 85 18.5 85 30 C85 39.5 88 46.5 92.5 50.5 C95 52.5 97.5 53.5 100 53.5 Z');
const EAR = bone('M85.6 27.5 C83 27.5 82.4 31 82.9 34 C83.4 37.2 85 38.8 86.6 38.2 Z');
const HAND = bone('M24.5 233 C20.5 242.5 18.8 255.5 21.6 267.4 C24.4 276.6 31.6 278.6 34.3 271.4 C37.2 261.8 38.2 248.4 37.4 236.4 Z');
const FOOT = bone('M72 405 C71.2 412 66.8 419.6 68.6 425.2 C74.4 430 85.6 430 87.3 423.6 C87.4 414.6 86.6 409 86.4 405 Z');

export const FRONT: Shape[] = [
  HEAD, EAR, HAND, FOOT,
  deco('M92.5 49 C93 55 92 60 91 62 C93.5 64.5 96.5 67.5 99 71 L99 52 Z'),
  // neck and shoulders
  deco('M91 50 C92 57 95 64 98 70 L95 71 C92 65 90 58 89 52 Z'),
  m('traps_upper', 'M91 57 C86 63 76 68 64 71 L72 75 C80 72 88 70 94 67 C93 63 92 60 91 57 Z'),
  // chest
  m('chest_upper', 'M99 76 C90 75 80 75 72 77 C69 82 66 89 64 96 C72 93 86 90 99 90 Z'),
  m('chest_mid', 'M99 91.5 C86 91.5 73 93.5 64 97.5 C64 101 65 105 66 108 C76 109 88 111 99 112.5 Z'),
  m('chest_lower', 'M99 114 C88 112.5 76 110.5 66 109.5 C69 116 75 122 83 124.9 C89 127 95 128 99 128 Z'),
  // core
  deco('M66 116 L76 121 L74 124.9 L66 123 Z'),
  deco('M67 126 L77 131 L75 135 L67 133 Z'),
  deco('M68 136 L77 141 L75 145 L68 143 Z'),
  m('obliques', 'M86 132 L87 184 C88 200 90 214 95 230 C86 230 76 229 68 226 C66 218 67 208 69 200 C70 184 70 168 70 150 C72 142 78 136 86 132 Z'),
  m('abs', 'M99 131 L89 131 C87.5 136 87.5 141 88.5 146 L99 146 Z'),
  m('abs', 'M99 148.5 L88.5 148.5 C87.5 154 87.5 159 88.5 164 L99 164 Z'),
  m('abs', 'M99 166.5 L88.5 166.5 C87.5 172 87.5 177 88.5 182 L99 182 Z'),
  m('abs', 'M99 184.5 L88.5 184.5 C88.5 198 91 212 99 228 Z'),
  // upper arm
  m('triceps_lateral', 'M45.5 110 C43 118 41.6 126 41.6 134 C42.6 133 43.4 132 44.2 131 C44.2 124 44.8 117 46.6 111 Z'),
  m('brachialis', 'M44 132 C42 140 41 148 42 156 L47 158 C45 152 44 144 44 136 Z'),
  m('biceps_long', 'M52 106 C47 112 44 124 44 136 C44 146 47 153 50 157 L52 157 C51 144 51 126 53 110 Z'),
  m('biceps_short', 'M53 106 C51 126 51 144 52 157 L55 157 C58 150 60 140 60 128 C60 118 58 110 53 106 Z'),
  // deltoids sit over the top of the biceps and the outer edge of the chest
  m('delt_side', 'M63 72 C53 73 46 80 44 92 C43 102 46 112 50 120 C51 108 53 96 56 86 C58 80 60 76 63 72 Z'),
  m('delt_front', 'M63 72 C60 76 58 80 56 86 C53 96 51 108 50 120 C55 112 60 102 63 94 C65 86 68 80 72 76 C69 73 66 72 63 72 Z'),
  // forearm
  m('brachialis', 'M43 146 C38 154 35 164 34 176 C33 192 30 210 27 226 L31 227 C34 212 38 196 41 184 C44 172 46 160 47 150 Z'),
  m('forearm_flexors', 'M47 158 C44 172 41 188 37 204 C35 214 33 222 31 228 L37 230 C40 220 45 206 49 194 C53 182 56 172 57 162 C54 158 50 157 47 158 Z'),
  tendon('M26.5 228 C30 229.6 34 230.8 38 231.2 L37.6 235.4 C33.6 235 29.4 233.8 25.4 232.2 Z'),
  // thigh
  deco('M69 229 C79 230.5 88 231.5 95 232 L97.5 236.5 C93 241 89 247 86 257 C84 248 81 240 77 233 C74.5 231 72 230 69 229 Z'),
  m('hip_adductors', 'M97 236 C92 241 88 249 86 259 C85 270 86 282 89 293 C92 279 95 263 99 245 Z'),
  m('quads', 'M65 232 C61 248 60 268 61 288 C62 302 66 312 70 318 L74 315 C71 304 69 290 69 272 C69 256 70 244 72 234 Z'),
  m('quads', 'M73 232 C70 248 70 270 72 290 C74 302 76 310 79 314 C82 304 84 290 84 272 C84 256 81 242 77 232 Z'),
  m('quads', 'M85 282 C89 291 91 302 90 312 C88 318 84 320 80 316 C80 306 81 294 85 282 Z'),
  deco('M72 224 C77 242 83 262 87 288 C88 300 89 310 90 320 L93 318 C92 302 90 284 86 264 C82 246 78 232 76 224 Z'),
  deco('M66 222 C64 230 63 240 64 248 L68 244 C69 236 70 230 70 224 Z'),
  // knee
  tendon('M80 319.5 C83.4 319.5 85.4 323 85.4 327 C85.4 331.2 83.2 334.5 80 334.5 C76.8 334.5 74.6 331.2 74.6 327 C74.6 323 76.6 319.5 80 319.5 Z'),
  // lower leg
  deco('M68 338 C65 352 65 370 70 394 L73 394 C70 372 70 352 72 338 Z'),
  deco('M73 337 C71 352 71 370 75 394 L79 394 C78 372 79 352 79 338 Z'),
  m('gastrocnemius', 'M84 334 C90 343 92 356 90 372 C88 378 86 380 83 378 C83 362 82 346 84 334 Z'),
  m('soleus', 'M83 380 C87 384 88 391 86 398 L82 398 C82 391 82 385 83 380 Z'),
  tendon('M71.6 399 C76.6 400.4 82.4 400.4 86.6 399 L86.6 404 C82.4 405.2 76.6 405.2 72 404 Z')
];

export const BACK: Shape[] = [
  HEAD, EAR, HAND, FOOT,
  // back of the trunk; lats go under the trapezius
  m('lats', 'M66 116 C64 130 66 150 69 168 C71 180 76 190 84 198 C89 194 93 186 95 178 L96 160 C94 150 92 142 90 134 C84 128 76 126 70 124 Z'),
  m('spinal_erectors', 'M98.5 150 C95 160 92 174 91 190 C90 206 92 216 96 226 L98.5 226 Z'),
  m('traps_upper', 'M99 44 C97 54 93 61 86 66 C78 70 70 72 62 74 C68 78 76 81 84 83 L99 85 Z'),
  m('traps_mid', 'M99 86 L84 84.5 C78 84.5 74 85.5 70 87 C75 90 80 94 84 99 L99 99 Z'),
  m('traps_mid', 'M99 124 L89 122.5 C91 133 94.5 145 99 158 Z'),
  m('rhomboids', 'M99 100.5 L84.5 100.5 C85 108 87 115 88.6 121 L99 122.5 Z'),
  deco('M69 88 C75 90 80 94 83 100 C84.2 108 85.6 114 87 120 C82 121.6 78 121 75 119 C71 113 68 104 67 95 Z'),
  deco('M65.6 106 C69 113 72.6 118.6 76 121.6 C80 122.8 84 123.4 88 123.6 L88.8 127.6 C83 128 76 127.8 70 126 C67 121 65.6 114 65 108 Z'),
  m('obliques', 'M69 176 C70 186 74 194 84 199 L90 206 C88 212 86 216 84 218 C78 214 73 212 69 210 C67 200 67.5 188 69 176 Z'),
  // shoulders
  m('delt_side', 'M62 74 C53 75 46 81 44 92 C43 102 46 112 50 120 C51 110 53 98 55 88 C57 82 59 78 62 74 Z'),
  m('delt_rear', 'M62 74 C59 78 57 82 55 88 C53 98 51 110 50 120 C55 112 59 102 62 94 C65 88 68 84 71 82 C68 78 65 76 62 74 Z'),
  // upper arm
  m('triceps_lateral', 'M52 104 C46 112 43 124 43 136 C43 144 45 148 48 151 C50 138 52 124 55 108 Z'),
  m('triceps_long', 'M57 102 C61 112 62 126 60 140 C58 146 56 150 54 152 C52 140 53 124 55 108 Z'),
  m('triceps_medial', 'M47 150 C50 152 53 153 56 152 C56 157 54 161 51 161 C48 161 46 156 47 150 Z'),
  // forearm
  m('brachialis', 'M42 156 C37 164 34 176 33 190 L36 190 C38 178 40 168 44 160 Z'),
  m('forearm_extensors', 'M43 162 C39 174 36 190 33 206 C31 216 29 224 28 228 L37 230 C41 216 46 200 50 186 C53 176 55 168 55 162 C51 160 47 160 43 162 Z'),
  tendon('M27 227 L38 231 L37 236 L25 232 Z'),
  // hips and thigh
  m('glute_med', 'M70 208 C66 214 64 222 64 230 C70 226 78 222 87 220 C85 214 80 210 74 208 Z'),
  m('glutes', 'M99 214 C90 214 80 219 70 228 C65 238 65 250 69 260 C78 266 90 266 99 260 Z'),
  tendon('M65 252 C63 272 63 294 67 318 L70 318 C67 296 66 274 67 254 Z'),
  m('hamstrings', 'M70 264 C67 280 67 298 71 316 L78 318 C78 302 80 284 82 268 Z'),
  m('hamstrings', 'M84 268 C82 286 80 302 80 318 L87 320 C90 302 92 286 92 268 Z'),
  m('hip_adductors', 'M94 264 C92 278 91 292 90 306 C93 298 96 282 98 266 Z'),
  // lower leg
  m('soleus', 'M67 360 C67 375 70 388 75 396 L78 390 C75 382 72 374 70 366 Z'),
  m('soleus', 'M91 362 C91 376 88 388 84 396 L82 390 C85 382 87 372 89 366 Z'),
  m('gastrocnemius', 'M69 330 C65 340 65 356 69 368 C72 374 77 375 80 371 C80 356 78 342 75 330 Z'),
  m('gastrocnemius', 'M81 330 C83 342 82 356 81 371 C85 375 90 371 92 362 C94 350 92 338 87 330 Z'),
  tendon('M77 376 L83 376 L82 404 L78 404 Z')
];
