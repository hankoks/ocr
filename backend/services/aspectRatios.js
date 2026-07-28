/**
 * aspectRatios.js
 *
 * Riverflow only emits canvases in a fixed set of named aspect ratios. It does
 * not reject other values — it accepts them and quantizes silently. Measured
 * 2026-07-29: a 400x578 template sent as its exact ratio "200:289" came back
 * 832x1248, i.e. exactly 2:3.
 *
 * That makes the bucket list a LAYOUT concern, not just an API detail: the only
 * way to keep slot coordinates exact is to build a template whose ratio already
 * IS one of the buckets. Both templateEngine (which pads the canvas to a bucket)
 * and openRouterService (which sends the matching aspect_ratio) read from here so
 * the two can never disagree.
 */

/** Ratios image providers conventionally accept as named buckets. */
export const SUPPORTED_ASPECT_RATIOS = [
  [1, 1], [2, 3], [3, 2], [3, 4], [4, 3], [4, 5], [5, 4], [9, 16], [16, 9], [21, 9],
];

function gcd(a, b) {
  while (b) [a, b] = [b, a % b];
  return a;
}

/** The exact ratio, reduced — e.g. 457x2591 → "457:2591". Diagnostics only. */
export function exactAspectRatio(w, h) {
  const g = gcd(Math.round(w), Math.round(h)) || 1;
  return `${Math.round(w) / g}:${Math.round(h) / g}`;
}

/**
 * Closest named bucket to w/h. Scored in log space so 2:1 and 1:2 come out
 * equally far off, matching how planGrid scores candidate template shapes.
 */
export function nearestSupportedRatio(w, h) {
  const target = w / h;
  let best = null;
  for (const [rw, rh] of SUPPORTED_ASPECT_RATIOS) {
    const score = Math.abs(Math.log((rw / rh) / target));
    if (!best || score < best.score) best = { score, label: `${rw}:${rh}` };
  }
  return best.label;
}

/** How far w/h sits from the bucket it will be snapped to, as a fraction. */
export function bucketDrift(w, h) {
  const [bw, bh] = nearestSupportedRatio(w, h).split(':').map(Number);
  return Math.abs((bw / bh) / (w / h) - 1);
}

/**
 * Grow w x h to the smallest canvas that is EXACTLY the nearest bucket ratio.
 *
 * Scaling to an integer multiple of the bucket (rather than solving for one
 * dimension and rounding) is what makes the result exact — rounding leaves a
 * fraction of a percent of drift, which is enough to reintroduce the rescale
 * path in sliceTemplate.
 *
 * Only ever grows, never crops: the extra area is transparent padding, so no
 * slot can be clipped.
 *
 * @returns {{ width, height, ratio, padX, padY }}
 */
export function fitToBucket(w, h) {
  const ratio    = nearestSupportedRatio(w, h);
  const [bw, bh] = ratio.split(':').map(Number);
  const k        = Math.max(Math.ceil(w / bw), Math.ceil(h / bh));
  const width    = bw * k;
  const height   = bh * k;
  return { width, height, ratio, padX: width - w, padY: height - h };
}
