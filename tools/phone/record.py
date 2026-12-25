"""Records the phone agent demo: python3 tools/phone/record.py (needs macOS and ffmpeg).

The words live in assets/js/phone-demo.js, between the lines:start and lines:end marks, so page and sound always match.
Voices: Tara is the agent, Rishi is the caller. Prices are written as digits on the page and read out by the voice.
"""
import json, re, subprocess, sys, tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "phone-agent/assets/call"
src = (ROOT / "assets/js/phone-demo.js").read_text()
js = re.search(r"/\* lines:start \*/(.*?)/\* lines:end \*/", src, re.S).group(1)
lines = json.loads(subprocess.check_output(["node", "-e", js + ";console.log(JSON.stringify(LINES))"]))

for old in OUT.glob("*.mp3"):
    old.unlink()
total = 0
for key, (who, text) in lines.items():
    say = re.sub(r"₹([\d,]+)", lambda m: m.group(1).replace(",", "") + " rupees", text).replace("1042", "one zero four two")
    with tempfile.TemporaryDirectory() as d:
        a = f"{d}/a.aiff"
        subprocess.run(["say", "-v", "Tara" if who == "a" else "Rishi", "-r", "178" if who == "a" else "172", "-o", a, say], check=True)
        # 300-3400 Hz is what a phone line carries.
        eq = "silenceremove=start_periods=1:start_threshold=-50dB,highpass=f=220,lowpass=f=" + ("5200" if who == "a" else "3400") + ",loudnorm=I=-17:TP=-2"
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", a, "-af", eq, "-ac", "1", "-ar", "24000", "-b:a", "48k", str(OUT / f"{key}.mp3")], check=True)
    size = (OUT / f"{key}.mp3").stat().st_size
    if size < 2000:
        sys.exit(f"{key}: empty recording")
    total += size
print(len(lines), "lines,", total // 1024, "KB")
