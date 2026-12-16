/* Repeat Window. Compare two dry loops from the same unchanged sample buffer. */
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const originalButton = $("original-play"), selectedButton = $("selected-play");
  let source, solution, imported, audio, playing, version = 0, fileVersion = 0;
  let reading = null;
  let previewScale = 1;
  const samplesToMs = frames => frames * 1000 / source.sampleRate;
  const duration = frames => samplesToMs(frames).toFixed(3) + " ms";
  const pct = n => (100 * n).toFixed(3) + "%";
  const markers = [originalButton, selectedButton];
  function playbackState(active, message) {
    for (const button of markers) {
      button.setAttribute("aria-pressed", String(active === button));
      button.classList.toggle("is-playing", active === button);
    }
    $("stop").disabled = !active;
    $("play-state").textContent = message;
  }
  function halt(message = "Stopped") {
    version++;
    if (playing) {
      const {node, gain} = playing;
      const now = audio.currentTime;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setTargetAtTime(0, now, 0.003);
      node.stop(now + 0.02);
      playing = null;
    }
    playbackState(null, message);
  }
  async function play(which) {
    if (reading || !solution) return;
    halt();
    const ticket = version;
    const result = solution, clip = source;
    const end = which === originalButton ? result.originalEnd : result.end;
    try {
      audio ||= new (window.AudioContext || window.webkitAudioContext)();
      await audio.resume();
      if (version !== ticket) return;
      const frameCount = end - result.start;
      const buffer = audio.createBuffer(clip.channels.length, frameCount, clip.sampleRate);
      clip.channels.forEach((channel, i) => {
        const frames = channel.subarray(result.start, end);
        buffer.copyToChannel(previewScale === 1 ? frames : frames.map(sample => sample / previewScale), i);
      });
      const node = audio.createBufferSource(), gain = audio.createGain();
      node.buffer = buffer;
      node.loop = true;
      node.connect(gain).connect(audio.destination);
      // This fade covers transport start/stop only; every internal wrap is dry.
      const now = audio.currentTime;
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(0.45, now + 0.012);
      node.onended = () => {
        node.disconnect(); gain.disconnect();
        if (playing?.node === node) { playing = null; playbackState(null, "Stopped"); }
      };
      playing = {node, gain};
      node.start(now);
      playbackState(which, which === originalButton ? "Playing original loop" : "Playing selected loop");
    } catch (error) {
      if (version === ticket) halt("Playback unavailable. " + error.message);
    }
  }
  function draw(canvas, end, color) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const scale = Math.min(window.devicePixelRatio || 1, 3);
    canvas.width = Math.round(rect.width * scale); canvas.height = Math.round(rect.height * scale);
    const ctx = canvas.getContext("2d"), w = rect.width, h = rect.height;
    ctx.scale(canvas.width / w, canvas.height / h);
    ctx.fillStyle = "#112b30"; ctx.fillRect(0,0,w,h);
    if (!solution) return;
    const mid = w / 2;
    const span = Math.min(Math.round(source.sampleRate * 0.003), Math.floor((end - solution.start) / 2));
    const ch = source.channels.length;
    const slot = (h - 18) / ch;
    const sampleAt = (data, i) => data[i < 0 ? end + i : solution.start + i];
    function trace(stroke, points, width = 1) {
      ctx.beginPath(); ctx.strokeStyle = stroke; ctx.lineWidth = width;
      points.forEach(([x,y], i) => i ? ctx.lineTo(x,y) : ctx.moveTo(x,y)); ctx.stroke();
    }
    for (let i = 1; i < 8; i++) trace("#264449", [[w*i/8, 0],[w*i/8, h]]);
    source.channels.forEach((data, i) => {
      const center = 7 + slot*(i+0.5);
      trace("#3b595e", [[0,center],[w,center]]);
      const points = [];
      for (let j = -span; j < span; j++) {
        points.push([(j + span + 0.5) * w/(2*span), center - (sampleAt(data,j) / previewScale)*slot*0.44]);
      }
      trace(color, points, 2.1);
    });
    ctx.setLineDash([3,3]); trace("#ceded8", [[mid,0],[mid,h]]); ctx.setLineDash([]);
    ctx.font = "10px monospace"; ctx.fillStyle = "#bbcfc9";
    const extent = (span * 1000 / source.sampleRate).toFixed(2);
    if (previewScale > 1) {
      ctx.fillText("±" + previewScale.toPrecision(4) + " FS", 6, 12);
    }
    ctx.fillText("−" + extent + " ms", 6, h-3);
    ctx.textAlign = "right"; ctx.fillText("+" + extent + " ms", w-6, h-3);
  }
  function drawPair() {
    draw($("original-wave"), solution?.originalEnd, "#ffb379");
    draw($("selected-wave"), solution?.end, "#76e4c3");
  }
  function update() {
    halt("Ready");
    const frame = id => Math.round($(id).valueAsNumber * source.sampleRate / 1000);
    try {
      if ($("start-ms").valueAsNumber < 0) throw new RangeError();
      solution = RepeatSeam.analyze(source.channels, frame("start-ms"), frame("end-ms"),
        Math.floor(Number($("tolerance").value) * source.sampleRate / 1000), $("limit").checked);
    } catch {
      solution = null;
    }
    syncPlayButtons();
    if ($("end-frame")) $("end-frame").textContent = solution ? duration(solution.end) + " (frame " + solution.end.toLocaleString("en-US") + ")" : "—";
    for (const id of ["original-score","selected-score","original-step","selected-step","shift","selected-duration","original-duration"]) $(id).textContent = "—";
    const impact = $("impact");
    impact.textContent = "";
    $("sides").replaceChildren();
    $("jumps").hidden = !solution;
    $("masked").hidden = true;
    if (solution) {
      const {start, originalEnd, end, shift, original, selected} = solution;
      let risk = false;
      source.channels.forEach((c, index) => {
        const before = Math.abs(c[start] - c[originalEnd - 1]);
        const after = Math.abs(c[start] - c[end - 1]);
        const up = after > before;
        if (up) risk = true;
        const row = document.createElement("div");
        row.dataset.up = String(up);
        const side = document.createElement("b");
        side.textContent = source.channels.length === 1 ? "Mono" : index ? "Right" : "Left";
        const values = document.createElement("span");
        values.textContent = pct(before) + " → " + pct(after);
        const change = document.createElement("strong");
        change.textContent = up ? "Larger" : after < before ? "Smaller" : "Same";
        row.append(side, values, change);
        $("sides").append(row);
      });
      $("masked").hidden = !(risk && selected.step <= original.step);
      const offset = Math.abs(samplesToMs(64 * shift)).toFixed(2);
      impact.dataset.risk = String(risk);
      impact.textContent = (risk ? "Jump grows on at least one channel. " : "") +
        (shift ? "64 free repeats finish " + offset + " ms " + (shift < 0 ? "early." : "late.") :
        "Original timing kept.");
      $("original-duration").textContent = duration(originalEnd - start);
      $("selected-duration").textContent = duration(end - start);
      $("shift").textContent = (shift > 0 ? "+" : "") + duration(shift) + " (" + shift + (Math.abs(shift) === 1 ? " sample)" : " samples)");
      $("original-score").textContent = pct(original.score); $("selected-score").textContent = pct(selected.score);
      $("original-step").textContent = pct(original.step) + " FS"; $("selected-step").textContent = pct(selected.step) + " FS";
    } else {
      $("play-state").textContent = "Enter a window inside the clip with at least four samples.";
    }
    drawPair();
  }
  function load(clip) {
    source = clip;
    previewScale = Math.max(1, clip.peak ?? 1);
    const limit = String(samplesToMs(source.channels[0].length));
    for (const [id, index] of [["start-ms", source.start], ["end-ms", source.end]]) {
      $(id).max = limit;
      $(id).value = Number(samplesToMs(index).toFixed(6));
    }
    $("tolerance").value = String(source.radiusMs);
    $("source-info").textContent = (source.channels.length === 1 ? "Mono" : "Stereo") + " · " +
      source.sampleRate/1000 + " kHz · " + (source.channels[0].length/source.sampleRate).toFixed(3) + " s";
    update();
  }
  function syncPlayButtons() {
    for (const button of markers) button.disabled = Boolean(reading) || !solution;
  }
  function cancelRead() {
    fileVersion++;
    const previous = reading;
    reading = null;
    if (previous) previous.abort();
    $("file-status").textContent = "";
    syncPlayButtons();
  }
  $("clip").addEventListener("change", () => {
    cancelRead();
    load($("clip").value === "imported" ? imported : RepeatFixtures.make($("clip").value));
  });
  $("wav").addEventListener("change", async () => {
    const file = $("wav").files[0];
    if (!file) return;
    $("wav").value = "";
    cancelRead();
    halt();
    const ticket = fileVersion;
    const reader = new FileReader();
    reading = reader;
    syncPlayButtons();
    $("file-status").textContent = "Reading locally. Choose another clip to cancel.";
    let timer;
    try {
      if (file.size > 48*1024*1024) throw new Error("Choose a WAV up to 48 MiB.");
      const bytes = await new Promise((resolve, reject) => {
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error("The browser could not read this file. Choose a local copy or try a built-in example."));
        reader.onabort = () => reject(new Error("File reading stopped."));
        timer = setTimeout(() => {
          reject(new Error("Reading timed out. Try a smaller local file."));
          reader.abort();
        }, 15000);
        reader.readAsArrayBuffer(file);
      });
      if (ticket !== fileVersion) return;
      const data = RepeatWav.decode(bytes);
      const last = data.channels[0].length;
      imported = {...data, name:file.name, start:0, end: Math.min(last, Math.round(data.sampleRate*0.5)), radiusMs:5};
      let option = $("clip").querySelector('option[value="imported"]');
      if (!option) { option = new Option("", "imported"); $("clip").append(option); }
      option.textContent = file.name; $("clip").value = "imported";
      load(imported); $("file-status").textContent = "Opened locally.";
    } catch (error) {
      if (ticket === fileVersion) {
        $("file-status").textContent = error.message + " Still selected: " + source.name + ".";
      }
    } finally {
      clearTimeout(timer);
      if (ticket === fileVersion) {
        reading = null;
        syncPlayButtons();
      }
    }
  });
  for (const id of ["start-ms", "end-ms", "tolerance", "limit"]) $(id).addEventListener("input", update);
  originalButton.addEventListener("click", () => play(originalButton));
  selectedButton.addEventListener("click", () => play(selectedButton));
  $("stop").addEventListener("click", () => halt());
  window.addEventListener("pagehide", () => { cancelRead(); halt(); });
  document.addEventListener("visibilitychange", () => { if (document.hidden) halt(); });
  load(RepeatFixtures.make($("clip").value));
  if (window.ResizeObserver) new ResizeObserver(drawPair).observe($("original-wave"));
  else window.addEventListener("resize", drawPair);
})();
