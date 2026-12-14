"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const { analyze } = require("./seam.js");

const ramp = [0, 0.25, 0.75, -0.5, -0.25, 0];

test("a nonzero step can complete a constant-slope seam perfectly", () => {
  const result = analyze([Float32Array.from(ramp)], 0, 6, 2);
  assert.deepEqual(result, {
    start: 0, originalEnd: 6, end: 5, shift: -1,
    original: { score: 0.0625, step: 0 },
    selected: { score: 0, step: 0.25 }
  });
});

test("zero search tolerance measures the original full-scale discontinuity", () => {
  const result = analyze([[1, -1, 1, -1]], 0, 4, 0);
  assert.equal(result.shift, 0);
  assert.deepEqual(result.original, { score: 1, step: 2 });
  assert.deepEqual(result.selected, result.original);
});

test("opposite-polarity stereo never cancels; a quiet channel cannot hide the worse one", () => {
  const stereo = analyze([ramp, ramp.map(value => -value)], 0, 6, 2);
  const single = analyze([ramp], 0, 6, 2);
  assert.deepEqual(stereo, single);
  assert.ok(stereo.original.score > 0);
  assert.equal(analyze([new Float32Array(6), ramp], 0, 6, 0).original.score, single.original.score);
});

test("search keeps the start and bounds, including the minimum four-frame loop", () => {
  assert.equal(analyze([[9, 9, 0, 0, 0, 0, 1]], 2, 7, 100).end, 6);
  const minimum = analyze([[99, ...ramp.slice(0, 4)]], 1, 5, Number.MAX_SAFE_INTEGER);
  assert.equal(minimum.start, 1);
  assert.equal(minimum.end, 5);
});

test("tied scores keep the original, then nearest, then earlier among equally near ends", () => {
  assert.equal(analyze([Array(10).fill(0)], 0, 7, 3).end, 7);
  assert.equal(analyze([[0, 0, 0, 0, 1, 1, 1, 0, 0]], 0, 7, 3).end, 9);
  assert.equal(analyze([[0, 0, 0, 0, 0, 1, 1, 0, 0]], 0, 7, 3).end, 5);
});

test("invalid frame ranges, channel geometry and non-finite seam data are rejected", () => {
  for (const args of [[[], 0, 4, 1], [[null], 0, 4, 1], [[ramp, [0]], 0, 4, 1],
    [[ramp], 0, 3, 1], [[ramp], -1, 4, 0], [[ramp], 0, 7, 0], [[ramp], 0, 4, -1],
    [[ramp], 0.5, 5, 0], [[ramp], 0, 4.5, 0], [[ramp], 0, 4, 0.5],
    [[[0, NaN, 0, 0]], 0, 4, 0], [[[0, 0, Infinity, 0]], 0, 4, 0]]) {
    assert.throws(() => analyze(...args));
  }
});

test("all candidate choices match independently ranked bilateral predictions", () => {
  let seed = 4291;
  function next() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed >>> 12;
  }
  for (let trial = 0; trial < 192; trial++) {
    const length = 8 + next() % 40;
    const channels = Array.from({ length: 1 + next() % 4 },
      () => Array.from({ length }, () => ((next() % 9) - 4) / 4));
    const start = next() % (length - 3);
    const end = start + 4 + next() % (length - start - 3);
    const radius = next() % (length + 2);
    const candidates = [];
    for (let e = start + 4; e <= length; e++) {
      if (Math.abs(e - end) > radius) continue;
      const errors = [];
      const steps = [];
      for (const channel of channels) {
        const p = channel[e - 2], q = channel[e - 1];
        const a = channel[start], b = channel[start + 1];
        errors.push(Math.abs(a - (2 * q - p)), Math.abs(q - (2 * a - b)),
          Math.abs((q - p) - (b - a)));
        steps.push(Math.abs(a - q));
      }
      candidates.push({ e, score: Math.max(...errors) / 4, step: Math.max(...steps) });
    }
    candidates.sort((x, y) => x.score - y.score || Math.abs(x.e - end) - Math.abs(y.e - end) || x.e - y.e);
    const best = candidates[0];
    const result = analyze(channels, start, end, radius);
    assert.equal(result.end, best.e);
    assert.deepEqual(result.selected, { score: best.score, step: best.step });
  }
});

test("the same script exposes the browser API without a Node module", () => {
  const context = { window: {} };
  vm.runInNewContext(fs.readFileSync(require.resolve("./seam.js"), "utf8"), context);
  assert.equal(context.window.RepeatSeam.analyze([ramp], 0, 6, 2).end, 5);
});
