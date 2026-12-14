(function () {
  "use strict";

  function sample(channel, index) {
    const value = channel[index];
    if (!Number.isFinite(value)) {
      throw new RangeError("The seam contains a non-finite audio sample.");
    }
    return value;
  }

  // For adjacent normalized PCM samples p,q | a,b the three slopes are
  // q-p, a-q and b-a. The first and last predict the bridge from each side.
  // The range of the three is the worst of both prediction errors and the
  // mismatch between the outer slopes. Dividing by 4 puts full-scale PCM
  // [-1,1] on a 0..1 score. Over-range float PCM is measured without clipping.
  // Use the worst channel, so opposite stereo polarities cannot cancel.
  function measure(channels, starts, end) {
    let score = 0;
    let step = 0;
    for (let i = 0; i < channels.length; i++) {
      const last = sample(channels[i], end - 1);
      const incoming = last - sample(channels[i], end - 2);
      const bridge = starts[i].first - last;
      const outgoing = starts[i].slope;
      const spread = Math.max(incoming, bridge, outgoing) - Math.min(incoming, bridge, outgoing);
      score = Math.max(score, spread / 4);
      step = Math.max(step, Math.abs(bridge));
    }
    return { score, step };
  }

  // [start,end) is in sample frames. Search only the end; lower score wins.
  // Equal scores keep the nearest end, then the earlier of equally near ends.
  function analyze(channels, start, end, radius, limitStep = false) {
    if (!Array.isArray(channels) || channels.length === 0) {
      throw new TypeError("Provide at least one PCM channel.");
    }
    const length = channels[0]?.length;
    for (const channel of channels) {
      if ((!Array.isArray(channel) && !ArrayBuffer.isView(channel)) ||
          !Number.isSafeInteger(channel.length) || channel.length !== length) {
        throw new TypeError("PCM channels must be arrays of equal length.");
      }
    }
    if (![start, end, radius].every(Number.isSafeInteger) ||
        start < 0 || end > length || end - start < 4 || radius < 0) {
      throw new RangeError("Use whole frames, a loop of at least four frames and a nonnegative radius.");
    }

    const starts = channels.map(channel => {
      const first = sample(channel, start);
      return { first, slope: sample(channel, start + 1) - first };
    });
    const original = measure(channels, starts, end);
    const limits = channels.map((c,i) => Math.abs(starts[i].first - c[end-1]));
    let selected = original;
    let bestEnd = end;
    const firstEnd = Math.max(start + 4, end - radius);
    const lastEnd = Math.min(length, end + radius);
    for (let candidate = firstEnd; candidate <= lastEnd; candidate++) {
      if (candidate === end) continue;
      const metrics = measure(channels, starts, candidate);
      if (limitStep && channels.some((c,i) =>
          Math.abs(starts[i].first - c[candidate-1]) > limits[i])) continue;
      if (metrics.score < selected.score ||
          (metrics.score === selected.score && Math.abs(candidate - end) < Math.abs(bestEnd - end))) {
        bestEnd = candidate;
        selected = metrics;
      }
    }
    return { start, originalEnd: end, end: bestEnd, shift: bestEnd - end, original, selected };
  }

  const api = { analyze };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof window !== "undefined") window.RepeatSeam = api;
}());
