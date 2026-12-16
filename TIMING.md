# Does the playback waveform actually move?

Run `python3 -m pip install playwright` and `python3 -m playwright install chromium webkit` in a fresh virtual environment, then run `python3 timing.py` from the extracted directory. The test opens the local app with a new browser for every case. It replaces the audio context with a two-channel offline context before the app loads, and makes resume a no-op. The app still creates its own buffer and gain envelope when the test clicks Play. No speakers or input files are needed.

For Pulse + Pad, the original period is 800 ms. Look for the waveform again after 64 periods (51.2 seconds). Start 20 ms into the first cycle to avoid the gain ramp. Match 80 ms of each channel, sampling every fourth output frame and trying every offset within 60 ms either side of the target. The best offset minimizes the sum of squared differences. Recheck the chosen offset using every frame. The expected trim enters the assertion only after measurement.

| Output rate | Original | Selected | Selected with limit |
|---|---:|---:|---:|
| 44,100 Hz | 0 | −1,882 frames (−42.676 ms) | 0 |
| 48,000 Hz | 0 | −2,048 frames (−42.667 ms) | 0 |

Chromium 148 and WebKit 26.4 agreed on both channels. The test allows one output frame of difference and a residual RMS below 2% of reference RMS. The loop length predicts −42.667 ms. The nearest output frame depends on the output rate. This measures synthetic browser output, not hardware latency, listener preference or grid-synchronized playback. The channel limit happens to restore the original duration on this example. Only zero tolerance guarantees an unchanged duration across inputs.

Codex implemented and ran this test.
