/* Read little-endian PCM WAV without resampling the loop markers. */
(function (root) {
  "use strict";
  // Both uncompressed subtype GUIDs share these twelve bytes after the format tag.
  const subtypeTail = [0, 0, 16, 0, 128, 0, 0, 170, 0, 56, 155, 113];
  function readExtension(view, body, size, format) {
    if (size < 40) throw new Error("Incomplete extensible WAV format.");
    const extra = view.getUint16(body + 16, true);
    if (extra < 22 || 18 + extra !== size) throw new Error("Invalid extensible WAV format length.");
    const kind = view.getUint32(body + 24, true);
    if ((kind !== 1 && kind !== 3) || !subtypeTail.every((byte, i) => view.getUint8(body + 28 + i) === byte)) {
      throw new Error("Use a PCM or IEEE float extensible WAV.");
    }
    const validBits = view.getUint16(body + 18, true);
    if (validBits < 1 || validBits > format.bits || (kind === 3 && validBits !== 32)) {
      throw new Error("Invalid precision for extensible WAV samples.");
    }
    const mask = view.getUint32(body + 20, true);
    let speakers = 0;
    for (let remaining = mask; remaining; remaining &= remaining - 1) speakers++;
    if (mask !== 0 && (mask > 0x3ffff || speakers !== format.count)) {
      throw new Error("Invalid extensible WAV speaker mask.");
    }
    if (view.getUint32(body + 8, true) !== format.rate * format.stride) {
      throw new Error("Invalid extensible WAV byte rate.");
    }
    format.kind = kind;
    format.validBits = validBits;
  }
  function decode(data) {
    const view = new DataView(data);
    const tag = offset => String.fromCharCode(...new Uint8Array(data, offset, 4));
    if (view.byteLength < 44 || tag(0) !== "RIFF" || tag(8) !== "WAVE") {
      throw new Error("Choose a RIFF/WAVE file with PCM or 32-bit float samples.");
    }
    const limit = 8 + view.getUint32(4, true);
    if (limit > view.byteLength || limit < 44) throw new Error("The WAV header declares missing audio data.");
    let format, audio, missingFinalPad = false;
    for (let pos = 12; pos < limit;) {
      if (pos + 8 > limit) throw new Error("The WAV contains an incomplete chunk header.");
      const id = tag(pos), size = view.getUint32(pos + 4, true), body = pos + 8;
      if (body + size > limit) throw new Error("The WAV contains an incomplete chunk.");
      missingFinalPad = body + size === limit && size % 2 === 1;
      if (id === "fmt " && !format && size >= 16) {
        format = {
          kind: view.getUint16(body, true), count: view.getUint16(body + 2, true),
          rate: view.getUint32(body + 4, true), stride: view.getUint16(body + 12, true),
          bits: view.getUint16(body + 14, true)
        };
        if (format.kind === 0xfffe) readExtension(view, body, size, format);
      }
      if (id === "data" && !audio) audio = {at: body, bytes: size};
      pos = body + size + (size % 2);
    }
    if (!format || !audio) throw new Error("The WAV needs format and audio chunks.");
    if (missingFinalPad && format.validBits !== undefined) throw new Error("The extensible WAV lacks a chunk pad byte.");
    const {kind, count, rate, stride, bits} = format;
    if (count < 1 || count > 2 || rate < 8000 || rate > 96000 ||
      !(kind === 1 && [8,16,24,32].includes(bits) || kind === 3 && bits === 32)) {
      throw new Error("Use mono or stereo PCM (8–32 bit) or float32 WAV at 8–96 kHz.");
    }
    if (stride !== count * bits / 8 || audio.bytes % stride !== 0) throw new Error("Invalid WAV frame layout.");
    const frames = audio.bytes / stride;
    if (frames < 4 || frames > rate * 60) throw new Error("Choose a clip from 4 samples to 60 seconds long.");
    const channels = Array.from({length: count}, () => new Float32Array(frames));
    const integer = bits === 8 ? at => view.getUint8(at) - 128 :
      bits === 16 ? at => view.getInt16(at, true) :
      bits === 24 ? at => view.getUint16(at, true) + view.getInt8(at + 2) * 65536 :
      at => view.getInt32(at, true);
    const scale = 2 ** (bits - 1);
    const alignment = 2 ** (bits - (format.validBits ?? bits));
    function read(at) {
      if (kind === 3) return view.getFloat32(at, true);
      const value = integer(at);
      // Valid PCM bits are left-aligned. Scaling the signed container preserves full scale.
      if (alignment > 1 && value % alignment !== 0) throw new Error("Invalid PCM padding bits.");
      return value / scale;
    }
    let peak = 0;
    for (let frame = 0, pos = audio.at; frame < frames; frame++) {
      for (const channel of channels) {
        const sample = read(pos);
        if (!Number.isFinite(sample)) throw new Error("The float WAV must contain finite samples.");
        peak = Math.max(peak, Math.abs(sample));
        channel[frame] = sample;
        pos += bits / 8;
      }
    }
    return {channels, sampleRate: rate, peak};
  }
  root.RepeatWav = {decode};
  if (typeof module !== "undefined") module.exports = {decode};
})(globalThis);
