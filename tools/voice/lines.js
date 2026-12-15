// Lists every sentence the voice assistant can say, per language, so it can be recorded.
// node tools/voice/lines.js out.json   →  {"ta": {"<clip id>": "<sentence>", ...}, ...}
// It reads the texts and the sentence splitter from the assistant itself, so ids always match.
const fs = require('fs'), path = require('path'), root = path.join(__dirname, '../..');
const src = fs.readFileSync(root + '/assets/js/voice-agent.js', 'utf8').replace(/\r\n/g, '\n');
const between = (a, b) => { const i = src.indexOf(a); if (i < 0) throw new Error(a); return src.slice(i + a.length, src.indexOf(b, i)); };
const STR = new Function('return ' + between('var STR = ', '\n  };') + '\n  }')();
const { units, clipId } = new Function(between('/* units:start */', '/* units:end */') + ';return {units: units, clipId: clipId}')();
const win = {}; new Function('window', fs.readFileSync(root + '/assets/js/config.js', 'utf8') + ';if (typeof CONFIG !== "undefined") window.C = CONFIG')(win);
const CFG = Object.values(win).find((x) => x && x.products), MAIL = CFG.email || 'hello@inraasolution.com';
const PLANS = [{ rm: '₹4,999', rs: '₹24,999', sm: '₹19,999', ss: '₹69,999', fm: '₹39,999', fs: '₹1,19,999' }, { rm: '$79', rs: '$399', sm: '$349', ss: '$1,199', fm: '$699', fs: '$2,499' }];
for (const v of PLANS.flatMap((p) => Object.entries(p))) if (!src.includes(v[0] + ": '" + v[1] + "'")) throw new Error('plan price changed: ' + v);
const SAID = ['greet', 'niceMeet', 'whatBrings', 'intentRetry', 'relocNo', 'relocYes', 'bestAt', 'builtApp', 'builtOther', 'askEmailJob', 'emailRetry', 'hiring', 'readMore', 'noOpenings', 'relocAsk', 'clientGreat', 'kindRetry', 'askUrl', 'askIdea', 'askReq', 'platformWho', 'platformWhich', 'whenAsk', 'offerIntro', 'tapMore', 'offerSpoken', 'offerAsk', 'interestAsk', 'noThanks', 'howContact', 'callTimeAsk', 'phoneAsk', 'phoneRetry', 'emailAskThanks', 'emailAsk', 'phoneOpt', 'formMsgJob', 'formMsgClient', 'thanksJobApp', 'thanksJob', 'goodLuck', 'thanksClient', 'willCall', 'willEmail', 'book'];
const SAID_UI = ['greet', 'menu', 'noAnswer', 'askName', 'back', 'whichPlan'];
const out = {};
for (const l of Object.keys(STR)) if (l !== 'en') {
  const kb = JSON.parse(fs.readFileSync(root + '/assets/voice/' + l + '.json', 'utf8')), lines = [], o = out[l] = {};
  for (const k of SAID) { if (!STR[l][k]) throw new Error(l + ' ' + k); lines.push(STR[l][k]); }
  for (const k of SAID_UI) lines.push(kb.ui[k]);
  for (const p of PLANS) for (const k in kb.t) lines.push(kb.t[k][1].replace(/\{(\w+)\}/g, (m, x) => p[x] || m));
  for (const k in CFG.products) { const p = CFG.products[k], tag = STR[l]['p_' + k] || p.tagline; lines.push(p.name + ', ' + tag + '.', p.name + ': ' + tag + '.'); }
  lines.push('2-3D, ' + STR[l].p_23d + '.', '2-3D: ' + STR[l].p_23d + '.');
  for (const x of lines) for (const u of units(x.replace(/\{name\}/g, '').replace(/\{mail\}/g, MAIL), MAIL, STR[l].emailSpoken, kb.ui.rupee)) {
    if (/[{}]/.test(u)) throw new Error(l + ': ' + u);
    const id = clipId(u); if (o[id] && o[id] !== u) throw new Error('same id: ' + u); o[id] = u;
  }
}
fs.writeFileSync(process.argv[2], JSON.stringify(out, null, 1));
for (const l in out) console.log(l, Object.keys(out[l]).length, 'sentences', Object.values(out[l]).join('').length, 'characters');
