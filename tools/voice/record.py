"""Records the voice assistant's sentences as MP3 files.

  node tools/voice/lines.js lines.json
  python tools/voice/record.py lines.json <folder with Piper voices> [languages...]

Needs: pip install piper-tts, ffmpeg; for Hindi also chatterbox-tts. Only missing sentences are recorded.
Afterwards run: node tools/voice/finish.js lines.json
"""
import json, os, re, subprocess, sys, wave, zlib
lines = json.load(open(sys.argv[1], encoding="utf-8")); voices = sys.argv[2]; langs = sys.argv[3:] or list(lines)
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../assets/voice")
# language: (Piper voice, speaker, slower = more than 1)
PIPER = {"nb": ("no_NO-talesyntese-medium", None, 1.0), "sv": ("sv_SE-nst-medium", None, 1.0), "da": ("da_DK-talesyntese-medium", None, 1.05), "fi": ("fi_FI-harri-medium", None, 1.0),
         "pl": ("pl_PL-gosia-medium", None, 1.0), "af": ("af_ZA-google-medium", 8, 1.05), "ar": ("ar_JO-clartts-medium", None, 1.0), "ta": ("ta_IN-google-medium", 30, 1.05), "ml": ("ml_IN-google-medium", 16, 1.08)}
DOLLAR = dict(nb="dollar", sv="dollar", da="dollar", fi="dollaria", pl="dolarów", af="dollar", ar="دولار", ta="டாலர்", hi="डॉलर", ml="ഡോളർ")
NAMES = "Result as a Service|Inraa Voice Agent|Voice Agent|CSA Research|Inraa Solution|hello|inraa solution|com|Inraa|RaaS|SaaS|ChatGPT|Claude|AI|SLA|NDA|Plotskart|Mandapkart|Fitcheq|Android|iPhone|WhatsApp|Excel|Reception|Sales|Founder|WordPress|Shopify|Wix|Metro Co-work|Metro Park Inn|Town Hall|2-3D|3D".split("|")
SAY = {
 "hi": "रिज़ल्ट ऐज़ अ सर्विस|इनरा वॉइस एजेंट|वॉइस एजेंट|सी एस ए रिसर्च|इनरा सॉल्यूशन|हैलो|इनरा सॉल्यूशन|कॉम|इनरा|रास|सास|चैट जी पी टी|क्लॉड|ए आई|एस एल ए|एन डी ए|प्लॉट्सकार्ट|मंडपकार्ट|फ़िटचेक|एंड्रॉइड|आईफ़ोन|व्हाट्सऐप|एक्सेल|रिसेप्शन|सेल्स|फ़ाउंडर|वर्डप्रेस|शॉपिफ़ाई|विक्स|मेट्रो को-वर्क|मेट्रो पार्क इन|टाउन हॉल|टू थ्री डी|थ्री डी",
 "ta": "ரிசல்ட் ஆஸ் எ சர்வீஸ்|இன்ரா வாய்ஸ் ஏஜென்ட்|வாய்ஸ் ஏஜென்ட்|சி எஸ் ஏ ரிசர்ச்|இன்ரா சொல்யூஷன்|ஹலோ|இன்ரா சொல்யூஷன்|காம்|இன்ரா|ராஸ்|சாஸ்|சாட் ஜி பி டி|கிளாட்|ஏ ஐ|எஸ் எல் ஏ|என் டி ஏ|பிளாட்ஸ்கார்ட்|மண்டப்கார்ட்|ஃபிட்செக்|ஆண்ட்ராய்டு|ஐஃபோன்|வாட்ஸ்அப்|எக்ஸெல்|ரிசப்ஷன்|சேல்ஸ்|ஃபவுண்டர்|வேர்ட்பிரஸ்|ஷாப்பிஃபை|விக்ஸ்|மெட்ரோ கோ ஒர்க்|மெட்ரோ பார்க் இன்|டவுன் ஹால்|டூ த்ரீ டி|த்ரீ டி",
 "ml": "റിസൾട്ട് ആസ് എ സർവീസ്|ഇൻറാ വോയ്സ് ഏജന്റ്|വോയ്സ് ഏജന്റ്|സി എസ് എ റിസർച്ച്|ഇൻറാ സൊല്യൂഷൻ|ഹലോ|ഇൻറാ സൊല്യൂഷൻ|കോം|ഇൻറാ|റാസ്|സാസ്|ചാറ്റ് ജി പി ടി|ക്ലോഡ്|എ ഐ|എസ് എൽ എ|എൻ ഡി എ|പ്ലോട്ട്സ്കാർട്ട്|മണ്ഡപ്കാർട്ട്|ഫിറ്റ്ചെക്ക്|ആൻഡ്രോയിഡ്|ഐഫോൺ|വാട്സാപ്പ്|എക്സൽ|റിസപ്ഷൻ|സെയിൽസ്|ഫൗണ്ടർ|വേർഡ്പ്രസ്|ഷോപ്പിഫൈ|വിക്സ്|മെട്രോ കോ വർക്ക്|മെട്രോ പാർക്ക് ഇൻ|ടൗൺ ഹാൾ|ടു ത്രീ ഡി|ത്രീ ഡി",
 "ar": "ريزلت آز أ سيرفيس|إنرا فويس إيجنت|فويس إيجنت|سي إس إيه ريسيرش|إنرا سوليوشن|هلو|إنرا سوليوشن|كوم|إنرا|راس|ساس|شات جي بي تي|كلود|إيه آي|إس إل إيه|إن دي إيه|بلوتسكارت|ماندابكارت|فيتشيك|أندرويد|آيفون|واتساب|إكسل|ريسيبشن|سيلز|فاوندر|ووردبريس|شوبيفاي|ويكس|مترو كو وورك|مترو بارك إن|تاون هول|تو ثري دي|ثري دي",
}
HI_NUM = {7: "सात", 10: "दस", 25: "पच्चीस", 29: "उनतीस", 30: "तीस", 48: "अड़तालीस", 76: "छिहत्तर", 79: "उन्यासी", 349: "तीन सौ उनचास", 399: "तीन सौ निन्यानवे", 500: "पाँच सौ", 699: "छह सौ निन्यानवे", 1000: "एक हज़ार",
          1199: "ग्यारह सौ निन्यानवे", 1999: "उन्नीस सौ निन्यानवे", 2026: "दो हज़ार छब्बीस", 2499: "चौबीस सौ निन्यानवे", 2999: "दो हज़ार नौ सौ निन्यानवे", 4999: "चार हज़ार नौ सौ निन्यानवे", 8709: "आठ हज़ार सात सौ नौ",
          19999: "उन्नीस हज़ार नौ सौ निन्यानवे", 24999: "चौबीस हज़ार नौ सौ निन्यानवे", 39999: "उनतालीस हज़ार नौ सौ निन्यानवे", 69999: "उनहत्तर हज़ार नौ सौ निन्यानवे", 119999: "एक लाख उन्नीस हज़ार नौ सौ निन्यानवे"}
def say(t, l):
    t = re.sub(r"(\d)[\s\u00a0](?=\d{3}(?!\d))", r"\1", t)
    t = re.sub(r"\$(\d+)", lambda m: f"{m[1]} {DOLLAR[l]}", t)
    t = re.sub(r"[()\"“”„«»•]", "", t)
    if l in SAY:
        for a, b in zip(NAMES, SAY[l].split("|"), strict=True): t = re.sub(rf"(?<![A-Za-z0-9]){re.escape(a)}(?![A-Za-z])-?", b, t)
        left = re.findall(r"[A-Za-z]+", t)
        if left: raise SystemExit(f"{l}: no spelling for {left} in: {t}")
    # rupees after the number, as it is said
    t = re.sub(r"(रुपये|रुपए|രൂപ|روبية) (\d+)", r"\2 \1", t)
    if l == "hi":
        t = re.sub(r"\d+", lambda m: HI_NUM[int(m[0])], t)
    return t.strip()
def mp3(wav, out):
    f = "silenceremove=start_periods=1:start_threshold=-48dB:start_silence=0.04,areverse,silenceremove=start_periods=1:start_threshold=-48dB:start_silence=0.22,areverse,loudnorm=I=-18:TP=-2"
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", wav, "-af", f, "-ar", "22050", "-ac", "1", "-b:a", "32k", "-map_metadata", "-1", out + ".tmp.mp3"], check=True)
    os.replace(out + ".tmp.mp3", out)
if __name__ == "__main__":
    for l in langs:
        os.makedirs(f"{OUT}/{l}", exist_ok=True)
        todo = [(k, t) for k, t in lines[l].items() if not os.path.exists(f"{OUT}/{l}/{k}.mp3")]
        [say(t, l) for _, t in todo]
        if l == "hi":
            part, parts = [int(x) for x in os.environ.get("PART", "0/1").split("/")]
            import torch, soundfile as sf
            from chatterbox.mtl_tts import ChatterboxMultilingualTTS
            torch.set_num_threads(int(os.environ.get("THREADS", "8"))); m = ChatterboxMultilingualTTS.from_pretrained(device="cpu")
            todo = [x for i, x in enumerate(todo) if i % parts == part]
            def make(t, w): torch.manual_seed(int(os.environ.get("SEED", "102"))); sf.write(w, m.generate(t, language_id="hi", exaggeration=.5, cfg_weight=.5).squeeze().cpu().numpy(), m.sr)
        else:
            from piper import PiperVoice, SynthesisConfig
            name, speaker, pace = PIPER[l]; v = PiperVoice.load(f"{voices}/{name}.onnx")
            def make(t, w):
                with wave.open(w, "wb") as f: v.synthesize_wav(t, f, syn_config=SynthesisConfig(speaker_id=speaker, length_scale=pace))
        tmp = f"{OUT}/{l}/_{os.getpid()}.wav"
        for i, (k, t) in enumerate(todo):
            make(say(t, l), tmp); mp3(tmp, f"{OUT}/{l}/{k}.mp3")
            if l == "hi" or i % 50 == 0: print(l, i + 1, "/", len(todo), flush=True)
        if os.path.exists(tmp): os.remove(tmp)
        print(l, "done", flush=True)
