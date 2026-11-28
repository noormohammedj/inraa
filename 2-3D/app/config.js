// 2-3D settings. Edit here.
//
// Prices (₹), set from market research (Nov 2026, about ₹85 per US$):
// - builder: floor plan → 3D. RoomSketcher charges about $20 per floor for AI conversion (≈ ₹1,700); 10% under ≈ ₹1,530 → ₹1,499.
// - carving: picture → CNC relief. JACR CNC Studio sells unlimited relief STL for $5.99/month (≈ ₹509); 10% under ≈ ₹458 → ₹449,
//            sold as a 30-day pass with unlimited panels (Vectric EasyCreate is ≈ $0.50 per relief; free tools exist).
// - plot:    layout → 3D site. No self-serve tool found; studios quote ₹12,500–37,500 for plotted-layout views and
//            ₹1.5 lakh for packages with a master-plan film. Premium, well below studios: ₹4,999 per layout.
// Running cost per sale is the payment fee (Razorpay ≈ 2% + GST); everything else runs in the visitor's browser.
export const CONFIG = {
  currency: 'INR',
  modules: {
    builder: { price: 1499, unit: 'per plan', pass: false },
    plot: { price: 4999, unit: 'per layout', pass: false },
    carving: { price: 449, unit: '30-day pass, unlimited panels', pass: true, days: 30 },
  },
  // Razorpay key ID (starts with rzp_live_ or rzp_test_). Leave empty until the Razorpay account is ready:
  // buyers are then sent to WhatsApp to pay instead. The key ID is public; never put the key SECRET here.
  razorpayKey: '',
  whatsapp: '919629843122',   // country code + number, for wa.me links
  brand: '2-3D',
};
export const price = m => CONFIG.modules[m].price;
export const inr = n => '₹' + n.toLocaleString('en-IN');
