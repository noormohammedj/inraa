// 2-3D access: one free project per person (view only, any module); downloads are paid per module:
// builder ₹1,499 per plan, plot ₹4,999 per layout, carving ₹449 for a 30-day pass with unlimited panels (see config.js).
//
// Limits are kept in this browser (localStorage). That stops ordinary repeat use, but someone who clears
// site data can try again, and a payment unlock is not verified by a server. For server-checked payments,
// create the Razorpay order and verify its signature on a backend before unlocking (see README).
import { CONFIG, inr } from './config.js';

const FREE_KEY = 'two3d-free-used', PAID_KEY = 'two3d-paid', PASS_KEY = 'two3d-pass-';
const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);

function get(k) { try { return localStorage.getItem(k); } catch { return null; } }
function set(k, v) { try { localStorage.setItem(k, v); } catch { /* storage blocked: limit applies to this visit only */ } }
let freeUsedThisVisit = false;

export const access = {
  freeUsed: () => freeUsedThisVisit || !!get(FREE_KEY),
  useFree: name => { freeUsedThisVisit = true; set(FREE_KEY, JSON.stringify({ name, at: Date.now() })); },
  recordPaid: (name, id, module) => {
    let list = []; try { list = JSON.parse(get(PAID_KEY) || '[]'); } catch { /* ignore */ }
    list.push({ name, id, module, at: Date.now() }); set(PAID_KEY, JSON.stringify(list.slice(-50)));
    const m = CONFIG.modules[module];
    if (m?.pass) set(PASS_KEY + module, String(Date.now() + m.days * 864e5));
  },
  // an active pass (carving) unlocks every project of that module until it expires
  passUntil: module => { const t = +get(PASS_KEY + module) || 0; return t > Date.now() ? t : 0; },
};

function loadScript(src) {
  return new Promise((res, rej) => {
    if (document.querySelector(`script[src="${src}"]`)) return res();
    const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Payment page could not load. Check your connection.'));
    document.head.appendChild(s);
  });
}

// Opens the paywall. Resolves with a payment id when paid, or null if the buyer closes it.
export function paywall({ module, name, reason, items, title }) {
  const m = CONFIG.modules[module], amount = m.price;
  const dlg = document.getElementById('payDlg');
  dlg.querySelector('#payReason').textContent = reason;
  dlg.querySelector('#payName').textContent = name;
  if (title) dlg.querySelector('#payT').textContent = title;
  if (items) dlg.querySelector('.pay-list').innerHTML = items.map(t => `<li>${t}</li>`).join('');
  dlg.querySelectorAll('[data-price]').forEach(e => (e.textContent = inr(amount)));
  dlg.querySelectorAll('[data-unit]').forEach(e => (e.textContent = m.unit));
  const go = dlg.querySelector('#payGo'), wa = dlg.querySelector('#payWa'), test = dlg.querySelector('#payTest'), err = dlg.querySelector('#payErr');
  const what = m.pass ? `a ${m.days}-day 2-3D Carving pass (${inr(amount)})` : `the 2-3D download (${inr(amount)}) for "${name}"`;
  wa.href = `mailto:${CONFIG.email}?subject=${encodeURIComponent('2-3D purchase')}&body=${encodeURIComponent(`Hi, I'd like to buy ${what}.`)}`;
  go.hidden = !CONFIG.razorpayKey; wa.hidden = !!CONFIG.razorpayKey;
  dlg.querySelector('#payNote').textContent = CONFIG.razorpayKey
    ? 'UPI, cards and netbanking. Secure payment by Razorpay.'
    : `Online payment opens soon. For now, email ${CONFIG.email} and we will send a UPI link.`;
  test.hidden = !local; err.textContent = '';
  dlg.showModal();
  return new Promise(resolve => {
    const done = v => { dlg.close(); go.onclick = test.onclick = null; dlg.onclose = null; resolve(v); };
    dlg.onclose = () => resolve(null);
    dlg.querySelector('#payX').onclick = () => done(null);
    test.onclick = () => done('local-test-' + Date.now());
    go.onclick = async () => {
      err.textContent = ''; go.disabled = true;
      try {
        await loadScript('https://checkout.razorpay.com/v1/checkout.js');
        const id = await new Promise((res, rej) => {
          const rz = new window.Razorpay({
            key: CONFIG.razorpayKey, amount: amount * 100, currency: CONFIG.currency,
            name: CONFIG.brand, description: (m.pass ? `${m.days}-day carving pass` : `3D files: ${name}`).slice(0, 250),
            theme: { color: '#c8202a' },
            handler: r => res(r.razorpay_payment_id),
            modal: { ondismiss: () => rej(new Error('Payment was cancelled.')) },
          });
          rz.on('payment.failed', e => rej(new Error(e.error?.description || 'Payment failed.')));
          rz.open();
        });
        done(id);
      } catch (e) { err.textContent = e.message; }
      finally { go.disabled = false; }
    };
  });
}
