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
  // Keep the uploaded data bytes, including PCM bits below Float32 precision.
  // Match the first format and first data chunk selected by RepeatWav.decode.
  function originalAudio(bytes) {
    const view = new DataView(bytes);
    let fmt, data;
    for (let p = 12; p < view.getUint32(4,true)+8;) {
      const tag = view.getUint32(p), size = view.getUint32(p+4,true);
      if (tag === 0x666d7420 && !fmt && size >= 16) fmt = p+8;
      if (tag === 0x64617461 && !data) data = p+8;
      if (fmt && data) break;
      p += 8 + size + size%2;
    }
    const type = view.getUint16(fmt,true);
    const ext = type === 65534;
    return {bytes, data, type, ext,
      floating:(ext ? view.getUint32(fmt+24,true) : type) === 3,
      bits:view.getUint16(fmt+14,true),
      extension:ext ? new Uint8Array(bytes,fmt+18,22) : null};
  }
  function loopFile({sampleRate,channels,raw}, {start,end}) {
    const n = end-start, count = channels.length;
    const {bits,type,ext,floating} = raw || {bits:32,type:3,ext:false,floating:true};
    const stride = bits*count/8, size = n*stride;
    const fmtSize = ext ? 40 : floating ? 18 : 16;
    const header = new ArrayBuffer(28+fmtSize+(floating?12:0));
    const v = new DataView(header);
    const u16 = (p,x) => v.setUint16(p,x,true);
    const u32 = (p,x) => v.setUint32(p,x,true);
    v.setUint32(0,0x52494646); // RIFF
    u32(4,header.byteLength-8+size+size%2);
    v.setUint32(8,0x57415645); // WAVE
    v.setUint32(12,0x666d7420);
    u32(16,fmtSize); u16(20,type); u16(22,count);
    u32(24,sampleRate); u32(28,sampleRate*stride); u16(32,stride); u16(34,bits);
    if (ext) {
      u16(36,22);
      new Uint8Array(header,38,22).set(raw.extension);
    }
    let at = 20+fmtSize;
    if (floating) {
      v.setUint32(at,0x66616374); u32(at+4,4); u32(at+8,n);
      at += 12;
    }
    v.setUint32(at,0x64617461); u32(at+4,size);
    let samples;
    if (raw) samples = new Uint8Array(raw.bytes,raw.data+start*stride,size);
    else {
      samples = new ArrayBuffer(size);
      const out = new DataView(samples);
      for (let i=0;i<n;i++) channels.forEach((c,j)=>out.setFloat32(i*stride+j*4,c[start+i],true));
    }
    return new Blob([header,samples,new Uint8Array(size%2)],{type:"audio/wav"});
  }
  const save = document.createElement("button"), range = document.createElement("p");
  save.id = "save-loop";
  save.type = "button";
  save.className = "play-button";
  save.textContent = "Save selected WAV";
  range.id = "save-range";
  save.setAttribute("aria-describedby",range.id);
  document.querySelector(".comparison-foot").append(save,range);
  save.onclick = () => {
    if (!solution || reading) return;
    const link = document.createElement("a");
    const url = URL.createObjectURL(loopFile(source,solution));
    link.href = url;
    link.download = "loop-"+solution.start+"-to-"+solution.end+"-exclusive.wav";
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),60000);
  };
  // Decimal marker text is in ms. Resolve exact half frames toward the later frame.
  // Example: 0.58 ms at 25 kHz is 14.5 frames, not 14.499999999999998.
  function markerFrame(input, rate) {
    const value = input.valueAsNumber;
    if (!Number.isFinite(value) || value < 0 || value > 60000) return NaN;
    if (value < 0.000001) return 0; // below half a frame at every accepted rate
    const [base, exponent = "0"] = input.value.toLowerCase().split("e");
    const [whole, fraction = ""] = base.split(".");
    const digits = (whole + fraction).replace(/^0+/, "");
    const power = fraction.length + 3 - Number(exponent);
    if (digits.length > 128 || !Number.isInteger(power) || Math.abs(power) > 150) return NaN;
    const numerator = BigInt(digits) * BigInt(rate);
    if (power < 0) return Number(numerator * 10n ** BigInt(-power));
    const divisor = 10n ** BigInt(power);
    return Number((2n * numerator + divisor) / (2n * divisor));
  }
  // Bind built-in controls to this navigation entry. Never store WAV bytes or names.
  const drift = document.createElement("input");
  drift.type = "checkbox";
  drift.id = "drift";
  const driftLabel = document.createElement("label");
  driftLabel.append(drift, " Limit timing shift to 10 ms over 64 free repeats");
  $("impact").before(driftLabel);
  drift.addEventListener("input", update);
  let restoring = true;
  const controls = ["clip","start-ms","end-ms","tolerance","limit","drift"];
  for (const id of controls) $(id).autocomplete = "off";
  function remember() {
    if (restoring) return;
    const clip = $("clip").value;
    const loop = clip === "imported" ? {clip} : {
      clip, start:$("start-ms").value, end:$("end-ms").value,
      tolerance:$("tolerance").value, limit:$("limit").checked, drift:drift.checked
    };
    try { history.replaceState({...history.state, repeatWindow:loop}, ""); }
    catch { /* Storage restrictions must not block local analysis. */ }
  }
  function update() {
    remember();
    halt("Ready");
    const frame = id => markerFrame($(id), source.sampleRate);
    try {
      if ($("start-ms").valueAsNumber < 0) throw new RangeError();
      // Intersect both limits in input frames. Never round the budget up.
      const tolerance = Math.floor(Number($("tolerance").value) * source.sampleRate / 1000);
      const radius = drift.checked ? Math.min(tolerance, Math.floor(source.sampleRate * 10 / 64000)) : tolerance;
      solution = RepeatSeam.analyze(source.channels, frame("start-ms"), frame("end-ms"),
        radius, $("limit").checked);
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
  // An imported loop can be longer than the initial half-second edit window.
  const whole = document.createElement("button");
  whole.id = "use-whole";
  whole.type = "button";
  whole.className = "play-button";
  whole.textContent = "Use entire WAV · 0 ms tolerance";
  whole.style.display = "none";
  $("file-status").after(whole);
  whole.addEventListener("click", () => {
    if (reading || !source.raw) return;
    $("start-ms").value = "0";
    $("end-ms").value = $("end-ms").max;
    $("tolerance").value = "0";
    update();
  });
  function load(clip) {
    source = clip;
    previewScale = Math.max(1, clip.peak ?? 1);
    const limit = String(samplesToMs(source.channels[0].length));
    for (const [id, index] of [["start-ms", source.start], ["end-ms", source.end]]) {
      $(id).max = limit;
      $(id).value = Math.min(Number(limit), Number(samplesToMs(index).toFixed(6)));
    }
    $("tolerance").value = String(source.radiusMs);
    $("source-info").textContent = (source.channels.length === 1 ? "Mono" : "Stereo") + " · " +
      source.sampleRate/1000 + " kHz · " + (source.channels[0].length/source.sampleRate).toFixed(3) + " s";
    update();
  }
  // Index only over-range imports. Scrubbing inspects whole blocks plus two short edges.
  const peakBlocks = new WeakMap();
  function peakNotice(clip, start, end) {
    if (!(clip.peak > 1)) return "";
    const size = 1024;
    let blocks = peakBlocks.get(clip);
    if (!blocks) {
      blocks = new Float32Array(Math.ceil(clip.channels[0].length / size));
      for (const channel of clip.channels) {
        for (let i = 0; i < channel.length; i++) {
          const value = Math.abs(channel[i]);
          if (value > blocks[i >> 10]) blocks[i >> 10] = value;
        }
      }
      peakBlocks.set(clip, blocks);
    }
    let peak = 0;
    for (let i = start; i < end;) {
      if (i % size === 0 && i + size <= end) {
        peak = Math.max(peak, blocks[i >> 10]);
        i += size;
      } else {
        for (const channel of clip.channels) peak = Math.max(peak, Math.abs(channel[i]));
        i++;
      }
    }
    if (peak <= 1) return "The preview is scaled down for peaks outside this selection. ";
    const db = 20 * Math.log10(peak);
    const level = db < 0.01 ? "<0.01 dB above 0 dBFS" : "+" + db.toFixed(2) + " dBFS";
    return "Warning: selected sample peak above full scale (" + level +
      "). Preview is scaled down. The float WAV keeps this level and may clip on playback. ";
  }
  function syncPlayButtons() {
    whole.style.display = source?.raw ? "inline-flex" : "none";
    whole.disabled = Boolean(reading);
    save.disabled = Boolean(reading) || !solution;
    range.textContent = save.disabled ? "" :
      peakNotice(source, solution.start, solution.end) +
      "Frames " + solution.start + " to " + (solution.end-1) + " inclusive · " +
      (solution.end-solution.start) + " frames at " + source.sampleRate + " Hz. " +
      "Requested start " + solution.start + ", end " + solution.originalEnd + " (exclusive). Half frames round up. " +
      (source.raw ? "Source sample format. " : "32-bit float. ") +
      "One dry pass, no preview gain or metadata. Start playback at low volume.";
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
      imported = {...data, raw:originalAudio(bytes), name:file.name, start:0, end: Math.min(last, Math.round(data.sampleRate*0.5)), radiusMs:5};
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
  $("blind-test").addEventListener("click", () => halt("Preview stopped for blind comparison"));
  window.addEventListener("pagehide", () => { cancelRead(); halt(); });
  document.addEventListener("visibilitychange", () => { if (document.hidden) halt(); });
  function restore() {
    restoring = true;
    const entry = history.state?.repeatWindow;
    const builtIn = ["pad","mix","pulse","swap"].includes(entry?.clip);
    $("clip").value = builtIn ? entry.clip : "pad";
    $("limit").checked = builtIn && entry.limit === true;
    drift.checked = builtIn && entry.drift === true;
    load(RepeatFixtures.make($("clip").value));
    if (builtIn) {
      $("start-ms").value = entry.start;
      $("end-ms").value = entry.end;
      $("tolerance").value = entry.tolerance;
      update();
    } else if (entry?.clip === "imported") {
      $("start-ms").value = $("end-ms").value = "";
      update();
      $("file-status").textContent = "Local audio was not retained. Reopen your WAV or choose an example.";
    }
    restoring = false;
  }
  restore();
  window.addEventListener("pageshow", event => {
    if (event.persisted && source === imported) {
      $("clip").value = "imported";
      update();
    } else restore();
  });
  if (window.ResizeObserver) new ResizeObserver(drawPair).observe($("original-wave"));
  else window.addEventListener("resize", drawPair);
})();
