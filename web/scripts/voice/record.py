"""Records the practice calls with Kokoro, an open speech model (Apache 2.0) that runs on this machine.

    pnpm exec tsx scripts/voice/lines.ts > /tmp/lines.json
    python scripts/voice/record.py /tmp/lines.json

Writes public/voice/<name>.mp3 and src/ui/call/clips.json. Only records sentences that don't have a file yet, and
removes recordings nothing says any more. Needs the kokoro and soundfile packages, and ffmpeg.
"""

import json
import subprocess
import sys
from pathlib import Path

import numpy as np
import torch
from kokoro import KPipeline

WEB = Path(__file__).resolve().parents[2]
CLIPS = WEB / "public" / "voice"
INDEX = WEB / "src" / "ui" / "call" / "clips.json"
VOICE = "bm_george"
RATE = 24_000
QUIET = 0.012
LEAD_IN = int(0.03 * RATE)
TAIL = int(0.16 * RATE)
# One sentence at a time on two cores, so the computer stays usable.
THREADS = 2


def clip_name(sentence: str) -> str:
    """64-bit FNV-1a in hex, the same as clipName in src/ui/call/sentences.ts."""
    value = 0xCBF29CE484222325
    for byte in sentence.encode():
        value = ((value ^ byte) * 0x100000001B3) % 2**64
    return f"{value:016x}"


def trim(audio: np.ndarray) -> np.ndarray:
    """Drops the silence around a sentence and leaves a short breath at the end."""
    loud = np.flatnonzero(np.abs(audio) > QUIET)
    if loud.size == 0:
        raise ValueError("the recording is silent")
    start, end = max(0, loud[0] - LEAD_IN), min(audio.size, loud[-1] + TAIL)
    return audio[start:end]


def record(pipeline: KPipeline, name: str, sentence: str) -> float:
    """Says one sentence, saves it and returns its length in seconds."""
    parts = [np.asarray(audio) for _, _, audio in pipeline(sentence, voice=VOICE, speed=1.0)]
    audio = trim(np.concatenate(parts)).astype(np.float32)
    # Written beside the target first, so an interrupted run never leaves half a recording behind.
    unfinished = CLIPS / f"{name}.part"
    command = ["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(RATE), "-ac", "1", "-i", "-", "-b:a", "48k", "-f", "mp3", str(unfinished)]
    subprocess.run(command, input=audio.tobytes(), check=True)
    unfinished.rename(CLIPS / f"{name}.mp3")
    return audio.size / RATE


def main(lines: Path) -> None:
    wanted = {clip_name(sentence): sentence for sentence in json.loads(lines.read_text())}
    CLIPS.mkdir(parents=True, exist_ok=True)
    existing = {path.stem for path in CLIPS.glob("*.mp3")}
    for name in existing - wanted.keys():
        (CLIPS / f"{name}.mp3").unlink()
    missing = [name for name in wanted if name not in existing]
    seconds = 0.0
    if missing:
        torch.set_num_threads(THREADS)
        pipeline = KPipeline(lang_code="b", repo_id="hexgrad/Kokoro-82M")
        seconds = sum(record(pipeline, name, wanted[name]) for name in missing)
    INDEX.write_text(json.dumps(sorted(wanted), separators=(",", ":")) + "\n")
    sys.stdout.write(f"{len(wanted)} sentences, {len(missing)} newly recorded ({seconds:.0f} s of speech)\n")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
