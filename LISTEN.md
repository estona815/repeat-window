# Repeat Window listening exercise

Open listen.html beside fixtures.js and seam.js. Start at a low device volume. No upload, microphone, account or persistence is required.

Each session compares the original Pulse + Pad loop with one selected cut. The 120-frame search trims 16 frames. A 3-frame search trims 3 frames. These are the unrestricted and timing-limited cases for this fixture. Neither uses the channel limit.

At 24 kHz the original loops every 19,200 frames. The edited version repeats every 19,184 or 19,197. At the sixtieth wrap that difference accumulates to 40 or 7.5 milliseconds. The editor reports 64 wraps instead, so its corresponding values are 42.67 and 8 milliseconds.

Each 3.2-second excerpt starts 100 milliseconds before a grid boundary at 0 or 48 seconds. The lead-in wraps around the source, as if the loop were already running. Both signals use the same 10 ms edge fades. A synthesized click, when enabled, stays fixed at 150 BPM. There is no level normalization or playback restart on the grid.

The two times and two click states form four conditions repeated twice in shuffled order. A and B swap roles randomly. X independently copies either reference. Complete all three clips before choosing. Replay is allowed. No feedback is shown until the end. With eight trials, a match count is descriptive. It measures neither preference nor general listening ability. The click can mask as well as reveal a difference.

This follow-up uses the project's existing synthetic audio. OpenAI Codex generated the implementation and automated checks. No human listening results are claimed.
