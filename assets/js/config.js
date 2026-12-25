/* Inraa site settings. Change contact details, product links and prices here; the whole site reads from this file. */
window.INRAA = {
  company: 'Inraa Solution',
  email: 'hello@inraasolution.com',  // the only contact channel shown on the site
  hours: 'Mon–Sat, 10:00–19:00 IST',

  // Optional: URL of the AI proposal worker (see /worker/README.md).
  // Leave empty to use the built-in proposal engine, which works offline.
  aiEndpoint: '',

  // Where the Fitcheq site lives (its own repo: github.com/noormohammedj/fitcheq). Keep the trailing slash.
  fitcheqUrl: 'https://fitcheq.inraasolution.com/demo/',

  products: {
    voiceagent: {
      name: 'Inraa Voice Agent',
      url: '/voice-agent/',
      cta: 'See plans and samples',
      tagline: 'Answers your website visitors, by voice or typing',
      for: 'Any business with a website',
      pick: 'I want my website to answer visitors',
      price: 'From ₹4,999/month',
      summary: 'One line of code adds the agent to the website you already have. Visitors ask by talking or typing, it answers from the questions, prices and policies you approve, then sends their details to your team.',
      results: ['Visitors get an answer at any hour, even while you sleep', 'Enquiries arrive in the inbox your team already uses', 'Customers are answered in their own language'],
      points: ['Works with WordPress, Shopify, Wix and custom sites', 'Tested on a private link before it goes live', 'Says so and takes a message when it doesn’t know', 'A monthly report of what visitors asked'],
      plans: [['Reception', 4999, '25 approved answers, 1 language'], ['Sales', 19999, 'natural conversation, 500 voice minutes'], ['Founder', 39999, '3 languages, your own voice, 1,000 minutes']],
      terms: 'One-time setup: Reception ₹24,999, Sales ₹69,999, Founder ₹1,19,999. Three-month minimum, then cancel with 30 days’ notice. Prices exclude 18% GST.',
      next: ['Send us your website and your ten most common questions.', 'We build a free working demo on your own content within 48 hours of getting them.', 'If you like it, we agree the plan and the go-live date. If not, you owe nothing.'],
      setup: 24999,
    },
    phoneagent: {
      name: 'Inraa Phone Agent',
      url: '/phone-agent/',
      cta: 'See plans and details',
      tagline: 'Answers your business phone and takes orders',
      for: 'Businesses that sell by phone',
      pick: 'I miss calls or take orders by phone',
      price: 'Installation ₹40,599 · from ₹4,599/month',
      summary: 'An AI agent picks up your business number, talks to the customer in English, Tamil or Hindi, takes the order and reads it back. When a question needs a person, it takes the caller’s details and tells your sales team.',
      results: ['Calls get answered after hours and when your team is busy', 'Orders arrive written down, with the total and address', 'Your sales team calls back people who are waiting to buy'],
      points: ['Keep your number and forward calls to it', 'Reads every order back before placing it', 'Says it’s an AI, and never guesses a price', 'A monthly report of calls, orders and open questions'],
      plans: [['Starter', 4599, '500 call minutes'], ['Business', 11099, '1,500 call minutes'], ['High volume', 25299, '4,000 call minutes']],
      terms: 'One-time installation ₹40,599. Extra minutes ₹5.20 each. Three-month minimum, then cancel with 30 days’ notice. Prices exclude 18% GST.',
      next: ['Send us your products, prices, delivery areas and the questions callers ask most.', 'We set up the line and connect your order list, and you test it by calling.', 'It starts with the calls you miss, and takes the rest when you say so.'],
      setup: 40599,
    },
    plotskart: {
      name: 'Plotskart',
      url: 'https://plotskart.in',
      tagline: 'Plot and flat sales for real-estate developers',
      for: 'Real-estate developers',
      pick: 'I sell plots or flats',
      price: 'Free to start · Team ₹4,999/month',
      summary: 'Upload your layout drawing and Plotskart turns it into a live, colour-coded map your whole sales team shares. Book plots, take payments, send WhatsApp reminders and see profit by project.',
      results: ['No double bookings: every salesperson sees the same live map', 'Instalments come in on time because reminders go out by themselves', 'Profit per project without waiting for the accountant'],
      points: ['AI reads your layout PDF or photo into plot boxes', 'Live availability on every phone, no double booking', 'Instalments, receipts and WhatsApp/SMS reminders', 'Project profit and loss for the owner only'],
      plans: [['Free', 0, '1 login, 2 projects'], ['Team', 4999, '6 logins, 5 projects'], ['Business', 9999, '17 logins, 10 projects']],
      setup: 17999,
    },
    mandapkart: {
      name: 'Mandapkart',
      url: 'https://mandapkart.in',
      tagline: 'Online bookings for mahals and wedding venues',
      for: 'Wedding halls and venues',
      pick: 'I run a mahal or venue',
      price: 'From ₹1,999/year · zero commission',
      summary: 'List your kalyana mandapam or banquet hall with photos, rules and every charge. Families see the full bill with GST before they book, and one calendar keeps app and phone bookings from clashing.',
      results: ['More bookings from families searching online, even at night', 'Zero commission: you keep the full booking amount', 'No clashes between phone and app bookings'],
      points: ['Photos, capacity, rules and full price breakdown', 'Seasonal pricing for peak muhurtham dates', 'One calendar for app and phone bookings', 'Reach Tamil families in the Gulf, US, UK and Singapore'],
      plans: [['Local', 1999, 'per property per year'], ['Featured', 9999, 'per property per year'], ['Destination & NRI', 29999, 'per property per year']],
      yearly: true,
      setup: 0,
    },
    fitcheq: {
      name: 'Fitcheq',
      url: '', // filled from fitcheqUrl below
      tagline: 'Diet, workouts and progress for gyms',
      for: 'Gyms and fitness studios',
      pick: 'I run a gym or studio',
      price: 'From ₹2,999/month',
      summary: 'Each member gets their own diet chart, workout and classes, and ticks off every meal. Coaches see who is slipping, and owners run trainers, sessions, equipment, offers and renewals from one screen.',
      results: ['Members see their progress, so they stay and renew', 'Coaches spend time coaching, not chasing diet charts on WhatsApp', 'Renewals and dues collected without awkward calls'],
      points: ['Personal diet for 3 days back and 3 ahead', 'One-tap meal and workout logging', '“What if?” weight forecast for every member', 'Owner console for members, trainers and billing'],
      plans: [['Studio', 2999, 'up to 150 members'], ['Club', 5999, 'up to 400 members'], ['Pro', 9999, 'up to 1,000 members']],
      setup: 24999,
    },
  },
};
window.INRAA.products.fitcheq.url = window.INRAA.fitcheqUrl;
