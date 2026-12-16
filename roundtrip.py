"""Read real browser downloads from deterministic fixtures. Created with OpenAI Codex."""
import os
import struct
from pathlib import Path
from playwright.sync_api import sync_playwright


def download(page):
    with page.expect_download() as event:
        page.click("#save-loop")
    return event.value.path().read_bytes()


def measure(blob):
    assert blob[:4] == b"RIFF" and blob[8:12] == b"WAVE"
    assert int.from_bytes(blob[4:8], "little") == len(blob) - 8
    p, chunks = 12, {}
    while p < len(blob):
        name, size = struct.unpack_from("<4sI", blob, p)
        p += 8
        chunks[name] = blob[p:p + size]
        p += size + size % 2
    assert struct.unpack_from("<HHIIHH", chunks[b"fmt "]) == (3, 2, 24000, 192000, 8, 32)
    frames = list(struct.iter_unpack("<ff", chunks[b"data"]))
    assert len(frames) == int.from_bytes(chunks[b"fact"], "little")
    errors, jumps = [], []
    for a, b, c, d in zip(*frames[-2:], *frames[:2]):
        changes = [b - a, c - b, d - c]
        errors.append(25 * (max(changes) - min(changes)))
        jumps.append(100 * abs(c - b))
    return len(frames), round(max(errors), 3), round(max(jumps), 3)


def run(browser, url):
    page = browser.new_page(viewport={"width": 360, "height": 820})
    page.set_default_timeout(6000)
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    for drift, limit, expected in [
        (False, False, (19184, 0.467, 1.898)),
        (True, False, (19197, 0.504, 0.130)),
        (True, True, (19200, 0.525, 0.039)),
    ]:
        page.goto(url)
        page.select_option("#clip", "mix")
        assert not page.is_visible("#use-whole")
        page.set_checked("#drift", drift)
        page.set_checked("#limit", limit)
        first = download(page)
        assert measure(first) == expected, measure(first)
        page.set_input_files("#wav", {"name": "pass.wav", "mimeType": "audio/wav", "buffer": first})
        page.wait_for_selector("#use-whole")
        assert page.input_value("#end-ms") == "500"
        page.click("#use-whole")
        assert page.input_value("#tolerance") == "0"
        assert page.evaluate("document.querySelector('#end-ms').validity.valid")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert download(page) == first
        page.select_option("#clip", "pad")
        assert not page.is_visible("#use-whole")
        assert not errors, errors
        print(browser.browser_type.name, expected, "identical WAV", flush=True)


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Run without -O")
    with sync_playwright() as pw:
        for engine in (pw.chromium, pw.webkit):
            instance = engine.launch(executable_path=os.getenv("REPEAT_WEBKIT") if engine == pw.webkit else None)
            try:
                run(instance, Path(__file__).with_name("index.html").resolve().as_uri())
            finally:
                instance.close()
