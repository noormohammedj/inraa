// After recording: deletes recordings no longer used and lists the rest in each language's answer file ("clips").
// node tools/voice/finish.js lines.json   (a language with a sentence missing is left out)
const fs = require('fs'), path = require('path'), V = path.join(__dirname, '../../assets/voice/');
const lines = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')); let bad = 0;
for (const l in lines) {
  const have = new Set((fs.existsSync(V + l) ? fs.readdirSync(V + l) : []).map((f) => f.replace('.mp3', ''))), ids = Object.keys(lines[l]);
  const missing = ids.filter((id) => !have.has(id)); // a half-recorded language stays with the device voice
  if (missing.length) { bad++; console.log(l + ': ' + missing.length + ' not recorded, e.g. ' + lines[l][missing[0]]); }
  for (const id of have) if (!lines[l][id] && !/^_/.test(id)) fs.unlinkSync(V + l + '/' + (/\./.test(id) ? id : id + '.mp3'));
  const f = V + l + '.json', s = fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n').replace(/^"clips":.*\n/m, '').replace(/^\{\n/, '{\n"clips":"' + (missing.length ? '' : ids.join(' ')) + '",\n');
  JSON.parse(s); fs.writeFileSync(f, s);
}
process.exit(bad ? 1 : 0);
