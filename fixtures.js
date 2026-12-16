/* Original procedural audio. No microphone, media files or random inputs. */
(function (root) {
  "use strict";

  const sampleRate = 24000;
  const tau = 2 * Math.PI;

  function render(name, frames, start, end, radiusMs, sample) {
    const channels = [new Float32Array(frames), new Float32Array(frames)];
    for (let i = 0; i < frames; i++) {
      channels[0][i] = sample(i, 0);
      channels[1][i] = sample(i, 1);
    }
    return { name, channels, sampleRate, start, end, radiusMs };
  }

  function pad(i, side) {
    const t = i / sampleRate;
    const softEdge = Math.min(1, i / 720, (24575 - i) / 720);
    const position = side ? 0.14 : -0.09;
    const shimmer = 0.065 * Math.sin(tau * 3.125 * t);
    return softEdge * (
      0.36 * Math.cos(tau * 125 * t + position + shimmer) +
      0.16 * Math.cos(tau * 187.5 * t - position * 2) +
      0.07 * Math.cos(tau * 250 * t + position) +
      0.05 * Math.cos(tau * 375 * t + shimmer)
    );
  }

  function pulse(i, side) {
    const t = (i % 9600) / sampleRate; // A 400 ms beat.
    const kick = t < 0.24
      ? 0.57 * Math.exp(-27 * t) * Math.sin(tau * (50 * t + 2.8 * (1 - Math.exp(-32 * t))))
      : 0;
    const delay = side ? 0.003 : 0;
    const tickTime = t - 0.2 - delay;
    let tick = 0;
    if (tickTime >= 0 && tickTime < 0.065) {
      const attack = Math.min(1, tickTime / 0.0015);
      tick = attack * Math.exp(-80 * tickTime) *
        (0.11 * Math.sin(tau * 2087 * tickTime) + 0.07 * Math.sin(tau * 3299 * tickTime));
    }
    return kick * (side ? 0.94 : 1) + tick;
  }

  function make(id) {
    if (id === "pad") return render("Glass Pad", 24576, 4608, 20064, 5, pad);
    if (id === "pulse") return render("Clock Pulse", 38400, 9600, 28800, 0, pulse);
    if (id === "mix" || id === "swap") {
      const trade = id === "swap";
      const pulse = make("pulse"), pad = make("pad");
      const channels = pulse.channels.map((c,k) => Float32Array.from(
        c.subarray(7200,29280), (x,i) => x + (trade ? 0.20 : 0.10) * pad.channels[k][i+2208]));
      return {name:trade ? "Stereo trade-off" : "Pulse + Pad", channels, sampleRate, start:2400, end:trade ? 21602 : 21600, radiusMs:5};
    }
    throw new RangeError("Unknown audio example: " + id);
  }

  root.RepeatFixtures = { make };
  if (typeof module === "object" && module.exports) module.exports = root.RepeatFixtures;
})(typeof window === "undefined" ? globalThis : window);
