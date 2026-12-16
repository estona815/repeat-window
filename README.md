# Repeat Window

A sampler loop can begin and end at the intended musical positions and still click each time it repeats. Repeat Window keeps the start marker fixed and searches for a smoother end within a time allowance you choose. The two players let you audition that trade-off on the same dry audio. The absolute end frame shown on screen is the first sample **excluded** from the loop.

Open `index.html` directly in a current browser with Web Audio. Everything runs locally. A static web server also works. The built-in clips are synthesized in JavaScript. Select **Try a blind comparison** to stop the preview and open the [listening exercise](listen.html) in a new tab. It uses the built-in Pulse + Pad example, even if you opened your own WAV. Close that tab to return to your settings. See [the listening protocol](LISTEN.md).

## Try the examples with the jump limit off

- In **Glass Pad**, play the original, let it wrap several times, then play the selected end. The start is at 192 ms. With ±5 ms allowed, the tool moves the end from frame 20,064 to 19,970, about 3.917 ms earlier. The largest channel jump drops from 102.183% to 0.024% of full scale. A jump can exceed 100% when the signal crosses from positive to negative.
- In **Clock Pulse**, let the two beats repeat. At 150 bpm the window lasts 800 ms. The 0 ms tolerance preserves that exact length. Increase the allowance to explore what the numerical score would favor if timing could change.
- Open a local mono or stereo WAV to try your own markers. Choose an uncompressed PCM WAV (8, 16, 24 or 32 bit) or a 32-bit float WAV at 8–96 kHz, up to 60 seconds and 48 MiB. The decoder preserves the original sample rate and finite Float32 samples, including values above 0 dBFS. NaN and infinity are rejected. Seam scores and full-scale percentages use the original samples. For over-range clips, both previews and both waveform panels use the same scale based on the peak across the entire file and both channels, even when that peak is outside the chosen loop. The panels show their shared vertical scale in full-scale units. Set a start, end and tolerance, then copy the selected exclusive end into your editor. The original file stays on your device.

## Reopen a saved loop without trimming it again

Open WAV starts with up to 500 ms and a ±5 ms search. To keep the entire recording, choose **Use entire WAV · 0 ms tolerance** before saving. This sets the start to zero and the end to the exact file length. The sampler gets one dry pass. The editor does not retain metadata or loop tags.

Run `python3 -B roundtrip.py` with Python 3.9+, Playwright, Chromium and WebKit. It downloads the three Pulse + Pad selections locally, checks the timing and waveform changes from the saved samples, then imports each file and compares the second export with the first. All examples are synthetic. This does not test a hardware sampler or listener preference.

## What the numbers measure

For each channel, take the last two samples before the end and the first two after the wrap. There are three sample-to-sample changes across these four values. **Seam error** is the range of those changes divided by four, expressed as a percentage. **Raw jump** is the absolute change from the last sample to the first, expressed as a percentage of full scale. Both readings use the worst channel. The search minimizes seam error, keeps the nearest end on ties and keeps the earlier end if two tied candidates are equally far from the requested end. The search respects file boundaries and a minimum four-frame loop.

Waveforms show the last and first few milliseconds of each loop with a shared vertical scale. In stereo, the upper trace is the left channel and the lower is the right. At playback each source repeats the exact displayed interval at its native sample rate. The volume fades at transport start and stop only. Perceived smoothness also depends on changes in timbre, level, musical phrasing and rhythm over longer intervals. Use the listening comparison to choose a marker.

## Implementation and verification

Plain JavaScript and the browser Web Audio API handle playback and drawing. The three demonstrations use original deterministic stereo synthesis. The fixtures, WAV decoder and numerical seam search run independently of the interface. Run `node --test seam.test.js` to check the search, including opposite-polarity channels, exact timing and exhaustive candidate comparisons. No third-party runtime libraries are required.

### Reproduce the two choices and a failure case

The prototype works directly from this eight-file folder. For the eight bundled numerical tests, use Node.js 18 or later in the extracted folder.

```sh
node --test seam.test.js
```

For a reproducible comparison without listening, run the next command in a POSIX shell with Node.js. It uses only the bundled generators and search code.

```sh
node - <<'JS'
const {make} = require('./fixtures.js');
const {analyze} = require('./seam.js');
const pad = make('pad'), pulse = make('pulse');
const mix = pulse.channels.map((ch,c) => Float32Array.from(
  ch.subarray(7200,29280), (x,i) => x + 0.10 * pad.channels[c][i+2208]));
function report(name, channels, start, end, radius) {
  const r = analyze(channels,start,end,radius);
  const pct = x => (100*x).toFixed(3);
  console.log(name, r.end, r.shift,
    pct(r.original.score), pct(r.selected.score),
    pct(r.original.step), pct(r.selected.step));
}
report('pad',pad.channels,pad.start,pad.end,120);
report('pulse',pulse.channels,pulse.start,pulse.end,0);
report('mix',mix,2400,21600,120);
JS
```

Expected output, in order of name, exclusive end frame, shift in frames, original and selected seam error (%), original and selected raw jump (% of full scale).

```text
pad 19970 -94 25.552 0.012 102.183 0.024
pulse 28800 0 0.520 0.520 0.000 0.000
mix 21584 -16 0.525 0.467 0.039 1.898
```

Select **Pulse + Pad** to replay the mixed example in the browser. Enable the jump limit to exclude ends that increase the raw jump in any individual channel. The original end always qualifies. This setting persists across clips until unchecked. The timing readout assumes 64 uninterrupted repeats. It combines a pulse with a pad at 0.10 gain. The score improves but the jump grows. At 24,000 frames per second, losing 16 frames per repeat advances a free-running sequence by 42.67 ms over 64 repeats. A sequencer that retriggers on its grid behaves differently. Keep a zero tolerance if you need the original duration. These numbers do not establish a listening preference.

Codex developed the prototype, generated the demonstration audio and performed the implementation checks. No personal recordings or third-party samples are bundled.

## Channel limit experiment

Run `node sweep.js` with Node.js. The test varies the original end from 21,540 to 21,660 frames inclusive, at pad gains 0.05, 0.10, 0.20 and 0.40. Each scan considers 241 ends with a fixed start at frame 2,400. The reference ranks all ends by pairwise slope differences. Counts describe this fixture set only.

Expected output

```json
{"cases":484,"unlimitedIncrease":64,"hiddenInMaximum":2,"limitedIncrease":0,"limitedImprovement":418}
```
