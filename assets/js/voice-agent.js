/* Inraa voice assistant: a floating robot that talks with visitors (speech in and out, or typing),
   finds out who they are and why they came, and emails the details to the team.

   - Anyone can ask about Inraa at any point: what we do, RaaS, prices, turnaround, the team, the voice agent plans.
     Answers come only from /assets/voice/<language>.json, so they can be edited there without touching this file.
     A question with no approved answer is never guessed at: the visitor is offered to send it to the team.
     Open the robot from a page with <button data-talk> or <button data-talk="vaplans">, or link to /#talk.
   - Job seekers hear the current openings (read live from /careers/), answer a few screening questions,
     and are asked to email their portfolio.
   - Clients describe what they want built, or hear about our products, then leave contact details.
   Details are sent to LEAD_TO through FormSubmit (the same service the careers form uses).
   Voice uses the browser's own speech engine, so there is no server or API cost. Browsers without
   speech recognition (Firefox) get the same conversation by typing.

   Languages: English, Norwegian, Swedish, Danish, Finnish, Polish, Afrikaans, Arabic (right to left), Tamil, Hindi and Malayalam.
   The language is guessed in the browser from navigator.languages and the time zone (no IP lookup, nothing
   is sent anywhere to decide it). The visitor can change it in the panel; the choice is kept in localStorage
   ('iva-lang'). If the device has no voice for the language, the text stays in it and the robot speaks English.
   Every line is in the STR dictionary below.

   Add to a page:  <script src="/assets/js/config.js"></script>  <script src="/assets/js/voice-agent.js" defer></script>  */
(function () {
  if (window.__inraaVA) return;
  window.__inraaVA = true;

  var CFG = window.INRAA || {};
  var LEAD_TO = CFG.email || 'hello@inraasolution.com';
  var CAREERS_URL = '/careers/';
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  var TTS = 'speechSynthesis' in window;

  // ------------------------------------------------------------------ every scripted line, by language
  // Written by hand: no machine translation at runtime and no API keys. {name}, {mail}, {email}, {url},
  // {title}, {time}, {tz} and {x} are filled in when the line is said. A key missing in a language falls back to English.
  var STR = {
    en: {
      fab: 'Talk to Inraa’s voice assistant', tipTitle: 'Hi! Need help?', tipText: 'Tap me and just talk, I’ll answer your questions.', dismiss: 'Dismiss',
      dialog: 'Inraa voice assistant', title: 'Inraa Assistant', subTalk: 'Talk or type', subType: 'Type your answers',
      mute: 'Mute voice', unmute: 'Unmute voice', close: 'Close', mic: 'Speak', answer: 'Your answer', phTalk: 'Speak, or type here…', phType: 'Type here…', send: 'Send', lang: 'Language',
      micBlocked: 'Microphone is blocked, so please type your answers.', listening: 'Listening… speak now',
      noVoice: '', emailSpoken: 'hello at inraa solution dot com',
      greet: 'Hi, I’m the Inraa Assistant. 👋\nI can tell you about our products, help you start a project, or tell you about jobs at Inraa.\n\nFirst, what’s your name?',
      niceMeet: 'Nice to meet you, {name}. Where are you connecting from? (City and country)',
      whatBrings: 'Thanks! What brings you to Inraa today?',
      intJob: 'Looking for a job or internship', intBuild: 'I want an app or software built', intExplore: 'Just exploring your products',
      intentRetry: 'Sorry, I didn’t catch that. Are you looking for a job, do you want something built, or are you exploring our products?',
      relocNo: 'Thanks for being upfront. The role is in our Coimbatore office, five days a week, so do keep that in mind.', relocYes: 'Great.',
      bestAt: 'What are you best at?',
      sk1: 'App development (mobile or web apps)', sk2: 'Front-end / UI', sk3: 'Backend / databases', sk4: 'Data or AI', sk5: 'Testing / QA', sk6: 'Design', sk7: 'Something else',
      builtApp: 'That’s exactly what we’re looking for. Tell me briefly about an app you’ve built: what it does and what you used to build it.',
      builtOther: 'Thanks. Right now we’re specifically looking for people who are good at application development. Have you built any apps, even small or college projects? Tell me briefly.',
      askEmailJob: 'Thanks for sharing. What’s your email address, so our team can reply to you?',
      emailRetry: 'I couldn’t quite get that email. Could you type it in the box below?',
      hiring: 'Here’s what we’re hiring for right now:', readMore: 'You can read the full details on our <a href="{url}">careers page</a>.',
      hiringSpoken: 'Right now we’re hiring for {title}.',
      noOpenings: 'There are no open positions listed right now, but we’re always happy to meet good developers.',
      relocAsk: 'The role is in person at our Coimbatore office, five days a week. Are you willing to move to Coimbatore and work from the office?',
      rlYes: 'Yes, I can', rlHere: 'I’m already in Coimbatore', rlNo: 'No', yesWord: 'Yes', noWord: 'No',
      clientGreat: 'Great, we’d love to help. Which of these fits best?',
      ckWeb: 'Convert my website into an app', ckIdea: 'I have an app idea', ckExplore: 'Explore your products', kindRetry: 'Which of these fits best?',
      askUrl: 'Got it. What’s your website address?',
      askIdea: 'Exciting! Describe your idea in a sentence or two: what should the app do, and who will use it?',
      askReq: 'Thanks. What should the app do? Tell me the must-have features, for example online orders, payments, bookings or notifications.',
      platformWho: 'Who should it run on?', platformWhich: 'Which platforms do you need?',
      plBoth: 'Android and iPhone', plAndroid: 'Android only', plIos: 'iPhone only', plWeb: 'Web', plUnsure: 'Not sure yet',
      whenAsk: 'When would you like it to go live?', wh1: 'Within 1 month', wh2: '1–3 months', wh3: '3–6 months', wh4: 'No fixed date',
      offerIntro: 'Here’s what we offer. Each one is run by us and judged on the result it delivers for your business:',
      tapMore: 'Tap any of them to learn more.', offerSpoken: 'Here’s what we offer:',
      offerAsk: 'We also build custom apps and software.\n\nWould you like our team to contact you for a demo or a chat?',
      wcYes: 'Yes, please contact me', wcNo: 'No, just browsing',
      interestAsk: 'Which product interests you most, or what would you like to talk about?', custom: 'Something custom', interestedIn: 'Interested in: {x}',
      noThanks: 'No problem. You can browse everything on this site, or write to us any time at {mail}. Have a great day, {name}!',
      startOver: 'Start over',
      howContact: 'Thanks, {name}. How would you like us to contact you?', mEmail: 'Email', mPhone: 'Phone call',
      callTimeAsk: 'What’s a good time to call you? (Your local time)', tm1: 'Morning (9–12)', tm2: 'Afternoon (12–4)', tm3: 'Evening (4–7)', tm4: 'Any time',
      phoneAsk: 'What’s your phone number, with country code?',
      phoneRetry: 'I couldn’t get the full number. Could you type it below, with the country code?',
      emailAskThanks: 'Thanks. And your email address?', emailAsk: 'And your email address?',
      phoneOpt: 'Would you like to share a phone number too? Say the number, or say “skip”.', skip: 'Skip',
      needWeb: 'Convert an existing website into an app', needIdea: 'Build an app from an idea', needExplore: 'Exploring products', needProducts: 'Interested in our products',
      checkDetails: 'Please check your details',
      fName: 'Name', fLocJob: 'Current location', fRelocate: 'Willing to work from Coimbatore, 5 days a week', fSkill: 'Best at', fProjects: 'Apps you’ve built', fEmail: 'Email',
      fLoc: 'Country / city', fNeed: 'What you need', fWebsite: 'Website (if any)', fReq: 'Requirement', fPlatform: 'Platforms', fTimeline: 'Timeline', fMode: 'Contact me by',
      fCallTime: 'Best time to call ({tz})', localTime: 'your local time', fPhone: 'Phone (with country code)', optPhone: 'Phone',
      sendJob: 'Send my details', sendClient: 'Send to Inraa',
      formNote: 'Your details go only to Inraa’s team at {email}, so we can reply to you.',
      formMsgJob: 'Almost done. Please check your details below and fix anything I misheard, then tap Send.',
      formMsgClient: 'Here’s a summary of your request. Please check it, fix anything I misheard, and tap Send.',
      errName: 'Please add your name.', errEmail: 'Please check your email address.', errPhone: 'Please add a phone number so we can call you.',
      sending: 'Sending…', tryAgain: 'Try again', sendFail: 'Sorry, that didn’t send. Please try again, or email us at {mail}.',
      thanksJobApp: 'Thank you, {name}! Your details are with our team.\n\nYour next step: email your portfolio and resume to {mail}, with links to the apps you’ve built.',
      thanksJob: 'Thank you, {name}! Your details are with our team.\n\nPlease email your portfolio and resume to {mail}. Include any apps you’ve built; that’s what we look at first.',
      goodLuck: 'Good luck!',
      thanksClient: 'Thank you, {name}! Your request is with our team.',
      willCall: 'We’ll call you, usually within one working day.', willCallAt: 'We’ll call you within one working day, at the time you asked for: {time}.', willEmail: 'We’ll email you within one working day.',
      book: 'To book a call, email {mail} with a time that suits you. We take early-morning calls (India time), so Australia, New Zealand and the Gulf are easy to fit.',
      p_plotskart: 'Plot and flat sales for real-estate developers', p_mandapkart: 'Online bookings for mahals and wedding venues', p_fitcheq: 'Diet, workouts and progress for gyms',
      p_voiceagent: 'Answers your website visitors, by voice or typing', p_23d: 'Drawings to 3D in the browser for builders, plot promoters and interior designers',
    },
    nb: {
      fab: 'Snakk med Inraas taleassistent', tipTitle: 'Hei! Trenger du hjelp?', tipText: 'Trykk på meg og bare snakk, så svarer jeg på spørsmålene dine.', dismiss: 'Lukk',
      dialog: 'Inraas taleassistent', title: 'Inraa-assistenten', subTalk: 'Snakk eller skriv', subType: 'Skriv svarene dine',
      mute: 'Slå av lyd', unmute: 'Slå på lyd', close: 'Lukk', mic: 'Snakk', answer: 'Svaret ditt', phTalk: 'Snakk, eller skriv her…', phType: 'Skriv her…', send: 'Send', lang: 'Språk',
      micBlocked: 'Mikrofonen er blokkert, så skriv svarene dine.', listening: 'Lytter… snakk nå',
      noVoice: 'Denne enheten har ingen norsk stemme, så jeg snakker engelsk. Teksten blir stående på norsk.', emailSpoken: 'hello krøllalfa inraasolution punktum com',
      greet: 'Hei, jeg er Inraa-assistenten. 👋\nJeg kan fortelle om produktene våre, hjelpe deg i gang med et prosjekt eller fortelle om jobber hos Inraa.\n\nFørst: hva heter du?',
      niceMeet: 'Hyggelig å treffe deg, {name}. Hvor kobler du deg til fra? (By og land)',
      whatBrings: 'Takk! Hva bringer deg til Inraa i dag?',
      intJob: 'Jeg ser etter jobb eller praksisplass', intBuild: 'Jeg vil få laget en app eller programvare', intExplore: 'Jeg vil bare se på produktene',
      intentRetry: 'Beklager, det fikk jeg ikke med meg. Ser du etter jobb, vil du få laget noe, eller vil du se på produktene våre?',
      relocNo: 'Takk for at du er ærlig. Stillingen er på kontoret vårt i Coimbatore, fem dager i uka, så ha det i bakhodet.', relocYes: 'Flott.',
      bestAt: 'Hva er du best på?',
      sk1: 'Apputvikling (mobil- eller webapper)', sk2: 'Frontend / UI', sk3: 'Backend / databaser', sk4: 'Data eller KI', sk5: 'Testing / QA', sk6: 'Design', sk7: 'Noe annet',
      builtApp: 'Det er akkurat det vi ser etter. Fortell kort om en app du har laget: hva den gjør og hva du brukte for å lage den.',
      builtOther: 'Takk. Akkurat nå ser vi spesielt etter folk som er gode på applikasjonsutvikling. Har du laget noen apper, også små apper eller studieprosjekter? Fortell kort.',
      askEmailJob: 'Takk for at du delte. Hva er e-postadressen din, så teamet vårt kan svare deg?',
      emailRetry: 'Jeg fikk ikke helt med meg e-postadressen. Kan du skrive den i feltet nedenfor?',
      hiring: 'Dette ansetter vi til akkurat nå:', readMore: 'Du finner alle detaljene på <a href="{url}">karrieresiden</a> vår.',
      hiringSpoken: 'Akkurat nå ansetter vi til {title}.',
      noOpenings: 'Vi har ingen ledige stillinger ute akkurat nå, men vi møter alltid gjerne dyktige utviklere.',
      relocAsk: 'Stillingen er på kontoret vårt i Coimbatore, fem dager i uka. Er du villig til å flytte til Coimbatore og jobbe fra kontoret?',
      rlYes: 'Ja, det kan jeg', rlHere: 'Jeg er allerede i Coimbatore', rlNo: 'Nei', yesWord: 'Ja', noWord: 'Nei',
      clientGreat: 'Flott, vi hjelper gjerne. Hva av dette passer best?',
      ckWeb: 'Gjøre nettsiden min om til en app', ckIdea: 'Jeg har en app-idé', ckExplore: 'Se på produktene deres', kindRetry: 'Hva av dette passer best?',
      askUrl: 'Skjønner. Hva er adressen til nettsiden din?',
      askIdea: 'Spennende! Beskriv ideen med en setning eller to: hva skal appen gjøre, og hvem skal bruke den?',
      askReq: 'Takk. Hva skal appen gjøre? Fortell meg hvilke funksjoner som må være med, for eksempel nettbestilling, betaling, booking eller varsler.',
      platformWho: 'Hva skal den kjøre på?', platformWhich: 'Hvilke plattformer trenger du?',
      plBoth: 'Android og iPhone', plAndroid: 'Bare Android', plIos: 'Bare iPhone', plWeb: 'Web', plUnsure: 'Vet ikke ennå',
      whenAsk: 'Når ønsker du at den skal lanseres?', wh1: 'Innen 1 måned', wh2: '1–3 måneder', wh3: '3–6 måneder', wh4: 'Ingen fast dato',
      offerIntro: 'Dette tilbyr vi. Hvert produkt drives av oss og måles på resultatene det gir bedriften din:',
      tapMore: 'Trykk på et av dem for å lese mer.', offerSpoken: 'Dette tilbyr vi:',
      offerAsk: 'Vi lager også skreddersydde apper og programvare.\n\nVil du at teamet vårt tar kontakt for en demo eller en prat?',
      wcYes: 'Ja, ta kontakt med meg', wcNo: 'Nei, jeg bare ser meg rundt',
      interestAsk: 'Hvilket produkt er du mest interessert i, eller hva vil du snakke om?', custom: 'Noe skreddersydd', interestedIn: 'Interessert i: {x}',
      noThanks: 'Helt i orden. Du kan se alt på denne siden, eller skrive til oss når som helst på {mail}. Ha en fin dag, {name}!',
      startOver: 'Start på nytt',
      howContact: 'Takk, {name}. Hvordan vil du at vi skal kontakte deg?', mEmail: 'E-post', mPhone: 'Telefonsamtale',
      callTimeAsk: 'Når passer det å ringe deg? (Din lokale tid)', tm1: 'Formiddag (9–12)', tm2: 'Ettermiddag (12–16)', tm3: 'Kveld (16–19)', tm4: 'Når som helst',
      phoneAsk: 'Hva er telefonnummeret ditt, med landskode?',
      phoneRetry: 'Jeg fikk ikke med meg hele nummeret. Kan du skrive det nedenfor, med landskode?',
      emailAskThanks: 'Takk. Og e-postadressen din?', emailAsk: 'Og e-postadressen din?',
      phoneOpt: 'Vil du oppgi et telefonnummer også? Si nummeret, eller si «hopp over».', skip: 'Hopp over',
      needWeb: 'Gjøre en eksisterende nettside om til en app', needIdea: 'Lage en app fra en idé', needExplore: 'Ser på produkter', needProducts: 'Interessert i produktene våre',
      checkDetails: 'Sjekk opplysningene dine',
      fName: 'Navn', fLocJob: 'Nåværende bosted', fRelocate: 'Villig til å jobbe fra Coimbatore, 5 dager i uka', fSkill: 'Best på', fProjects: 'Apper du har laget', fEmail: 'E-post',
      fLoc: 'Land / by', fNeed: 'Hva du trenger', fWebsite: 'Nettside (hvis du har)', fReq: 'Behov', fPlatform: 'Plattformer', fTimeline: 'Tidsplan', fMode: 'Kontakt meg via',
      fCallTime: 'Beste tid å ringe ({tz})', localTime: 'din lokale tid', fPhone: 'Telefon (med landskode)', optPhone: 'Telefon',
      sendJob: 'Send opplysningene mine', sendClient: 'Send til Inraa',
      formNote: 'Opplysningene dine går bare til Inraas team på {email}, slik at vi kan svare deg.',
      formMsgJob: 'Nesten ferdig. Sjekk opplysningene nedenfor, rett opp noe jeg kan ha hørt feil, og trykk Send.',
      formMsgClient: 'Her er et sammendrag av forespørselen din. Sjekk den, rett opp noe jeg kan ha hørt feil, og trykk Send.',
      errName: 'Skriv inn navnet ditt.', errEmail: 'Sjekk e-postadressen din.', errPhone: 'Legg inn et telefonnummer så vi kan ringe deg.',
      sending: 'Sender…', tryAgain: 'Prøv igjen', sendFail: 'Beklager, det ble ikke sendt. Prøv igjen, eller send oss en e-post på {mail}.',
      thanksJobApp: 'Takk, {name}! Teamet vårt har fått opplysningene dine.\n\nNeste steg: send porteføljen og CV-en din til {mail}, med lenker til appene du har laget.',
      thanksJob: 'Takk, {name}! Teamet vårt har fått opplysningene dine.\n\nSend porteføljen og CV-en din til {mail}. Ta med apper du har laget; det er det vi ser på først.',
      goodLuck: 'Lykke til!',
      thanksClient: 'Takk, {name}! Teamet vårt har fått forespørselen din.',
      willCall: 'Vi ringer deg, vanligvis innen én arbeidsdag.', willCallAt: 'Vi ringer deg innen én arbeidsdag, på tidspunktet du ba om: {time}.', willEmail: 'Vi sender deg en e-post innen én arbeidsdag.',
      book: 'For å avtale en samtale, send en e-post til {mail} med et tidspunkt som passer deg. Vi tar samtaler tidlig om morgenen (indisk tid), så Australia, New Zealand og Gulfstatene er enkle å få til.',
      p_plotskart: 'Salg av tomter og leiligheter for eiendomsutviklere', p_mandapkart: 'Nettbooking for festsaler og bryllupslokaler', p_fitcheq: 'Kosthold, trening og fremgang for treningssentre',
      p_voiceagent: 'Svarer besøkende på nettsiden din, med stemme eller tekst', p_23d: 'Tegninger til 3D i nettleseren for utbyggere, tomteselgere og interiørarkitekter',
    },
    sv: {
      fab: 'Prata med Inraas röstassistent', tipTitle: 'Hej! Behöver du hjälp?', tipText: 'Tryck på mig och prata bara, så svarar jag på dina frågor.', dismiss: 'Stäng',
      dialog: 'Inraas röstassistent', title: 'Inraa-assistenten', subTalk: 'Prata eller skriv', subType: 'Skriv dina svar',
      mute: 'Stäng av ljud', unmute: 'Slå på ljud', close: 'Stäng', mic: 'Prata', answer: 'Ditt svar', phTalk: 'Prata, eller skriv här…', phType: 'Skriv här…', send: 'Skicka', lang: 'Språk',
      micBlocked: 'Mikrofonen är blockerad, så skriv gärna dina svar.', listening: 'Lyssnar… prata nu',
      noVoice: 'Den här enheten har ingen svensk röst, så jag pratar engelska. Texten står kvar på svenska.', emailSpoken: 'hello snabel-a inraasolution punkt com',
      greet: 'Hej, jag är Inraa-assistenten. 👋\nJag kan berätta om våra produkter, hjälpa dig att starta ett projekt eller berätta om jobb på Inraa.\n\nFörst, vad heter du?',
      niceMeet: 'Trevligt att träffas, {name}. Var ansluter du ifrån? (Stad och land)',
      whatBrings: 'Tack! Vad för dig till Inraa i dag?',
      intJob: 'Jag söker jobb eller praktik', intBuild: 'Jag vill få en app eller programvara byggd', intExplore: 'Jag vill bara titta på era produkter',
      intentRetry: 'Förlåt, det uppfattade jag inte. Söker du jobb, vill du få något byggt, eller tittar du på våra produkter?',
      relocNo: 'Tack för att du är ärlig. Tjänsten är på vårt kontor i Coimbatore, fem dagar i veckan, så ha det i åtanke.', relocYes: 'Toppen.',
      bestAt: 'Vad är du bäst på?',
      sk1: 'Apputveckling (mobil- eller webbappar)', sk2: 'Frontend / UI', sk3: 'Backend / databaser', sk4: 'Data eller AI', sk5: 'Testning / QA', sk6: 'Design', sk7: 'Något annat',
      builtApp: 'Det är precis det vi letar efter. Berätta kort om en app du har byggt: vad den gör och vad du använde för att bygga den.',
      builtOther: 'Tack. Just nu letar vi särskilt efter personer som är duktiga på applikationsutveckling. Har du byggt några appar, även små appar eller skolprojekt? Berätta kort.',
      askEmailJob: 'Tack för att du berättade. Vilken är din e-postadress, så att vårt team kan svara dig?',
      emailRetry: 'Jag uppfattade inte riktigt e-postadressen. Kan du skriva den i rutan nedan?',
      hiring: 'Det här rekryterar vi till just nu:', readMore: 'Du hittar alla detaljer på vår <a href="{url}">karriärsida</a>.',
      hiringSpoken: 'Just nu rekryterar vi till {title}.',
      noOpenings: 'Vi har inga lediga tjänster ute just nu, men vi träffar alltid gärna duktiga utvecklare.',
      relocAsk: 'Tjänsten är på plats på vårt kontor i Coimbatore, fem dagar i veckan. Är du beredd att flytta till Coimbatore och arbeta från kontoret?',
      rlYes: 'Ja, det kan jag', rlHere: 'Jag bor redan i Coimbatore', rlNo: 'Nej', yesWord: 'Ja', noWord: 'Nej',
      clientGreat: 'Toppen, vi hjälper gärna till. Vilket av de här passar bäst?',
      ckWeb: 'Göra om min webbplats till en app', ckIdea: 'Jag har en appidé', ckExplore: 'Titta på era produkter', kindRetry: 'Vilket av de här passar bäst?',
      askUrl: 'Uppfattat. Vilken adress har din webbplats?',
      askIdea: 'Spännande! Beskriv din idé med en eller två meningar: vad ska appen göra, och vem ska använda den?',
      askReq: 'Tack. Vad ska appen göra? Berätta vilka funktioner som är ett måste, till exempel onlinebeställningar, betalningar, bokningar eller notiser.',
      platformWho: 'Vad ska den fungera på?', platformWhich: 'Vilka plattformar behöver du?',
      plBoth: 'Android och iPhone', plAndroid: 'Bara Android', plIos: 'Bara iPhone', plWeb: 'Webb', plUnsure: 'Vet inte än',
      whenAsk: 'När vill du att den ska lanseras?', wh1: 'Inom 1 månad', wh2: '1–3 månader', wh3: '3–6 månader', wh4: 'Inget fast datum',
      offerIntro: 'Det här erbjuder vi. Varje produkt drivs av oss och bedöms efter resultatet den ger ditt företag:',
      tapMore: 'Tryck på någon av dem för att läsa mer.', offerSpoken: 'Det här erbjuder vi:',
      offerAsk: 'Vi bygger också skräddarsydda appar och programvara.\n\nVill du att vårt team kontaktar dig för en demo eller ett samtal?',
      wcYes: 'Ja, kontakta mig', wcNo: 'Nej, jag tittar bara',
      interestAsk: 'Vilken produkt är du mest intresserad av, eller vad vill du prata om?', custom: 'Något skräddarsytt', interestedIn: 'Intresserad av: {x}',
      noThanks: 'Inga problem. Du kan titta på allt på den här webbplatsen, eller skriva till oss när som helst på {mail}. Ha en fin dag, {name}!',
      startOver: 'Börja om',
      howContact: 'Tack, {name}. Hur vill du att vi kontaktar dig?', mEmail: 'E-post', mPhone: 'Telefonsamtal',
      callTimeAsk: 'När passar det att vi ringer dig? (Din lokala tid)', tm1: 'Förmiddag (9–12)', tm2: 'Eftermiddag (12–16)', tm3: 'Kväll (16–19)', tm4: 'När som helst',
      phoneAsk: 'Vilket är ditt telefonnummer, med landsnummer?',
      phoneRetry: 'Jag fick inte med hela numret. Kan du skriva det nedan, med landsnummer?',
      emailAskThanks: 'Tack. Och din e-postadress?', emailAsk: 'Och din e-postadress?',
      phoneOpt: 'Vill du lämna ett telefonnummer också? Säg numret, eller säg ”hoppa över”.', skip: 'Hoppa över',
      needWeb: 'Göra om en befintlig webbplats till en app', needIdea: 'Bygga en app utifrån en idé', needExplore: 'Tittar på produkter', needProducts: 'Intresserad av våra produkter',
      checkDetails: 'Kontrollera dina uppgifter',
      fName: 'Namn', fLocJob: 'Nuvarande ort', fRelocate: 'Beredd att arbeta från Coimbatore, 5 dagar i veckan', fSkill: 'Bäst på', fProjects: 'Appar du har byggt', fEmail: 'E-post',
      fLoc: 'Land / stad', fNeed: 'Vad du behöver', fWebsite: 'Webbplats (om du har en)', fReq: 'Behov', fPlatform: 'Plattformar', fTimeline: 'Tidsplan', fMode: 'Kontakta mig via',
      fCallTime: 'Bästa tid att ringa ({tz})', localTime: 'din lokala tid', fPhone: 'Telefon (med landsnummer)', optPhone: 'Telefon',
      sendJob: 'Skicka mina uppgifter', sendClient: 'Skicka till Inraa',
      formNote: 'Dina uppgifter går bara till Inraas team på {email}, så att vi kan svara dig.',
      formMsgJob: 'Nästan klart. Kontrollera dina uppgifter nedan, rätta det jag kan ha hört fel och tryck på Skicka.',
      formMsgClient: 'Här är en sammanfattning av din förfrågan. Kontrollera den, rätta det jag kan ha hört fel och tryck på Skicka.',
      errName: 'Fyll i ditt namn.', errEmail: 'Kontrollera din e-postadress.', errPhone: 'Fyll i ett telefonnummer så att vi kan ringa dig.',
      sending: 'Skickar…', tryAgain: 'Försök igen', sendFail: 'Tyvärr skickades det inte. Försök igen, eller mejla oss på {mail}.',
      thanksJobApp: 'Tack, {name}! Vårt team har fått dina uppgifter.\n\nNästa steg: mejla din portfolio och ditt CV till {mail}, med länkar till apparna du har byggt.',
      thanksJob: 'Tack, {name}! Vårt team har fått dina uppgifter.\n\nMejla din portfolio och ditt CV till {mail}. Ta med appar du har byggt; det är det vi tittar på först.',
      goodLuck: 'Lycka till!',
      thanksClient: 'Tack, {name}! Vårt team har fått din förfrågan.',
      willCall: 'Vi ringer dig, oftast inom en arbetsdag.', willCallAt: 'Vi ringer dig inom en arbetsdag, vid den tid du bad om: {time}.', willEmail: 'Vi mejlar dig inom en arbetsdag.',
      book: 'Mejla {mail} med en tid som passar dig för att boka ett samtal. Vi tar samtal tidigt på morgonen (indisk tid), så Australien, Nya Zeeland och Gulfstaterna är lätta att passa in.',
      p_plotskart: 'Försäljning av tomter och lägenheter för fastighetsutvecklare', p_mandapkart: 'Onlinebokning för festlokaler och bröllopslokaler', p_fitcheq: 'Kost, träning och framsteg för gym',
      p_voiceagent: 'Svarar besökare på din webbplats, med röst eller text', p_23d: 'Ritningar till 3D i webbläsaren för byggföretag, tomtsäljare och inredningsarkitekter',
    },
    da: {
      fab: 'Tal med Inraas stemmeassistent', tipTitle: 'Hej! Brug for hjælp?', tipText: 'Tryk på mig og tal bare, så svarer jeg på dine spørgsmål.', dismiss: 'Luk',
      dialog: 'Inraas stemmeassistent', title: 'Inraa-assistenten', subTalk: 'Tal eller skriv', subType: 'Skriv dine svar',
      mute: 'Slå lyd fra', unmute: 'Slå lyd til', close: 'Luk', mic: 'Tal', answer: 'Dit svar', phTalk: 'Tal, eller skriv her…', phType: 'Skriv her…', send: 'Send', lang: 'Sprog',
      micBlocked: 'Mikrofonen er blokeret, så skriv venligst dine svar.', listening: 'Lytter… tal nu',
      noVoice: 'Denne enhed har ingen dansk stemme, så jeg taler engelsk. Teksten forbliver på dansk.', emailSpoken: 'hello snabel-a inraasolution punktum com',
      greet: 'Hej, jeg er Inraa-assistenten. 👋\nJeg kan fortælle om vores produkter, hjælpe dig i gang med et projekt eller fortælle om job hos Inraa.\n\nFørst: hvad hedder du?',
      niceMeet: 'Rart at møde dig, {name}. Hvor forbinder du fra? (By og land)',
      whatBrings: 'Tak! Hvad bringer dig til Inraa i dag?',
      intJob: 'Jeg søger job eller praktik', intBuild: 'Jeg vil have bygget en app eller software', intExplore: 'Jeg kigger bare på jeres produkter',
      intentRetry: 'Undskyld, det fangede jeg ikke. Søger du job, vil du have bygget noget, eller kigger du på vores produkter?',
      relocNo: 'Tak, fordi du er ærlig. Stillingen er på vores kontor i Coimbatore, fem dage om ugen, så husk det.', relocYes: 'Super.',
      bestAt: 'Hvad er du bedst til?',
      sk1: 'Appudvikling (mobil- eller webapps)', sk2: 'Frontend / UI', sk3: 'Backend / databaser', sk4: 'Data eller AI', sk5: 'Test / QA', sk6: 'Design', sk7: 'Noget andet',
      builtApp: 'Det er præcis det, vi leder efter. Fortæl kort om en app, du har bygget: hvad den gør, og hvad du brugte til at bygge den.',
      builtOther: 'Tak. Lige nu leder vi især efter folk, der er dygtige til applikationsudvikling. Har du bygget nogen apps, også små apps eller studieprojekter? Fortæl kort.',
      askEmailJob: 'Tak, fordi du delte det. Hvad er din e-mailadresse, så vores team kan svare dig?',
      emailRetry: 'Jeg fangede ikke helt e-mailadressen. Kan du skrive den i feltet nedenfor?',
      hiring: 'Det her ansætter vi til lige nu:', readMore: 'Du kan læse alle detaljer på vores <a href="{url}">karriereside</a>.',
      hiringSpoken: 'Lige nu ansætter vi til {title}.',
      noOpenings: 'Der er ingen ledige stillinger slået op lige nu, men vi møder altid gerne dygtige udviklere.',
      relocAsk: 'Stillingen er med fremmøde på vores kontor i Coimbatore, fem dage om ugen. Er du villig til at flytte til Coimbatore og arbejde fra kontoret?',
      rlYes: 'Ja, det kan jeg', rlHere: 'Jeg bor allerede i Coimbatore', rlNo: 'Nej', yesWord: 'Ja', noWord: 'Nej',
      clientGreat: 'Super, vi hjælper gerne. Hvilken af disse passer bedst?',
      ckWeb: 'Lave min hjemmeside om til en app', ckIdea: 'Jeg har en app-idé', ckExplore: 'Se jeres produkter', kindRetry: 'Hvilken af disse passer bedst?',
      askUrl: 'Forstået. Hvad er adressen på din hjemmeside?',
      askIdea: 'Spændende! Beskriv din idé med en sætning eller to: hvad skal appen kunne, og hvem skal bruge den?',
      askReq: 'Tak. Hvad skal appen kunne? Fortæl mig de funktioner, der skal være med, for eksempel onlinebestilling, betaling, booking eller notifikationer.',
      platformWho: 'Hvad skal den køre på?', platformWhich: 'Hvilke platforme har du brug for?',
      plBoth: 'Android og iPhone', plAndroid: 'Kun Android', plIos: 'Kun iPhone', plWeb: 'Web', plUnsure: 'Ved ikke endnu',
      whenAsk: 'Hvornår skal den gerne gå i luften?', wh1: 'Inden for 1 måned', wh2: '1–3 måneder', wh3: '3–6 måneder', wh4: 'Ingen fast dato',
      offerIntro: 'Det her tilbyder vi. Hvert produkt drives af os og måles på det resultat, det giver din virksomhed:',
      tapMore: 'Tryk på et af dem for at læse mere.', offerSpoken: 'Det her tilbyder vi:',
      offerAsk: 'Vi bygger også skræddersyede apps og software.\n\nVil du have, at vores team kontakter dig for en demo eller en snak?',
      wcYes: 'Ja, kontakt mig gerne', wcNo: 'Nej, jeg kigger bare',
      interestAsk: 'Hvilket produkt er du mest interesseret i, eller hvad vil du gerne tale om?', custom: 'Noget skræddersyet', interestedIn: 'Interesseret i: {x}',
      noThanks: 'Intet problem. Du kan se alt på denne side, eller skrive til os når som helst på {mail}. Hav en god dag, {name}!',
      startOver: 'Start forfra',
      howContact: 'Tak, {name}. Hvordan vil du gerne kontaktes?', mEmail: 'E-mail', mPhone: 'Telefonopkald',
      callTimeAsk: 'Hvornår passer det at ringe til dig? (Din lokale tid)', tm1: 'Formiddag (9–12)', tm2: 'Eftermiddag (12–16)', tm3: 'Aften (16–19)', tm4: 'Når som helst',
      phoneAsk: 'Hvad er dit telefonnummer, med landekode?',
      phoneRetry: 'Jeg fik ikke hele nummeret. Kan du skrive det nedenfor, med landekode?',
      emailAskThanks: 'Tak. Og din e-mailadresse?', emailAsk: 'Og din e-mailadresse?',
      phoneOpt: 'Vil du også give et telefonnummer? Sig nummeret, eller sig »spring over«.', skip: 'Spring over',
      needWeb: 'Lave en eksisterende hjemmeside om til en app', needIdea: 'Bygge en app ud fra en idé', needExplore: 'Kigger på produkter', needProducts: 'Interesseret i vores produkter',
      checkDetails: 'Tjek dine oplysninger',
      fName: 'Navn', fLocJob: 'Nuværende bopæl', fRelocate: 'Villig til at arbejde fra Coimbatore, 5 dage om ugen', fSkill: 'Bedst til', fProjects: 'Apps, du har bygget', fEmail: 'E-mail',
      fLoc: 'Land / by', fNeed: 'Hvad du har brug for', fWebsite: 'Hjemmeside (hvis du har en)', fReq: 'Behov', fPlatform: 'Platforme', fTimeline: 'Tidsplan', fMode: 'Kontakt mig via',
      fCallTime: 'Bedste tidspunkt at ringe ({tz})', localTime: 'din lokale tid', fPhone: 'Telefon (med landekode)', optPhone: 'Telefon',
      sendJob: 'Send mine oplysninger', sendClient: 'Send til Inraa',
      formNote: 'Dine oplysninger går kun til Inraas team på {email}, så vi kan svare dig.',
      formMsgJob: 'Næsten færdig. Tjek dine oplysninger nedenfor, ret det, jeg måske har hørt forkert, og tryk Send.',
      formMsgClient: 'Her er et resumé af din forespørgsel. Tjek det, ret det, jeg måske har hørt forkert, og tryk Send.',
      errName: 'Skriv dit navn.', errEmail: 'Tjek din e-mailadresse.', errPhone: 'Skriv et telefonnummer, så vi kan ringe til dig.',
      sending: 'Sender…', tryAgain: 'Prøv igen', sendFail: 'Beklager, det blev ikke sendt. Prøv igen, eller skriv til os på {mail}.',
      thanksJobApp: 'Tak, {name}! Vores team har fået dine oplysninger.\n\nNæste skridt: send din portfolio og dit CV til {mail}, med links til de apps, du har bygget.',
      thanksJob: 'Tak, {name}! Vores team har fået dine oplysninger.\n\nSend din portfolio og dit CV til {mail}. Tag de apps med, du har bygget; det er det, vi kigger på først.',
      goodLuck: 'Held og lykke!',
      thanksClient: 'Tak, {name}! Vores team har fået din forespørgsel.',
      willCall: 'Vi ringer til dig, normalt inden for én arbejdsdag.', willCallAt: 'Vi ringer til dig inden for én arbejdsdag, på det tidspunkt, du bad om: {time}.', willEmail: 'Vi skriver til dig inden for én arbejdsdag.',
      book: 'Book et opkald ved at skrive til {mail} med et tidspunkt, der passer dig. Vi tager opkald tidligt om morgenen (indisk tid), så Australien, New Zealand og Golfstaterne er nemme at passe ind.',
      p_plotskart: 'Salg af grunde og lejligheder for ejendomsudviklere', p_mandapkart: 'Onlinebooking af festsale og bryllupslokaler', p_fitcheq: 'Kost, træning og fremskridt for fitnesscentre',
      p_voiceagent: 'Svarer besøgende på din hjemmeside, med stemme eller tekst', p_23d: 'Tegninger til 3D i browseren for bygherrer, grundsælgere og indretningsarkitekter',
    },
    fi: {
      fab: 'Puhu Inraan ääniavustajalle', tipTitle: 'Hei! Tarvitsetko apua?', tipText: 'Napauta minua ja puhu, niin vastaan kysymyksiisi.', dismiss: 'Sulje',
      dialog: 'Inraan ääniavustaja', title: 'Inraa-avustaja', subTalk: 'Puhu tai kirjoita', subType: 'Kirjoita vastauksesi',
      mute: 'Mykistä ääni', unmute: 'Ota ääni käyttöön', close: 'Sulje', mic: 'Puhu', answer: 'Vastauksesi', phTalk: 'Puhu tai kirjoita tähän…', phType: 'Kirjoita tähän…', send: 'Lähetä', lang: 'Kieli',
      micBlocked: 'Mikrofoni on estetty, joten kirjoita vastauksesi.', listening: 'Kuuntelen… puhu nyt',
      noVoice: 'Tässä laitteessa ei ole suomenkielistä ääntä, joten puhun englantia. Teksti pysyy suomeksi.', emailSpoken: 'hello ät inraasolution piste com',
      greet: 'Hei, olen Inraa-avustaja. 👋\nVoin kertoa tuotteistamme, auttaa sinua aloittamaan projektin tai kertoa työpaikoista Inraalla.\n\nEnsin: mikä sinun nimesi on?',
      niceMeet: 'Hauska tutustua, {name}. Mistä olet yhteydessä? (Kaupunki ja maa)',
      whatBrings: 'Kiitos! Mitä asiaa sinulla on Inraalle tänään?',
      intJob: 'Etsin työ- tai harjoittelupaikkaa', intBuild: 'Haluan teettää sovelluksen tai ohjelmiston', intExplore: 'Tutustun vain tuotteisiinne',
      intentRetry: 'Anteeksi, en saanut selvää. Etsitkö työtä, haluatko teettää jotain vai tutustutko tuotteisiimme?',
      relocNo: 'Kiitos rehellisyydestä. Tehtävä on Coimbatoren toimistollamme viitenä päivänä viikossa, joten pidäthän sen mielessä.', relocYes: 'Hienoa.',
      bestAt: 'Missä olet parhaimmillasi?',
      sk1: 'Sovelluskehitys (mobiili- tai verkkosovellukset)', sk2: 'Frontend / käyttöliittymät', sk3: 'Backend / tietokannat', sk4: 'Data tai tekoäly', sk5: 'Testaus / QA', sk6: 'Suunnittelu', sk7: 'Jokin muu',
      builtApp: 'Juuri tällaista haemme. Kerro lyhyesti sovelluksesta, jonka olet tehnyt: mitä se tekee ja millä teit sen.',
      builtOther: 'Kiitos. Juuri nyt etsimme erityisesti ihmisiä, jotka osaavat sovelluskehitystä. Oletko tehnyt sovelluksia, vaikka pieniä tai opiskeluprojekteja? Kerro lyhyesti.',
      askEmailJob: 'Kiitos, kun kerroit. Mikä on sähköpostiosoitteesi, jotta tiimimme voi vastata sinulle?',
      emailRetry: 'En saanut sähköpostiosoitetta aivan selville. Voisitko kirjoittaa sen alla olevaan kenttään?',
      hiring: 'Tähän rekrytoimme juuri nyt:', readMore: 'Kaikki tiedot löydät <a href="{url}">urasivultamme</a>.',
      hiringSpoken: 'Juuri nyt rekrytoimme tehtävään {title}.',
      noOpenings: 'Avoimia paikkoja ei ole juuri nyt, mutta tapaamme aina mielellämme hyviä kehittäjiä.',
      relocAsk: 'Tehtävä tehdään paikan päällä Coimbatoren toimistollamme viitenä päivänä viikossa. Oletko valmis muuttamaan Coimbatoreen ja työskentelemään toimistolta?',
      rlYes: 'Kyllä, voin', rlHere: 'Asun jo Coimbatoressa', rlNo: 'En', yesWord: 'Kyllä', noWord: 'Ei',
      clientGreat: 'Hienoa, autamme mielellämme. Mikä näistä sopii parhaiten?',
      ckWeb: 'Verkkosivustoni muuttaminen sovellukseksi', ckIdea: 'Minulla on sovellusidea', ckExplore: 'Tutustun tuotteisiinne', kindRetry: 'Mikä näistä sopii parhaiten?',
      askUrl: 'Selvä. Mikä on verkkosivustosi osoite?',
      askIdea: 'Jännittävää! Kuvaile ideasi parilla lauseella: mitä sovelluksen pitäisi tehdä ja kuka sitä käyttää?',
      askReq: 'Kiitos. Mitä sovelluksen pitäisi tehdä? Kerro välttämättömät ominaisuudet, esimerkiksi verkkotilaukset, maksut, varaukset tai ilmoitukset.',
      platformWho: 'Millä laitteilla sen pitäisi toimia?', platformWhich: 'Mitä alustoja tarvitset?',
      plBoth: 'Android ja iPhone', plAndroid: 'Vain Android', plIos: 'Vain iPhone', plWeb: 'Verkko', plUnsure: 'En tiedä vielä',
      whenAsk: 'Milloin haluaisit sen olevan käytössä?', wh1: 'Kuukauden sisällä', wh2: '1–3 kuukautta', wh3: '3–6 kuukautta', wh4: 'Ei kiinteää päivää',
      offerIntro: 'Tätä tarjoamme. Ylläpidämme jokaista itse, ja niitä arvioidaan sen mukaan, mitä tuloksia ne tuovat yrityksellesi:',
      tapMore: 'Napauta mitä tahansa lukeaksesi lisää.', offerSpoken: 'Tätä tarjoamme:',
      offerAsk: 'Teemme myös räätälöityjä sovelluksia ja ohjelmistoja.\n\nHaluatko, että tiimimme ottaa sinuun yhteyttä esittelyä tai keskustelua varten?',
      wcYes: 'Kyllä, ottakaa yhteyttä', wcNo: 'Ei, katselen vain',
      interestAsk: 'Mikä tuote kiinnostaa sinua eniten, tai mistä haluaisit keskustella?', custom: 'Jotain räätälöityä', interestedIn: 'Kiinnostuksen kohde: {x}',
      noThanks: 'Ei hätää. Voit selata kaikkea tällä sivustolla tai kirjoittaa meille milloin tahansa osoitteeseen {mail}. Mukavaa päivää, {name}!',
      startOver: 'Aloita alusta',
      howContact: 'Kiitos, {name}. Miten haluat meidän ottavan yhteyttä?', mEmail: 'Sähköposti', mPhone: 'Puhelu',
      callTimeAsk: 'Mihin aikaan sinulle voi soittaa? (Paikallista aikaa)', tm1: 'Aamupäivä (9–12)', tm2: 'Iltapäivä (12–16)', tm3: 'Ilta (16–19)', tm4: 'Milloin tahansa',
      phoneAsk: 'Mikä on puhelinnumerosi maatunnuksen kanssa?',
      phoneRetry: 'En saanut koko numeroa. Voisitko kirjoittaa sen alle maatunnuksen kanssa?',
      emailAskThanks: 'Kiitos. Entä sähköpostiosoitteesi?', emailAsk: 'Entä sähköpostiosoitteesi?',
      phoneOpt: 'Haluatko antaa myös puhelinnumeron? Sano numero tai sano ”ohita”.', skip: 'Ohita',
      needWeb: 'Olemassa olevan verkkosivuston muuttaminen sovellukseksi', needIdea: 'Sovelluksen rakentaminen ideasta', needExplore: 'Tutustuu tuotteisiin', needProducts: 'Kiinnostunut tuotteistamme',
      checkDetails: 'Tarkista tietosi',
      fName: 'Nimi', fLocJob: 'Nykyinen sijainti', fRelocate: 'Valmis työskentelemään Coimbatoressa 5 päivää viikossa', fSkill: 'Paras osaaminen', fProjects: 'Tekemäsi sovellukset', fEmail: 'Sähköposti',
      fLoc: 'Maa / kaupunki', fNeed: 'Mitä tarvitset', fWebsite: 'Verkkosivusto (jos on)', fReq: 'Tarve', fPlatform: 'Alustat', fTimeline: 'Aikataulu', fMode: 'Yhteydenottotapa',
      fCallTime: 'Paras aika soittaa ({tz})', localTime: 'paikallista aikaa', fPhone: 'Puhelin (maatunnuksen kanssa)', optPhone: 'Puhelin',
      sendJob: 'Lähetä tietoni', sendClient: 'Lähetä Inraalle',
      formNote: 'Tietosi menevät vain Inraan tiimille osoitteeseen {email}, jotta voimme vastata sinulle.',
      formMsgJob: 'Melkein valmista. Tarkista tietosi alta, korjaa kohdat, jotka kuulin väärin, ja napauta Lähetä.',
      formMsgClient: 'Tässä on yhteenveto pyynnöstäsi. Tarkista se, korjaa kohdat, jotka kuulin väärin, ja napauta Lähetä.',
      errName: 'Lisää nimesi.', errEmail: 'Tarkista sähköpostiosoitteesi.', errPhone: 'Lisää puhelinnumero, jotta voimme soittaa sinulle.',
      sending: 'Lähetetään…', tryAgain: 'Yritä uudelleen', sendFail: 'Valitettavasti lähetys epäonnistui. Yritä uudelleen tai lähetä meille sähköpostia osoitteeseen {mail}.',
      thanksJobApp: 'Kiitos, {name}! Tietosi ovat tiimillämme.\n\nSeuraava vaihe: lähetä portfoliosi ja CV:si osoitteeseen {mail} ja liitä mukaan linkit tekemiisi sovelluksiin.',
      thanksJob: 'Kiitos, {name}! Tietosi ovat tiimillämme.\n\nLähetä portfoliosi ja CV:si osoitteeseen {mail}. Liitä mukaan tekemäsi sovellukset; katsomme niitä ensimmäisenä.',
      goodLuck: 'Onnea matkaan!',
      thanksClient: 'Kiitos, {name}! Pyyntösi on tiimillämme.',
      willCall: 'Soitamme sinulle yleensä yhden arkipäivän kuluessa.', willCallAt: 'Soitamme sinulle yhden arkipäivän kuluessa toivomaasi aikaan: {time}.', willEmail: 'Lähetämme sinulle sähköpostia yhden arkipäivän kuluessa.',
      book: 'Varaa puhelu lähettämällä sähköpostia osoitteeseen {mail} ja kertomalla sinulle sopiva aika. Otamme puheluita varhain aamulla (Intian aikaa), joten Australia, Uusi-Seelanti ja Persianlahden maat on helppo sovittaa mukaan.',
      p_plotskart: 'Tonttien ja asuntojen myynti kiinteistökehittäjille', p_mandapkart: 'Verkkovaraukset juhla- ja hääpaikoille', p_fitcheq: 'Ruokavalio, treenit ja edistyminen kuntosaleille',
      p_voiceagent: 'Vastaa verkkosivustosi kävijöille puhuen tai kirjoittaen', p_23d: 'Piirustuksista 3D-malleja selaimessa rakentajille, tonttien myyjille ja sisustussuunnittelijoille',
    },
    pl: {
      fab: 'Porozmawiaj z asystentem głosowym Inraa', tipTitle: 'Cześć! Potrzebujesz pomocy?', tipText: 'Dotknij mnie i po prostu mów, odpowiem na Twoje pytania.', dismiss: 'Zamknij',
      dialog: 'Asystent głosowy Inraa', title: 'Asystent Inraa', subTalk: 'Mów lub pisz', subType: 'Wpisz swoje odpowiedzi',
      mute: 'Wycisz głos', unmute: 'Włącz głos', close: 'Zamknij', mic: 'Mów', answer: 'Twoja odpowiedź', phTalk: 'Mów lub pisz tutaj…', phType: 'Pisz tutaj…', send: 'Wyślij', lang: 'Język',
      micBlocked: 'Mikrofon jest zablokowany, więc wpisz swoje odpowiedzi.', listening: 'Słucham… mów teraz',
      noVoice: 'To urządzenie nie ma polskiego głosu, więc będę mówić po angielsku. Tekst pozostanie po polsku.', emailSpoken: 'hello małpa inraasolution kropka com',
      greet: 'Cześć, jestem asystentem Inraa. 👋\nMogę opowiedzieć o naszych produktach, pomóc Ci rozpocząć projekt albo opowiedzieć o pracy w Inraa.\n\nNa początek: jak masz na imię?',
      niceMeet: 'Miło Cię poznać, {name}. Skąd się łączysz? (Miasto i kraj)',
      whatBrings: 'Dzięki! Co Cię dziś sprowadza do Inraa?',
      intJob: 'Szukam pracy lub stażu', intBuild: 'Chcę zlecić stworzenie aplikacji lub oprogramowania', intExplore: 'Tylko przeglądam Wasze produkty',
      intentRetry: 'Przepraszam, nie udało mi się tego zrozumieć. Szukasz pracy, chcesz coś zlecić czy przeglądasz nasze produkty?',
      relocNo: 'Dzięki za szczerość. Stanowisko jest w naszym biurze w Coimbatore, pięć dni w tygodniu, więc miej to na uwadze.', relocYes: 'Świetnie.',
      bestAt: 'Co robisz najlepiej?',
      sk1: 'Tworzenie aplikacji (mobilnych lub webowych)', sk2: 'Front-end / UI', sk3: 'Backend / bazy danych', sk4: 'Dane lub AI', sk5: 'Testowanie / QA', sk6: 'Projektowanie', sk7: 'Coś innego',
      builtApp: 'Właśnie tego szukamy. Opowiedz krótko o swojej aplikacji: co robi i w czym jest zbudowana.',
      builtOther: 'Dzięki. Obecnie szukamy przede wszystkim osób, które dobrze znają się na tworzeniu aplikacji. Czy masz na koncie jakieś aplikacje, nawet małe albo projekty ze studiów? Opowiedz krótko.',
      askEmailJob: 'Dzięki, że się tym dzielisz. Jaki jest Twój adres e-mail, żeby nasz zespół mógł Ci odpowiedzieć?',
      emailRetry: 'Nie udało mi się zrozumieć adresu e-mail. Możesz wpisać go w polu poniżej?',
      hiring: 'Oto, kogo teraz zatrudniamy:', readMore: 'Wszystkie szczegóły znajdziesz na naszej <a href="{url}">stronie kariery</a>.',
      hiringSpoken: 'Obecnie rekrutujemy na stanowisko {title}.',
      noOpenings: 'W tej chwili nie mamy otwartych rekrutacji, ale zawsze chętnie poznajemy dobrych programistów.',
      relocAsk: 'Praca jest stacjonarna, w naszym biurze w Coimbatore, pięć dni w tygodniu. Czy możesz przeprowadzić się do Coimbatore i pracować z biura?',
      rlYes: 'Tak, mogę', rlHere: 'Już mieszkam w Coimbatore', rlNo: 'Nie', yesWord: 'Tak', noWord: 'Nie',
      clientGreat: 'Świetnie, chętnie pomożemy. Co pasuje najlepiej?',
      ckWeb: 'Zamiana mojej strony w aplikację', ckIdea: 'Mam pomysł na aplikację', ckExplore: 'Chcę poznać Wasze produkty', kindRetry: 'Co z tego pasuje najlepiej?',
      askUrl: 'Jasne. Jaki jest adres Twojej strony?',
      askIdea: 'Ekscytujące! Opisz swój pomysł w jednym lub dwóch zdaniach: co ma robić aplikacja i kto będzie z niej korzystać?',
      askReq: 'Dzięki. Co ma robić aplikacja? Wymień niezbędne funkcje, na przykład zamówienia online, płatności, rezerwacje lub powiadomienia.',
      platformWho: 'Na czym ma działać?', platformWhich: 'Jakich platform potrzebujesz?',
      plBoth: 'Android i iPhone', plAndroid: 'Tylko Android', plIos: 'Tylko iPhone', plWeb: 'Web', plUnsure: 'Jeszcze nie wiem',
      whenAsk: 'Kiedy aplikacja ma wystartować?', wh1: 'W ciągu miesiąca', wh2: '1–3 miesiące', wh3: '3–6 miesięcy', wh4: 'Bez ustalonej daty',
      offerIntro: 'Oto, co oferujemy. Każdy produkt prowadzimy sami i oceniamy po wynikach, jakie daje Twojej firmie:',
      tapMore: 'Dotknij dowolnego, aby dowiedzieć się więcej.', offerSpoken: 'Oto, co oferujemy:',
      offerAsk: 'Tworzymy też aplikacje i oprogramowanie na zamówienie.\n\nCzy nasz zespół ma się z Tobą skontaktować w sprawie prezentacji lub rozmowy?',
      wcYes: 'Tak, proszę o kontakt', wcNo: 'Nie, tylko przeglądam',
      interestAsk: 'Który produkt interesuje Cię najbardziej albo o czym chcesz porozmawiać?', custom: 'Coś na zamówienie', interestedIn: 'Zainteresowanie: {x}',
      noThanks: 'Nie ma sprawy. Możesz przejrzeć wszystko na tej stronie albo napisać do nas w każdej chwili na {mail}. Miłego dnia, {name}!',
      startOver: 'Zacznij od nowa',
      howContact: 'Dzięki, {name}. Jak mamy się z Tobą skontaktować?', mEmail: 'E-mail', mPhone: 'Telefon',
      callTimeAsk: 'Kiedy najlepiej do Ciebie zadzwonić? (Twój czas lokalny)', tm1: 'Rano (9–12)', tm2: 'Po południu (12–16)', tm3: 'Wieczorem (16–19)', tm4: 'O każdej porze',
      phoneAsk: 'Jaki jest Twój numer telefonu z numerem kierunkowym kraju?',
      phoneRetry: 'Nie udało mi się zapisać całego numeru. Możesz wpisać go poniżej, z numerem kierunkowym kraju?',
      emailAskThanks: 'Dzięki. A Twój adres e-mail?', emailAsk: 'A Twój adres e-mail?',
      phoneOpt: 'Chcesz też podać numer telefonu? Powiedz numer albo powiedz „pomiń”.', skip: 'Pomiń',
      needWeb: 'Zamiana istniejącej strony w aplikację', needIdea: 'Stworzenie aplikacji z pomysłu', needExplore: 'Przegląda produkty', needProducts: 'Zainteresowanie naszymi produktami',
      checkDetails: 'Sprawdź swoje dane',
      fName: 'Imię i nazwisko', fLocJob: 'Obecna lokalizacja', fRelocate: 'Gotowość do pracy w Coimbatore, 5 dni w tygodniu', fSkill: 'Najmocniejsza strona', fProjects: 'Twoje aplikacje', fEmail: 'E-mail',
      fLoc: 'Kraj / miasto', fNeed: 'Czego potrzebujesz', fWebsite: 'Strona internetowa (jeśli jest)', fReq: 'Wymagania', fPlatform: 'Platformy', fTimeline: 'Harmonogram', fMode: 'Preferowany kontakt',
      fCallTime: 'Najlepsza pora na telefon ({tz})', localTime: 'Twój czas lokalny', fPhone: 'Telefon (z numerem kierunkowym kraju)', optPhone: 'Telefon',
      sendJob: 'Wyślij moje dane', sendClient: 'Wyślij do Inraa',
      formNote: 'Twoje dane trafią wyłącznie do zespołu Inraa na adres {email}, abyśmy mogli Ci odpowiedzieć.',
      formMsgJob: 'Prawie gotowe. Sprawdź swoje dane poniżej, popraw ewentualne pomyłki i dotknij Wyślij.',
      formMsgClient: 'Oto podsumowanie Twojego zapytania. Sprawdź je, popraw ewentualne pomyłki i dotknij Wyślij.',
      errName: 'Podaj swoje imię.', errEmail: 'Sprawdź adres e-mail.', errPhone: 'Podaj numer telefonu, żebyśmy mogli zadzwonić.',
      sending: 'Wysyłanie…', tryAgain: 'Spróbuj ponownie', sendFail: 'Niestety nie udało się wysłać. Spróbuj ponownie lub napisz do nas na {mail}.',
      thanksJobApp: 'Dziękuję, {name}! Twoje dane są już u naszego zespołu.\n\nKolejny krok: wyślij portfolio i CV na {mail}, z linkami do swoich aplikacji.',
      thanksJob: 'Dziękuję, {name}! Twoje dane są już u naszego zespołu.\n\nWyślij portfolio i CV na {mail}. Dołącz swoje aplikacje; na nie patrzymy w pierwszej kolejności.',
      goodLuck: 'Powodzenia!',
      thanksClient: 'Dziękuję, {name}! Twoje zapytanie jest już u naszego zespołu.',
      willCall: 'Zadzwonimy, zwykle w ciągu jednego dnia roboczego.', willCallAt: 'Zadzwonimy w ciągu jednego dnia roboczego, o wybranej porze: {time}.', willEmail: 'Odpiszemy e-mailem w ciągu jednego dnia roboczego.',
      book: 'Aby umówić rozmowę, napisz na {mail} i podaj dogodny termin. Prowadzimy rozmowy wcześnie rano (czasu indyjskiego), więc łatwo znaleźć termin dla Australii, Nowej Zelandii i krajów Zatoki Perskiej.',
      p_plotskart: 'Sprzedaż działek i mieszkań dla deweloperów', p_mandapkart: 'Rezerwacje online sal weselnych i bankietowych', p_fitcheq: 'Dieta, treningi i postępy dla siłowni',
      p_voiceagent: 'Odpowiada gościom Twojej strony, głosem lub na piśmie', p_23d: 'Rysunki w 3D w przeglądarce dla firm budowlanych, sprzedawców działek i projektantów wnętrz',
    },
    af: {
      fab: 'Praat met Inraa se stemassistent', tipTitle: 'Hallo! Het jy hulp nodig?', tipText: 'Tik op my en praat net, ek sal jou vrae beantwoord.', dismiss: 'Maak toe',
      dialog: 'Inraa se stemassistent', title: 'Inraa-assistent', subTalk: 'Praat of tik', subType: 'Tik jou antwoorde',
      mute: 'Skakel stem af', unmute: 'Skakel stem aan', close: 'Maak toe', mic: 'Praat', answer: 'Jou antwoord', phTalk: 'Praat, of tik hier…', phType: 'Tik hier…', send: 'Stuur', lang: 'Taal',
      micBlocked: 'Die mikrofoon is geblokkeer, tik dus asseblief jou antwoorde.', listening: 'Ek luister… praat nou',
      noVoice: 'Hierdie toestel het geen Afrikaanse stem nie, so ek sal Engels praat. Die teks bly in Afrikaans.', emailSpoken: 'hello at inraasolution punt com',
      greet: 'Hallo, ek is die Inraa-assistent. 👋\nEk kan jou van ons produkte vertel, jou help om ’n projek te begin, of jou van werk by Inraa vertel.\n\nEerstens, wat is jou naam?',
      niceMeet: 'Aangename kennis, {name}. Van waar af koppel jy? (Stad en land)',
      whatBrings: 'Dankie! Wat bring jou vandag na Inraa?',
      intJob: 'Ek soek werk of ’n internskap', intBuild: 'Ek wil ’n app of sagteware laat bou', intExplore: 'Ek kyk net na julle produkte',
      intentRetry: 'Jammer, ek het dit nie mooi gehoor nie. Soek jy werk, wil jy iets laat bou, of kyk jy na ons produkte?',
      relocNo: 'Dankie dat jy eerlik is. Die pos is by ons kantoor in Coimbatore, vyf dae per week, so hou dit asseblief in gedagte.', relocYes: 'Uitstekend.',
      bestAt: 'Waarmee is jy die beste?',
      sk1: 'App-ontwikkeling (mobiele of webapps)', sk2: 'Front-end / UI', sk3: 'Backend / databasisse', sk4: 'Data of KI', sk5: 'Toetsing / QA', sk6: 'Ontwerp', sk7: 'Iets anders',
      builtApp: 'Dis presies waarna ons soek. Vertel my kortliks van ’n app wat jy gebou het: wat dit doen en waarmee jy dit gebou het.',
      builtOther: 'Dankie. Op die oomblik soek ons spesifiek mense wat goed is met app-ontwikkeling. Het jy al apps gebou, selfs klein apps of universiteitsprojekte? Vertel my kortliks.',
      askEmailJob: 'Dankie dat jy dit gedeel het. Wat is jou e-posadres, sodat ons span jou kan antwoord?',
      emailRetry: 'Ek kon nie die e-posadres mooi hoor nie. Kan jy dit in die blokkie hieronder tik?',
      hiring: 'Hiervoor werf ons tans aan:', readMore: 'Jy kan al die besonderhede op ons <a href="{url}">loopbaanblad</a> lees.',
      hiringSpoken: 'Op die oomblik werf ons aan vir {title}.',
      noOpenings: 'Daar is tans geen poste geadverteer nie, maar ons ontmoet altyd graag goeie ontwikkelaars.',
      relocAsk: 'Die pos is persoonlik by ons kantoor in Coimbatore, vyf dae per week. Is jy bereid om na Coimbatore te trek en van die kantoor af te werk?',
      rlYes: 'Ja, ek kan', rlHere: 'Ek is reeds in Coimbatore', rlNo: 'Nee', yesWord: 'Ja', noWord: 'Nee',
      clientGreat: 'Uitstekend, ons help graag. Watter een pas die beste?',
      ckWeb: 'Omskep my webwerf in ’n app', ckIdea: 'Ek het ’n app-idee', ckExplore: 'Kyk na julle produkte', kindRetry: 'Watter een van hierdie pas die beste?',
      askUrl: 'Reg so. Wat is jou webwerf se adres?',
      askIdea: 'Opwindend! Beskryf jou idee in een of twee sinne: wat moet die app doen, en wie gaan dit gebruik?',
      askReq: 'Dankie. Wat moet die app doen? Noem die funksies wat moet wees, byvoorbeeld aanlynbestellings, betalings, besprekings of kennisgewings.',
      platformWho: 'Waarop moet dit werk?', platformWhich: 'Watter platforms het jy nodig?',
      plBoth: 'Android en iPhone', plAndroid: 'Net Android', plIos: 'Net iPhone', plWeb: 'Web', plUnsure: 'Nog nie seker nie',
      whenAsk: 'Wanneer wil jy hê dit moet regstreeks gaan?', wh1: 'Binne 1 maand', wh2: '1–3 maande', wh3: '3–6 maande', wh4: 'Geen vaste datum',
      offerIntro: 'Dit is wat ons bied. Ons bestuur elkeen self, en dit word gemeet aan die resultate wat dit vir jou besigheid lewer:',
      tapMore: 'Tik op enige een om meer te lees.', offerSpoken: 'Dit is wat ons bied:',
      offerAsk: 'Ons bou ook pasgemaakte apps en sagteware.\n\nWil jy hê ons span moet jou kontak vir ’n demonstrasie of ’n gesprek?',
      wcYes: 'Ja, kontak my asseblief', wcNo: 'Nee, ek kyk net rond',
      interestAsk: 'Watter produk interesseer jou die meeste, of waaroor wil jy gesels?', custom: 'Iets pasgemaak', interestedIn: 'Belangstelling: {x}',
      noThanks: 'Geen probleem nie. Jy kan alles op hierdie webwerf bekyk, of enige tyd aan ons skryf by {mail}. Lekker dag, {name}!',
      startOver: 'Begin oor',
      howContact: 'Dankie, {name}. Hoe wil jy hê moet ons jou kontak?', mEmail: 'E-pos', mPhone: 'Oproep',
      callTimeAsk: 'Wanneer is ’n goeie tyd om jou te bel? (Jou plaaslike tyd)', tm1: 'Oggend (9–12)', tm2: 'Middag (12–16)', tm3: 'Aand (16–19)', tm4: 'Enige tyd',
      phoneAsk: 'Wat is jou telefoonnommer, met die landkode?',
      phoneRetry: 'Ek kon nie die hele nommer kry nie. Kan jy dit hieronder tik, met die landkode?',
      emailAskThanks: 'Dankie. En jou e-posadres?', emailAsk: 'En jou e-posadres?',
      phoneOpt: 'Wil jy ook ’n telefoonnommer gee? Sê die nommer, of sê “slaan oor”.', skip: 'Slaan oor',
      needWeb: 'Omskep ’n bestaande webwerf in ’n app', needIdea: 'Bou ’n app uit ’n idee', needExplore: 'Kyk na produkte', needProducts: 'Belangstelling in ons produkte',
      checkDetails: 'Gaan asseblief jou besonderhede na',
      fName: 'Naam', fLocJob: 'Huidige ligging', fRelocate: 'Bereid om in Coimbatore te werk, 5 dae per week', fSkill: 'Beste vaardigheid', fProjects: 'Apps wat jy gebou het', fEmail: 'E-pos',
      fLoc: 'Land / stad', fNeed: 'Wat jy nodig het', fWebsite: 'Webwerf (indien enige)', fReq: 'Vereiste', fPlatform: 'Platforms', fTimeline: 'Tydlyn', fMode: 'Kontak my per',
      fCallTime: 'Beste tyd om te bel ({tz})', localTime: 'jou plaaslike tyd', fPhone: 'Telefoon (met landkode)', optPhone: 'Telefoon',
      sendJob: 'Stuur my besonderhede', sendClient: 'Stuur na Inraa',
      formNote: 'Jou besonderhede gaan net na Inraa se span by {email}, sodat ons jou kan antwoord.',
      formMsgJob: 'Amper klaar. Gaan jou besonderhede hieronder na, maak reg wat ek dalk verkeerd gehoor het, en tik dan Stuur.',
      formMsgClient: 'Hier is ’n opsomming van jou versoek. Gaan dit na, maak reg wat ek dalk verkeerd gehoor het, en tik Stuur.',
      errName: 'Voeg asseblief jou naam by.', errEmail: 'Gaan asseblief jou e-posadres na.', errPhone: 'Voeg asseblief ’n telefoonnommer by sodat ons jou kan bel.',
      sending: 'Stuur tans…', tryAgain: 'Probeer weer', sendFail: 'Jammer, dit het nie gestuur nie. Probeer weer, of e-pos ons by {mail}.',
      thanksJobApp: 'Dankie, {name}! Ons span het jou besonderhede.\n\nJou volgende stap: e-pos jou portefeulje en CV na {mail}, met skakels na die apps wat jy gebou het.',
      thanksJob: 'Dankie, {name}! Ons span het jou besonderhede.\n\nE-pos asseblief jou portefeulje en CV na {mail}. Sluit enige apps in wat jy gebou het; daarna kyk ons eerste.',
      goodLuck: 'Sterkte!',
      thanksClient: 'Dankie, {name}! Ons span het jou versoek.',
      willCall: 'Ons sal jou bel, gewoonlik binne een werksdag.', willCallAt: 'Ons sal jou binne een werksdag bel, op die tyd wat jy gevra het: {time}.', willEmail: 'Ons sal jou binne een werksdag e-pos.',
      book: 'Om ’n oproep te bespreek, e-pos {mail} met ’n tyd wat jou pas. Ons neem vroegoggend-oproepe (Indiese tyd), so Australië, Nieu-Seeland en die Golfstate is maklik om in te pas.',
      p_plotskart: 'Erf- en woonstelverkope vir eiendomsontwikkelaars', p_mandapkart: 'Aanlynbesprekings vir troulokale en onthaalsale', p_fitcheq: 'Dieet, oefensessies en vordering vir gimnasiums',
      p_voiceagent: 'Beantwoord jou webwerf se besoekers, met stem of teks', p_23d: 'Tekeninge na 3D in die blaaier vir bouers, erfverkopers en binneversierders',
    },
    ar: {
      fab: 'تحدّث مع المساعد الصوتي من إنرا', tipTitle: 'مرحبًا! هل تحتاج إلى مساعدة؟', tipText: 'اضغط عليّ وتحدّث، وسأجيب عن أسئلتك.', dismiss: 'إغلاق',
      dialog: 'المساعد الصوتي من إنرا', title: 'مساعد إنرا', subTalk: 'تحدّث أو اكتب', subType: 'اكتب إجاباتك',
      mute: 'كتم الصوت', unmute: 'تشغيل الصوت', close: 'إغلاق', mic: 'تحدّث', answer: 'إجابتك', phTalk: 'تحدّث، أو اكتب هنا…', phType: 'اكتب هنا…', send: 'إرسال', lang: 'اللغة',
      micBlocked: 'الميكروفون محظور، لذا يرجى كتابة إجاباتك.', listening: 'أستمع إليك… تحدّث الآن',
      noVoice: 'لا يتوفر صوت عربي على هذا الجهاز، لذا سأتحدث بالإنجليزية. سيبقى النص بالعربية.', emailSpoken: 'هلو آت إنرا سوليوشن دوت كوم',
      greet: 'مرحبًا، أنا مساعد إنرا. 👋\nيمكنني أن أخبرك عن منتجاتنا، أو أساعدك في بدء مشروع، أو أخبرك عن الوظائف في إنرا.\n\nأولًا، ما اسمك؟',
      niceMeet: 'سعدت بالتعرف إليك يا {name}. من أين تتصل بنا؟ (المدينة والدولة)',
      whatBrings: 'شكرًا! ما الذي أتى بك إلى إنرا اليوم؟',
      intJob: 'أبحث عن وظيفة أو تدريب', intBuild: 'أريد تطوير تطبيق أو برنامج', intExplore: 'أتصفح منتجاتكم فقط',
      intentRetry: 'عذرًا، لم أفهم ذلك. هل تبحث عن وظيفة، أم تريد تطوير شيء ما، أم تتصفح منتجاتنا؟',
      relocNo: 'شكرًا على صراحتك. الوظيفة في مكتبنا في كويمباتور، خمسة أيام في الأسبوع، فيرجى أخذ ذلك في الاعتبار.', relocYes: 'رائع.',
      bestAt: 'ما أكثر ما تجيده؟',
      sk1: 'تطوير التطبيقات (للجوال أو الويب)', sk2: 'الواجهات الأمامية / UI', sk3: 'الأنظمة الخلفية / قواعد البيانات', sk4: 'البيانات أو الذكاء الاصطناعي', sk5: 'الاختبار / QA', sk6: 'التصميم', sk7: 'شيء آخر',
      builtApp: 'هذا بالضبط ما نبحث عنه. أخبرني باختصار عن تطبيق بنيته: ماذا يفعل، وما الأدوات التي استخدمتها لبنائه.',
      builtOther: 'شكرًا. نبحث حاليًا تحديدًا عن أشخاص يجيدون تطوير التطبيقات. هل بنيت أي تطبيقات، حتى لو كانت صغيرة أو مشاريع جامعية؟ أخبرني باختصار.',
      askEmailJob: 'شكرًا على مشاركتك. ما بريدك الإلكتروني، حتى يتمكن فريقنا من الرد عليك؟',
      emailRetry: 'لم أتمكن من التقاط البريد الإلكتروني بدقة. هل يمكنك كتابته في المربع أدناه؟',
      hiring: 'هذه الوظائف المتاحة لدينا الآن:', readMore: 'يمكنك قراءة التفاصيل كاملة في <a href="{url}">صفحة الوظائف</a>.',
      hiringSpoken: 'نحن نوظّف الآن لوظيفة {title}.',
      noOpenings: 'لا توجد وظائف معلنة حاليًا، لكن يسعدنا دائمًا التعرف إلى المطورين المتميزين.',
      relocAsk: 'الوظيفة حضورية في مكتبنا في كويمباتور، خمسة أيام في الأسبوع. هل أنت مستعد للانتقال إلى كويمباتور والعمل من المكتب؟',
      rlYes: 'نعم، أستطيع', rlHere: 'أنا في كويمباتور بالفعل', rlNo: 'لا', yesWord: 'نعم', noWord: 'لا',
      clientGreat: 'رائع، يسعدنا أن نساعدك. أيّ مما يلي يناسبك أكثر؟',
      ckWeb: 'تحويل موقعي الإلكتروني إلى تطبيق', ckIdea: 'لديّ فكرة تطبيق', ckExplore: 'استكشاف منتجاتكم', kindRetry: 'أيّ مما يلي يناسبك أكثر؟',
      askUrl: 'فهمت. ما عنوان موقعك الإلكتروني؟',
      askIdea: 'رائع! صف فكرتك في جملة أو جملتين: ماذا يجب أن يفعل التطبيق، ومن سيستخدمه؟',
      askReq: 'شكرًا. ماذا يجب أن يفعل التطبيق؟ أخبرني بالميزات الأساسية، مثل الطلبات عبر الإنترنت أو المدفوعات أو الحجوزات أو الإشعارات.',
      platformWho: 'على أي أجهزة يجب أن يعمل؟', platformWhich: 'ما المنصات التي تحتاجها؟',
      plBoth: 'أندرويد وآيفون', plAndroid: 'أندرويد فقط', plIos: 'آيفون فقط', plWeb: 'الويب', plUnsure: 'لست متأكدًا بعد',
      whenAsk: 'متى تودّ إطلاقه؟', wh1: 'خلال شهر', wh2: 'من شهر إلى 3 أشهر', wh3: 'من 3 إلى 6 أشهر', wh4: 'لا يوجد موعد محدد',
      offerIntro: 'هذا ما نقدمه. ندير كل منتج بأنفسنا، ونقيسه بالنتائج التي يحققها لعملك:',
      tapMore: 'اضغط على أي منها لمعرفة المزيد.', offerSpoken: 'هذا ما نقدمه:',
      offerAsk: 'نطوّر أيضًا تطبيقات وبرامج مخصصة.\n\nهل تودّ أن يتواصل معك فريقنا لعرض توضيحي أو محادثة؟',
      wcYes: 'نعم، تواصلوا معي', wcNo: 'لا، أتصفح فقط',
      interestAsk: 'أي منتج يهمك أكثر، أو عمّ تودّ أن نتحدث؟', custom: 'حل مخصص', interestedIn: 'مهتم بـ: {x}',
      noThanks: 'لا مشكلة. يمكنك تصفح كل شيء على هذا الموقع، أو مراسلتنا في أي وقت على {mail}. أتمنى لك يومًا سعيدًا يا {name}!',
      startOver: 'البدء من جديد',
      howContact: 'شكرًا يا {name}. كيف تفضّل أن نتواصل معك؟', mEmail: 'البريد الإلكتروني', mPhone: 'مكالمة هاتفية',
      callTimeAsk: 'ما الوقت المناسب للاتصال بك؟ (بتوقيتك المحلي)', tm1: 'صباحًا (9–12)', tm2: 'بعد الظهر (12–4)', tm3: 'مساءً (4–7)', tm4: 'أي وقت',
      phoneAsk: 'ما رقم هاتفك مع رمز الدولة؟',
      phoneRetry: 'لم أتمكن من التقاط الرقم كاملًا. هل يمكنك كتابته أدناه مع رمز الدولة؟',
      emailAskThanks: 'شكرًا. وما بريدك الإلكتروني؟', emailAsk: 'وما بريدك الإلكتروني؟',
      phoneOpt: 'هل تودّ مشاركة رقم هاتف أيضًا؟ قل الرقم، أو قل «تخطي».', skip: 'تخطي',
      needWeb: 'تحويل موقع إلكتروني قائم إلى تطبيق', needIdea: 'بناء تطبيق من فكرة', needExplore: 'يستكشف المنتجات', needProducts: 'مهتم بمنتجاتنا',
      checkDetails: 'يرجى مراجعة بياناتك',
      fName: 'الاسم', fLocJob: 'الموقع الحالي', fRelocate: 'مستعد للعمل من كويمباتور، 5 أيام في الأسبوع', fSkill: 'أبرز مهاراتك', fProjects: 'التطبيقات التي بنيتها', fEmail: 'البريد الإلكتروني',
      fLoc: 'الدولة / المدينة', fNeed: 'ما تحتاجه', fWebsite: 'الموقع الإلكتروني (إن وجد)', fReq: 'المتطلبات', fPlatform: 'المنصات', fTimeline: 'الجدول الزمني', fMode: 'تواصلوا معي عبر',
      fCallTime: 'أفضل وقت للاتصال ({tz})', localTime: 'توقيتك المحلي', fPhone: 'الهاتف (مع رمز الدولة)', optPhone: 'الهاتف',
      sendJob: 'إرسال بياناتي', sendClient: 'إرسال إلى إنرا',
      formNote: 'تصل بياناتك إلى فريق إنرا فقط على {email}، حتى نتمكن من الرد عليك.',
      formMsgJob: 'أوشكنا على الانتهاء. يرجى مراجعة بياناتك أدناه وتصحيح أي شيء أخطأت في سماعه، ثم اضغط إرسال.',
      formMsgClient: 'إليك ملخص طلبك. يرجى مراجعته وتصحيح أي شيء أخطأت في سماعه، ثم اضغط إرسال.',
      errName: 'يرجى إضافة اسمك.', errEmail: 'يرجى التحقق من بريدك الإلكتروني.', errPhone: 'يرجى إضافة رقم هاتف حتى نتمكن من الاتصال بك.',
      sending: 'جارٍ الإرسال…', tryAgain: 'حاول مرة أخرى', sendFail: 'عذرًا، لم يتم الإرسال. يرجى المحاولة مرة أخرى، أو مراسلتنا على {mail}.',
      thanksJobApp: 'شكرًا يا {name}! وصلت بياناتك إلى فريقنا.\n\nخطوتك التالية: أرسل ملف أعمالك وسيرتك الذاتية إلى {mail}، مع روابط للتطبيقات التي بنيتها.',
      thanksJob: 'شكرًا يا {name}! وصلت بياناتك إلى فريقنا.\n\nيرجى إرسال ملف أعمالك وسيرتك الذاتية إلى {mail}. أضف أي تطبيقات بنيتها؛ فهذا أول ما ننظر إليه.',
      goodLuck: 'بالتوفيق!',
      thanksClient: 'شكرًا يا {name}! وصل طلبك إلى فريقنا.',
      willCall: 'سنتصل بك، عادةً خلال يوم عمل واحد.', willCallAt: 'سنتصل بك خلال يوم عمل واحد، في الوقت الذي طلبته: {time}.', willEmail: 'سنراسلك عبر البريد الإلكتروني خلال يوم عمل واحد.',
      book: 'لحجز مكالمة، راسلنا على {mail} مع الوقت الذي يناسبك. نستقبل المكالمات في الصباح الباكر (بتوقيت الهند)، لذا يسهل ترتيب المواعيد مع أستراليا ونيوزيلندا ودول الخليج.',
      p_plotskart: 'بيع الأراضي والشقق للمطورين العقاريين', p_mandapkart: 'حجوزات إلكترونية لقاعات الأفراح والمناسبات', p_fitcheq: 'التغذية والتمارين ومتابعة التقدم للصالات الرياضية',
      p_voiceagent: 'يجيب زوار موقعك بالصوت أو الكتابة', p_23d: 'تحويل المخططات إلى 3D في المتصفح للمقاولين ومسوّقي الأراضي ومصممي الديكور الداخلي',
    },
    ta: {
      fab: 'இன்ரா குரல் உதவியாளருடன் பேசுங்கள்', tipTitle: 'வணக்கம்! உதவி வேண்டுமா?', tipText: 'என்னைத் தொட்டுப் பேசுங்கள், உங்கள் கேள்விகளுக்குப் பதில் சொல்கிறேன்.', dismiss: 'மூடு',
      dialog: 'இன்ரா குரல் உதவியாளர்', title: 'இன்ரா உதவியாளர்', subTalk: 'பேசுங்கள் அல்லது தட்டச்சு செய்யுங்கள்', subType: 'உங்கள் பதில்களைத் தட்டச்சு செய்யுங்கள்',
      mute: 'குரலை அணை', unmute: 'குரலை இயக்கு', close: 'மூடு', mic: 'பேசுங்கள்', answer: 'உங்கள் பதில்', phTalk: 'பேசுங்கள், அல்லது இங்கே தட்டச்சு செய்யுங்கள்…', phType: 'இங்கே தட்டச்சு செய்யுங்கள்…', send: 'அனுப்பு', lang: 'மொழி',
      micBlocked: 'மைக்ரோஃபோன் தடுக்கப்பட்டுள்ளது, எனவே உங்கள் பதில்களைத் தட்டச்சு செய்யுங்கள்.', listening: 'கேட்கிறேன்… இப்போது பேசுங்கள்',
      noVoice: 'இந்தச் சாதனத்தில் தமிழ்க் குரல் இல்லை, எனவே ஆங்கிலத்தில் பேசுகிறேன். எழுத்து தமிழிலேயே இருக்கும்.', emailSpoken: 'ஹலோ அட் இன்ரா சொல்யூஷன் டாட் காம்',
      greet: 'வணக்கம், நான் இன்ரா உதவியாளர். 👋\nஎங்கள் தயாரிப்புகளைப் பற்றிச் சொல்லலாம், உங்கள் திட்டத்தைத் தொடங்க உதவலாம், அல்லது இன்ராவில் உள்ள வேலைவாய்ப்புகளைப் பற்றிச் சொல்லலாம்.\n\nமுதலில், உங்கள் பெயர் என்ன?',
      niceMeet: 'உங்களைச் சந்தித்ததில் மகிழ்ச்சி, {name}. நீங்கள் எங்கிருந்து இணைகிறீர்கள்? (நகரம் மற்றும் நாடு)',
      whatBrings: 'நன்றி! இன்று இன்ராவுக்கு எதற்காக வந்தீர்கள்?',
      intJob: 'வேலை அல்லது இன்டர்ன்ஷிப் தேடுகிறேன்', intBuild: 'ஒரு ஆப் அல்லது மென்பொருள் உருவாக்க வேண்டும்', intExplore: 'உங்கள் தயாரிப்புகளைப் பார்க்கிறேன்',
      intentRetry: 'மன்னிக்கவும், சரியாகப் புரியவில்லை. நீங்கள் வேலை தேடுகிறீர்களா, ஏதாவது உருவாக்க வேண்டுமா, அல்லது எங்கள் தயாரிப்புகளைப் பார்க்கிறீர்களா?',
      relocNo: 'வெளிப்படையாகச் சொன்னதற்கு நன்றி. இந்தப் பணி எங்கள் கோயம்புத்தூர் அலுவலகத்தில், வாரத்தில் ஐந்து நாட்கள்; அதை நினைவில் கொள்ளுங்கள்.', relocYes: 'அருமை.',
      bestAt: 'நீங்கள் எதில் சிறந்தவர்?',
      sk1: 'ஆப் டெவலப்மென்ட் (மொபைல் அல்லது வெப் ஆப்ஸ்)', sk2: 'ஃபிரண்ட்-எண்ட் / UI', sk3: 'பேக்எண்ட் / டேட்டாபேஸ்', sk4: 'டேட்டா அல்லது AI', sk5: 'டெஸ்டிங் / QA', sk6: 'டிசைன்', sk7: 'வேறு ஏதாவது',
      builtApp: 'நாங்கள் தேடுவது இதுதான். நீங்கள் உருவாக்கிய ஒரு ஆப் பற்றிச் சுருக்கமாகச் சொல்லுங்கள்: அது என்ன செய்கிறது, எதைப் பயன்படுத்தி உருவாக்கினீர்கள்.',
      builtOther: 'நன்றி. இப்போது ஆப் டெவலப்மென்ட்டில் திறமையானவர்களையே குறிப்பாகத் தேடுகிறோம். சிறிய ஆப்ஸ் அல்லது கல்லூரி ப்ராஜெக்ட்கள் உட்பட, ஏதாவது ஆப் உருவாக்கியிருக்கிறீர்களா? சுருக்கமாகச் சொல்லுங்கள்.',
      askEmailJob: 'பகிர்ந்ததற்கு நன்றி. எங்கள் குழு உங்களுக்குப் பதிலளிக்க, உங்கள் மின்னஞ்சல் முகவரி என்ன?',
      emailRetry: 'மின்னஞ்சல் முகவரி சரியாகப் புரியவில்லை. கீழே உள்ள பெட்டியில் தட்டச்சு செய்ய முடியுமா?',
      hiring: 'இப்போது நாங்கள் ஆட்களைத் தேடும் பணி:', readMore: 'முழு விவரங்களை எங்கள் <a href="{url}">வேலைவாய்ப்புப் பக்கத்தில்</a> படிக்கலாம்.',
      hiringSpoken: 'இப்போது {title} பணிக்கு ஆட்களைத் தேடுகிறோம்.',
      noOpenings: 'இப்போது காலியிடங்கள் எதுவும் அறிவிக்கப்படவில்லை, ஆனால் திறமையான டெவலப்பர்களைச் சந்திப்பதில் எப்போதும் மகிழ்ச்சி.',
      relocAsk: 'இந்தப் பணி எங்கள் கோயம்புத்தூர் அலுவலகத்தில் நேரில், வாரத்தில் ஐந்து நாட்கள். கோயம்புத்தூருக்கு வந்து அலுவலகத்திலிருந்து வேலை செய்யத் தயாரா?',
      rlYes: 'ஆம், முடியும்', rlHere: 'நான் ஏற்கனவே கோயம்புத்தூரில் இருக்கிறேன்', rlNo: 'இல்லை', yesWord: 'ஆம்', noWord: 'இல்லை',
      clientGreat: 'அருமை, உதவுவதில் மகிழ்ச்சி. இவற்றில் எது மிகவும் பொருந்துகிறது?',
      ckWeb: 'என் வெப்சைட்டை ஆப்பாக மாற்ற வேண்டும்', ckIdea: 'என்னிடம் ஒரு ஆப் யோசனை உள்ளது', ckExplore: 'உங்கள் தயாரிப்புகளைப் பார்க்க', kindRetry: 'இவற்றில் எது மிகவும் பொருந்துகிறது?',
      askUrl: 'சரி. உங்கள் வெப்சைட் முகவரி என்ன?',
      askIdea: 'அருமை! உங்கள் யோசனையை ஒன்றிரண்டு வாக்கியங்களில் சொல்லுங்கள்: ஆப் என்ன செய்ய வேண்டும், யார் பயன்படுத்துவார்கள்?',
      askReq: 'நன்றி. ஆப் என்ன செய்ய வேண்டும்? அவசியமான அம்சங்களைச் சொல்லுங்கள், உதாரணமாக ஆன்லைன் ஆர்டர், பணம் செலுத்துதல், முன்பதிவு அல்லது அறிவிப்புகள்.',
      platformWho: 'எதில் இயங்க வேண்டும்?', platformWhich: 'எந்தத் தளங்கள் தேவை?',
      plBoth: 'ஆண்ட்ராய்டு மற்றும் ஐபோன்', plAndroid: 'ஆண்ட்ராய்டு மட்டும்', plIos: 'ஐபோன் மட்டும்', plWeb: 'வெப்', plUnsure: 'இன்னும் முடிவு செய்யவில்லை',
      whenAsk: 'எப்போது பயன்பாட்டுக்கு வர வேண்டும்?', wh1: '1 மாதத்திற்குள்', wh2: '1–3 மாதங்கள்', wh3: '3–6 மாதங்கள்', wh4: 'குறிப்பிட்ட தேதி இல்லை',
      offerIntro: 'நாங்கள் வழங்குபவை இவை. ஒவ்வொன்றையும் நாங்களே நடத்துகிறோம்; உங்கள் தொழிலுக்கு அது தரும் பலனை வைத்தே அதை மதிப்பிடுகிறோம்:',
      tapMore: 'மேலும் அறிய எதையாவது தொடுங்கள்.', offerSpoken: 'நாங்கள் வழங்குபவை:',
      offerAsk: 'உங்களுக்கென்றே தனிப்பயன் ஆப்ஸ் மற்றும் மென்பொருளும் உருவாக்குகிறோம்.\n\nடெமோ அல்லது உரையாடலுக்கு எங்கள் குழு உங்களைத் தொடர்புகொள்ள வேண்டுமா?',
      wcYes: 'ஆம், என்னைத் தொடர்புகொள்ளுங்கள்', wcNo: 'இல்லை, சும்மா பார்க்கிறேன்',
      interestAsk: 'எந்தத் தயாரிப்பு உங்களுக்கு மிகவும் ஆர்வமாக உள்ளது, அல்லது எதைப் பற்றிப் பேச விரும்புகிறீர்கள்?', custom: 'தனிப்பயன் தீர்வு', interestedIn: 'ஆர்வம்: {x}',
      noThanks: 'பரவாயில்லை. இந்தத் தளத்தில் எல்லாவற்றையும் பார்க்கலாம், அல்லது எப்போது வேண்டுமானாலும் {mail} க்கு எழுதலாம். இனிய நாள், {name}!',
      startOver: 'மீண்டும் தொடங்கு',
      howContact: 'நன்றி, {name}. உங்களை எப்படித் தொடர்புகொள்ள வேண்டும்?', mEmail: 'மின்னஞ்சல்', mPhone: 'தொலைபேசி அழைப்பு',
      callTimeAsk: 'உங்களை அழைக்க எந்த நேரம் வசதி? (உங்கள் உள்ளூர் நேரம்)', tm1: 'காலை (9–12)', tm2: 'மதியம் (12–4)', tm3: 'மாலை (4–7)', tm4: 'எந்த நேரமும்',
      phoneAsk: 'நாட்டுக் குறியீட்டுடன் உங்கள் தொலைபேசி எண் என்ன?',
      phoneRetry: 'முழு எண்ணும் கிடைக்கவில்லை. நாட்டுக் குறியீட்டுடன் கீழே தட்டச்சு செய்ய முடியுமா?',
      emailAskThanks: 'நன்றி. உங்கள் மின்னஞ்சல் முகவரி?', emailAsk: 'உங்கள் மின்னஞ்சல் முகவரி?',
      phoneOpt: 'தொலைபேசி எண்ணையும் பகிர விரும்புகிறீர்களா? எண்ணைச் சொல்லுங்கள், அல்லது “தவிர்” என்று சொல்லுங்கள்.', skip: 'தவிர்',
      needWeb: 'இருக்கும் வெப்சைட்டை ஆப்பாக மாற்றுதல்', needIdea: 'யோசனையிலிருந்து ஆப் உருவாக்குதல்', needExplore: 'தயாரிப்புகளைப் பார்க்கிறார்', needProducts: 'எங்கள் தயாரிப்புகளில் ஆர்வம்',
      checkDetails: 'உங்கள் விவரங்களைச் சரிபார்க்கவும்',
      fName: 'பெயர்', fLocJob: 'தற்போதைய இருப்பிடம்', fRelocate: 'கோயம்புத்தூரில் வாரம் 5 நாட்கள் வேலை செய்யத் தயார்', fSkill: 'சிறந்த திறன்', fProjects: 'நீங்கள் உருவாக்கிய ஆப்ஸ்', fEmail: 'மின்னஞ்சல்',
      fLoc: 'நாடு / நகரம்', fNeed: 'உங்கள் தேவை', fWebsite: 'வெப்சைட் (இருந்தால்)', fReq: 'தேவைகள்', fPlatform: 'தளங்கள்', fTimeline: 'காலக்கெடு', fMode: 'தொடர்பு முறை',
      fCallTime: 'அழைக்க சிறந்த நேரம் ({tz})', localTime: 'உங்கள் உள்ளூர் நேரம்', fPhone: 'தொலைபேசி (நாட்டுக் குறியீட்டுடன்)', optPhone: 'தொலைபேசி',
      sendJob: 'என் விவரங்களை அனுப்பு', sendClient: 'இன்ராவுக்கு அனுப்பு',
      formNote: 'உங்களுக்குப் பதிலளிப்பதற்காக, உங்கள் விவரங்கள் {email} இல் உள்ள இன்ரா குழுவுக்கு மட்டுமே செல்லும்.',
      formMsgJob: 'கிட்டத்தட்ட முடிந்தது. கீழே உங்கள் விவரங்களைச் சரிபார்த்து, நான் தவறாகக் கேட்டதைத் திருத்தி, அனுப்பு என்பதைத் தொடுங்கள்.',
      formMsgClient: 'உங்கள் கோரிக்கையின் சுருக்கம் இதோ. சரிபார்த்து, நான் தவறாகக் கேட்டதைத் திருத்தி, அனுப்பு என்பதைத் தொடுங்கள்.',
      errName: 'உங்கள் பெயரைச் சேர்க்கவும்.', errEmail: 'உங்கள் மின்னஞ்சல் முகவரியைச் சரிபார்க்கவும்.', errPhone: 'உங்களை அழைக்க ஒரு தொலைபேசி எண்ணைச் சேர்க்கவும்.',
      sending: 'அனுப்புகிறது…', tryAgain: 'மீண்டும் முயலவும்', sendFail: 'மன்னிக்கவும், அனுப்ப முடியவில்லை. மீண்டும் முயலவும், அல்லது {mail} க்கு மின்னஞ்சல் அனுப்பவும்.',
      thanksJobApp: 'நன்றி, {name}! உங்கள் விவரங்கள் எங்கள் குழுவிடம் உள்ளன.\n\nஅடுத்த படி: நீங்கள் உருவாக்கிய ஆப்ஸ்களின் இணைப்புகளுடன், உங்கள் போர்ட்ஃபோலியோ மற்றும் ரெஸ்யூமை {mail} க்கு அனுப்புங்கள்.',
      thanksJob: 'நன்றி, {name}! உங்கள் விவரங்கள் எங்கள் குழுவிடம் உள்ளன.\n\nஉங்கள் போர்ட்ஃபோலியோ மற்றும் ரெஸ்யூமை {mail} க்கு அனுப்புங்கள். நீங்கள் உருவாக்கிய ஆப்ஸ்களைச் சேர்க்கவும்; நாங்கள் முதலில் பார்ப்பது அதைத்தான்.',
      goodLuck: 'வாழ்த்துகள்!',
      thanksClient: 'நன்றி, {name}! உங்கள் கோரிக்கை எங்கள் குழுவிடம் உள்ளது.',
      willCall: 'பொதுவாக ஒரு வேலை நாளுக்குள் உங்களை அழைப்போம்.', willCallAt: 'நீங்கள் கேட்ட நேரத்தில் ({time}), ஒரு வேலை நாளுக்குள் உங்களை அழைப்போம்.', willEmail: 'ஒரு வேலை நாளுக்குள் உங்களுக்கு மின்னஞ்சல் அனுப்புவோம்.',
      book: 'அழைப்பை முன்பதிவு செய்ய, உங்களுக்கு வசதியான நேரத்துடன் {mail} க்கு மின்னஞ்சல் அனுப்புங்கள். நாங்கள் அதிகாலை அழைப்புகளை (இந்திய நேரம்) ஏற்கிறோம், எனவே ஆஸ்திரேலியா, நியூசிலாந்து மற்றும் வளைகுடா நாடுகளுக்கு நேரம் ஒதுக்குவது எளிது.',
      p_plotskart: 'ரியல் எஸ்டேட் டெவலப்பர்களுக்கான மனை மற்றும் ஃபிளாட் விற்பனை', p_mandapkart: 'மஹால்கள் மற்றும் திருமண மண்டபங்களுக்கான ஆன்லைன் முன்பதிவு', p_fitcheq: 'ஜிம்களுக்கான டயட், உடற்பயிற்சி மற்றும் முன்னேற்றக் கண்காணிப்பு',
      p_voiceagent: 'உங்கள் வெப்சைட் பார்வையாளர்களுக்குக் குரலிலும் எழுத்திலும் பதில் சொல்லும்', p_23d: 'கட்டுநர்கள், மனை விற்பனையாளர்கள் மற்றும் இன்டீரியர் டிசைனர்களுக்கு, பிரவுசரிலேயே வரைபடங்களை 3D ஆக மாற்றுதல்',
    },
    hi: {
      fab: 'Inraa के वॉइस असिस्टेंट से बात करें', tipTitle: 'नमस्ते! मदद चाहिए?', tipText: 'मुझ पर टैप करके बोलिए, मैं आपके सवालों के जवाब दूँगा।', dismiss: 'हटाएँ',
      dialog: 'Inraa वॉइस असिस्टेंट', title: 'Inraa असिस्टेंट', subTalk: 'बोलिए या लिखिए', subType: 'अपने जवाब लिखिए',
      mute: 'आवाज़ बंद करें', unmute: 'आवाज़ चालू करें', close: 'बंद करें', mic: 'बोलिए', answer: 'आपका जवाब', phTalk: 'बोलिए, या यहाँ लिखिए…', phType: 'यहाँ लिखिए…', send: 'भेजें', lang: 'भाषा',
      micBlocked: 'माइक्रोफ़ोन बंद है, इसलिए कृपया अपने जवाब लिखिए।', listening: 'सुन रहा हूँ… अब बोलिए',
      noVoice: 'इस डिवाइस में हिंदी आवाज़ नहीं है, इसलिए मैं अंग्रेज़ी में बोलूँगा। लिखा हुआ हिंदी में ही रहेगा।', emailSpoken: 'hello ऐट inraa solution डॉट com',
      greet: 'नमस्ते, मैं Inraa असिस्टेंट हूँ। 👋\nमैं हमारे प्रोडक्ट के बारे में बता सकता हूँ, प्रोजेक्ट शुरू करने में मदद कर सकता हूँ, या Inraa में नौकरियों की जानकारी दे सकता हूँ।\n\nपहले, आपका नाम क्या है?',
      niceMeet: 'आपसे मिलकर खुशी हुई, {name}। आप कहाँ से बात कर रहे हैं? (शहर और देश)',
      whatBrings: 'धन्यवाद! आज Inraa पर कैसे आना हुआ?',
      intJob: 'मुझे नौकरी या इंटर्नशिप चाहिए', intBuild: 'मुझे ऐप या सॉफ़्टवेयर बनवाना है', intExplore: 'बस आपके प्रोडक्ट देख रहे हैं',
      intentRetry: 'माफ़ कीजिए, समझ नहीं पाया। आपको नौकरी चाहिए, कुछ बनवाना है, या हमारे प्रोडक्ट देखने हैं?',
      relocNo: 'साफ़ बताने के लिए धन्यवाद। यह काम हमारे कोयंबटूर ऑफ़िस में, हफ़्ते में पाँच दिन है, इसका ध्यान रखिएगा।', relocYes: 'बढ़िया।',
      bestAt: 'आप किस काम में सबसे अच्छे हैं?',
      sk1: 'ऐप डेवलपमेंट (मोबाइल या वेब)', sk2: 'फ्रंट-एंड / UI', sk3: 'बैकएंड / डेटाबेस', sk4: 'डेटा या AI', sk5: 'टेस्टिंग / QA', sk6: 'डिज़ाइन', sk7: 'कुछ और',
      builtApp: 'हमें ठीक यही चाहिए। अपने बनाए किसी ऐप के बारे में थोड़े में बताइए: वह क्या करता है और आपने उसे किससे बनाया।',
      builtOther: 'धन्यवाद। अभी हमें खास तौर पर ऐप डेवलपमेंट में अच्छे लोग चाहिए। क्या आपने कोई ऐप बनाया है, चाहे छोटा या कॉलेज प्रोजेक्ट ही हो? थोड़े में बताइए।',
      askEmailJob: 'बताने के लिए धन्यवाद। आपका ईमेल पता क्या है, ताकि हमारी टीम जवाब दे सके?',
      emailRetry: 'ईमेल ठीक से समझ नहीं आया। क्या आप उसे नीचे लिख सकते हैं?',
      hiring: 'अभी हम इसके लिए भर्ती कर रहे हैं:', readMore: 'पूरी जानकारी हमारे <a href="{url}">करियर पेज</a> पर है।',
      hiringSpoken: 'अभी हम {title} के लिए भर्ती कर रहे हैं।',
      noOpenings: 'अभी कोई पद खाली नहीं है, लेकिन अच्छे डेवलपर्स से मिलकर हमें हमेशा खुशी होती है।',
      relocAsk: 'यह काम हमारे कोयंबटूर ऑफ़िस में, हफ़्ते में पाँच दिन है। क्या आप कोयंबटूर आकर ऑफ़िस से काम करने को तैयार हैं?',
      rlYes: 'हाँ, आ सकता/सकती हूँ', rlHere: 'मैं कोयंबटूर में ही हूँ', rlNo: 'नहीं', yesWord: 'हाँ', noWord: 'नहीं',
      clientGreat: 'बढ़िया, हमें मदद करके खुशी होगी। इनमें से क्या सही है?',
      ckWeb: 'मेरी वेबसाइट को ऐप बनाना है', ckIdea: 'मेरे पास ऐप का आइडिया है', ckExplore: 'आपके प्रोडक्ट देखने हैं', kindRetry: 'इनमें से क्या सही है?',
      askUrl: 'समझ गया। आपकी वेबसाइट का पता क्या है?',
      askIdea: 'बहुत खूब! एक-दो वाक्यों में बताइए: ऐप क्या करेगा, और उसे कौन इस्तेमाल करेगा?',
      askReq: 'धन्यवाद। ऐप को क्या करना चाहिए? ज़रूरी सुविधाएँ बताइए, जैसे ऑनलाइन ऑर्डर, पेमेंट, बुकिंग या नोटिफ़िकेशन।',
      platformWho: 'यह किस पर चलना चाहिए?', platformWhich: 'आपको कौन से प्लेटफ़ॉर्म चाहिए?',
      plBoth: 'Android और iPhone', plAndroid: 'सिर्फ़ Android', plIos: 'सिर्फ़ iPhone', plWeb: 'वेब', plUnsure: 'अभी तय नहीं',
      whenAsk: 'आप इसे कब तक शुरू करना चाहते हैं?', wh1: '1 महीने में', wh2: '1–3 महीने', wh3: '3–6 महीने', wh4: 'कोई तय तारीख नहीं',
      offerIntro: 'हम ये प्रोडक्ट और सेवाएँ देते हैं। हर एक को हम खुद चलाते हैं और आपके बिज़नेस को मिले नतीजे से परखते हैं:',
      tapMore: 'ज़्यादा जानने के लिए किसी पर भी टैप करें।', offerSpoken: 'हम ये देते हैं:',
      offerAsk: 'हम आपकी ज़रूरत के हिसाब से ऐप और सॉफ़्टवेयर भी बनाते हैं।\n\nक्या हमारी टीम डेमो या बातचीत के लिए आपसे संपर्क करे?',
      wcYes: 'हाँ, मुझसे संपर्क करें', wcNo: 'नहीं, बस देख रहे हैं',
      interestAsk: 'आपको किस प्रोडक्ट में सबसे ज़्यादा रुचि है, या आप किस बारे में बात करना चाहेंगे?', custom: 'कुछ अलग बनवाना है', interestedIn: 'रुचि: {x}',
      noThanks: 'कोई बात नहीं। आप इस साइट पर सब कुछ देख सकते हैं, या कभी भी {mail} पर लिख सकते हैं। आपका दिन शुभ हो, {name}!',
      startOver: 'फिर से शुरू करें',
      howContact: 'धन्यवाद, {name}। हम आपसे कैसे संपर्क करें?', mEmail: 'ईमेल', mPhone: 'फ़ोन कॉल',
      callTimeAsk: 'आपको कॉल करने का सही समय क्या है? (आपका स्थानीय समय)', tm1: 'सुबह (9–12)', tm2: 'दोपहर (12–4)', tm3: 'शाम (4–7)', tm4: 'कभी भी',
      phoneAsk: 'देश के कोड के साथ आपका फ़ोन नंबर क्या है?',
      phoneRetry: 'पूरा नंबर समझ नहीं आया। क्या आप उसे देश के कोड के साथ नीचे लिख सकते हैं?',
      emailAskThanks: 'धन्यवाद। और आपका ईमेल पता?', emailAsk: 'और आपका ईमेल पता?',
      phoneOpt: 'क्या आप फ़ोन नंबर भी देना चाहेंगे? नंबर बोलिए, या “छोड़ें” कहिए।', skip: 'छोड़ें',
      needWeb: 'मौजूदा वेबसाइट को ऐप में बदलना', needIdea: 'आइडिया से ऐप बनवाना', needExplore: 'प्रोडक्ट देख रहे हैं', needProducts: 'हमारे प्रोडक्ट में रुचि',
      checkDetails: 'कृपया अपनी जानकारी जाँच लें',
      fName: 'नाम', fLocJob: 'अभी कहाँ रहते हैं', fRelocate: 'कोयंबटूर से हफ़्ते में 5 दिन काम करने को तैयार', fSkill: 'सबसे अच्छा काम', fProjects: 'आपके बनाए ऐप', fEmail: 'ईमेल',
      fLoc: 'देश / शहर', fNeed: 'आपको क्या चाहिए', fWebsite: 'वेबसाइट (अगर हो)', fReq: 'ज़रूरत', fPlatform: 'प्लेटफ़ॉर्म', fTimeline: 'समय', fMode: 'संपर्क का तरीका',
      fCallTime: 'कॉल का सही समय ({tz})', localTime: 'आपका स्थानीय समय', fPhone: 'फ़ोन (देश के कोड के साथ)', optPhone: 'फ़ोन',
      sendJob: 'मेरी जानकारी भेजें', sendClient: 'Inraa को भेजें',
      formNote: 'आपकी जानकारी सिर्फ़ Inraa की टीम को {email} पर जाती है, ताकि हम जवाब दे सकें।',
      formMsgJob: 'बस हो गया। नीचे अपनी जानकारी जाँचिए, मुझसे कुछ गलत सुना गया हो तो ठीक कीजिए, फिर भेजिए।',
      formMsgClient: 'यह आपके अनुरोध का सार है। कृपया जाँचिए, मुझसे कुछ गलत सुना गया हो तो ठीक कीजिए, फिर भेजिए।',
      errName: 'कृपया अपना नाम लिखिए।', errEmail: 'कृपया अपना ईमेल पता जाँचिए।', errPhone: 'कृपया फ़ोन नंबर लिखिए ताकि हम आपको कॉल कर सकें।',
      sending: 'भेज रहे हैं…', tryAgain: 'फिर से कोशिश करें', sendFail: 'माफ़ कीजिए, यह भेजा नहीं जा सका। फिर से कोशिश करें, या हमें {mail} पर ईमेल करें।',
      thanksJobApp: 'धन्यवाद, {name}! आपकी जानकारी हमारी टीम को मिल गई है।\n\nअगला कदम: अपना पोर्टफोलियो और रिज़्यूमे, अपने बनाए ऐप के लिंक के साथ, {mail} पर भेजिए।',
      thanksJob: 'धन्यवाद, {name}! आपकी जानकारी हमारी टीम को मिल गई है।\n\nकृपया अपना पोर्टफोलियो और रिज़्यूमे {mail} पर भेजिए। अपने बनाए ऐप भी शामिल कीजिए; हम सबसे पहले वही देखते हैं।',
      goodLuck: 'शुभकामनाएँ!',
      thanksClient: 'धन्यवाद, {name}! आपका अनुरोध हमारी टीम को मिल गया है।',
      willCall: 'हम आमतौर पर एक कार्य दिवस में आपको कॉल करेंगे।', willCallAt: 'हम एक कार्य दिवस में, आपके बताए समय पर कॉल करेंगे: {time}।', willEmail: 'हम एक कार्य दिवस में आपको ईमेल करेंगे।',
      book: 'कॉल तय करने के लिए, अपना सुविधाजनक समय {mail} पर लिखकर भेजिए। हम सुबह जल्दी (भारतीय समय) भी कॉल लेते हैं, इसलिए ऑस्ट्रेलिया, न्यूज़ीलैंड और खाड़ी देशों के लिए समय मिलाना आसान है।',
      p_plotskart: 'रियल एस्टेट डेवलपर्स के लिए प्लॉट और फ़्लैट की बिक्री', p_mandapkart: 'शादी के हॉल और महलों के लिए ऑनलाइन बुकिंग', p_fitcheq: 'जिम के लिए डाइट, वर्कआउट और प्रोग्रेस',
      p_voiceagent: 'आपकी वेबसाइट पर ग्राहकों के सवालों के जवाब देने वाला वॉइस एजेंट', p_23d: 'बिल्डर, प्लॉट प्रमोटर और इंटीरियर डिज़ाइनर के लिए ब्राउज़र में ड्रॉइंग से 3D',
    },
    ml: {
      fab: 'Inraa-യുടെ വോയ്സ് അസിസ്റ്റന്റിനോട് സംസാരിക്കൂ', tipTitle: 'ഹായ്! സഹായം വേണോ?', tipText: 'എന്നെ ടാപ്പ് ചെയ്ത് സംസാരിക്കൂ, നിങ്ങളുടെ ചോദ്യങ്ങൾക്ക് ഞാൻ ഉത്തരം തരാം.', dismiss: 'അടയ്ക്കുക',
      dialog: 'Inraa വോയ്സ് അസിസ്റ്റന്റ്', title: 'Inraa അസിസ്റ്റന്റ്', subTalk: 'സംസാരിക്കൂ, അല്ലെങ്കിൽ എഴുതൂ', subType: 'ഉത്തരങ്ങൾ എഴുതൂ',
      mute: 'ശബ്ദം നിർത്തുക', unmute: 'ശബ്ദം ഓണാക്കുക', close: 'അടയ്ക്കുക', mic: 'സംസാരിക്കൂ', answer: 'നിങ്ങളുടെ ഉത്തരം', phTalk: 'സംസാരിക്കൂ, അല്ലെങ്കിൽ എഴുതൂ…', phType: 'ഇവിടെ എഴുതൂ…', send: 'അയയ്ക്കുക', lang: 'ഭാഷ',
      micBlocked: 'മൈക്രോഫോൺ ലഭ്യമല്ല, ദയവായി ഉത്തരങ്ങൾ എഴുതൂ.', listening: 'കേൾക്കുന്നു… ഇപ്പോൾ സംസാരിക്കൂ',
      noVoice: 'ഈ ഉപകരണത്തിൽ മലയാളം ശബ്ദമില്ല, അതിനാൽ ഞാൻ ഇംഗ്ലീഷിൽ സംസാരിക്കും. എഴുത്ത് മലയാളത്തിൽ തന്നെ തുടരും.', emailSpoken: 'hello അറ്റ് inraa solution ഡോട്ട് com',
      greet: 'നമസ്കാരം, ഞാൻ Inraa അസിസ്റ്റന്റ്. 👋\nഞങ്ങളുടെ ഉൽപ്പന്നങ്ങളെക്കുറിച്ച് പറയാം, പ്രോജക്ട് തുടങ്ങാൻ സഹായിക്കാം, അല്ലെങ്കിൽ Inraa-യിലെ ജോലികളെക്കുറിച്ച് പറയാം.\n\nആദ്യം, നിങ്ങളുടെ പേരെന്താണ്?',
      niceMeet: 'പരിചയപ്പെട്ടതിൽ സന്തോഷം, {name}. നിങ്ങൾ എവിടെ നിന്നാണ്? (നഗരവും രാജ്യവും)',
      whatBrings: 'നന്ദി! ഇന്ന് Inraa-യിൽ എന്തിനാണ് വന്നത്?',
      intJob: 'എനിക്ക് ജോലിയോ ഇന്റേൺഷിപ്പോ വേണം', intBuild: 'എനിക്ക് ആപ്പോ സോഫ്റ്റ്‌വെയറോ വേണം', intExplore: 'ഉൽപ്പന്നങ്ങൾ നോക്കുന്നു',
      intentRetry: 'ക്ഷമിക്കണം, മനസ്സിലായില്ല. നിങ്ങൾക്ക് ജോലി വേണോ, എന്തെങ്കിലും നിർമ്മിക്കണോ, അതോ ഞങ്ങളുടെ ഉൽപ്പന്നങ്ങൾ കാണണോ?',
      relocNo: 'തുറന്നുപറഞ്ഞതിന് നന്ദി. ഈ ജോലി ഞങ്ങളുടെ കോയമ്പത്തൂർ ഓഫീസിൽ ആഴ്ചയിൽ അഞ്ച് ദിവസമാണ്, അത് ഓർമ്മയിൽ വയ്ക്കണേ.', relocYes: 'കൊള്ളാം.',
      bestAt: 'നിങ്ങൾ ഏറ്റവും മികച്ചത് എന്തിലാണ്?',
      sk1: 'ആപ്പ് ഡെവലപ്മെന്റ് (മൊബൈൽ അല്ലെങ്കിൽ വെബ്)', sk2: 'ഫ്രണ്ട്-എൻഡ് / UI', sk3: 'ബാക്കെൻഡ് / ഡാറ്റാബേസ്', sk4: 'ഡാറ്റ അല്ലെങ്കിൽ AI', sk5: 'ടെസ്റ്റിംഗ് / QA', sk6: 'ഡിസൈൻ', sk7: 'മറ്റെന്തെങ്കിലും',
      builtApp: 'ഞങ്ങൾ അന്വേഷിക്കുന്നത് അതുതന്നെ. നിങ്ങൾ നിർമ്മിച്ച ഒരു ആപ്പിനെക്കുറിച്ച് ചുരുക്കി പറയൂ: അത് എന്ത് ചെയ്യുന്നു, എന്ത് ഉപയോഗിച്ചാണ് നിർമ്മിച്ചത്.',
      builtOther: 'നന്ദി. ഇപ്പോൾ ആപ്പ് ഡെവലപ്മെന്റിൽ മികവുള്ളവരെയാണ് പ്രത്യേകിച്ച് അന്വേഷിക്കുന്നത്. ചെറുതോ കോളേജ് പ്രോജക്ടോ ആയാലും, ഏതെങ്കിലും ആപ്പ് നിർമ്മിച്ചിട്ടുണ്ടോ? ചുരുക്കി പറയൂ.',
      askEmailJob: 'പങ്കുവച്ചതിന് നന്ദി. ഞങ്ങളുടെ ടീമിന് മറുപടി നൽകാൻ, നിങ്ങളുടെ ഇമെയിൽ വിലാസം എന്താണ്?',
      emailRetry: 'ഇമെയിൽ ശരിക്ക് മനസ്സിലായില്ല. താഴെ എഴുതാമോ?',
      hiring: 'ഇപ്പോൾ ഞങ്ങൾ ആളെ എടുക്കുന്നത് ഇതിനാണ്:', readMore: 'മുഴുവൻ വിവരങ്ങളും ഞങ്ങളുടെ <a href="{url}">കരിയർ പേജിൽ</a> വായിക്കാം.',
      hiringSpoken: 'ഇപ്പോൾ ഞങ്ങൾ {title} തസ്തികയിലേക്ക് ആളെ എടുക്കുന്നു.',
      noOpenings: 'ഇപ്പോൾ ഒഴിവുകളൊന്നും ഇല്ല, എങ്കിലും നല്ല ഡെവലപ്പർമാരെ പരിചയപ്പെടാൻ എപ്പോഴും സന്തോഷമാണ്.',
      relocAsk: 'ഈ ജോലി ഞങ്ങളുടെ കോയമ്പത്തൂർ ഓഫീസിൽ ആഴ്ചയിൽ അഞ്ച് ദിവസമാണ്. കോയമ്പത്തൂരിലേക്ക് മാറി ഓഫീസിൽ ജോലി ചെയ്യാൻ തയ്യാറാണോ?',
      rlYes: 'അതെ, തയ്യാറാണ്', rlHere: 'ഞാൻ കോയമ്പത്തൂരിൽ തന്നെയാണ്', rlNo: 'ഇല്ല', yesWord: 'അതെ', noWord: 'ഇല്ല',
      clientGreat: 'കൊള്ളാം, സഹായിക്കാൻ സന്തോഷം. ഇതിൽ ഏതാണ് യോജിക്കുന്നത്?',
      ckWeb: 'എന്റെ വെബ്സൈറ്റ് ആപ്പാക്കണം', ckIdea: 'എനിക്കൊരു ആപ്പ് ആശയമുണ്ട്', ckExplore: 'നിങ്ങളുടെ ഉൽപ്പന്നങ്ങൾ കാണണം', kindRetry: 'ഇതിൽ ഏതാണ് യോജിക്കുന്നത്?',
      askUrl: 'മനസ്സിലായി. നിങ്ങളുടെ വെബ്സൈറ്റ് വിലാസം എന്താണ്?',
      askIdea: 'കൊള്ളാം! ഒന്നോ രണ്ടോ വാക്യത്തിൽ പറയൂ: ആപ്പ് എന്ത് ചെയ്യണം, ആരാണ് ഉപയോഗിക്കുക?',
      askReq: 'നന്ദി. ആപ്പ് എന്ത് ചെയ്യണം? ഓൺലൈൻ ഓർഡർ, പേയ്മെന്റ്, ബുക്കിംഗ്, നോട്ടിഫിക്കേഷൻ പോലെ നിർബന്ധമായും വേണ്ട സൗകര്യങ്ങൾ പറയൂ.',
      platformWho: 'ഇത് എന്തിലാണ് പ്രവർത്തിക്കേണ്ടത്?', platformWhich: 'ഏതൊക്കെ പ്ലാറ്റ്ഫോം വേണം?',
      plBoth: 'Android-ഉം iPhone-ഉം', plAndroid: 'Android മാത്രം', plIos: 'iPhone മാത്രം', plWeb: 'വെബ്', plUnsure: 'തീരുമാനിച്ചിട്ടില്ല',
      whenAsk: 'എപ്പോൾ തുടങ്ങാനാണ് ആഗ്രഹം?', wh1: '1 മാസത്തിനുള്ളിൽ', wh2: '1–3 മാസം', wh3: '3–6 മാസം', wh4: 'നിശ്ചിത തീയതിയില്ല',
      offerIntro: 'ഞങ്ങൾ നൽകുന്നത് ഇവയാണ്. ഓരോന്നും ഞങ്ങൾ തന്നെ നടത്തുന്നു, നിങ്ങളുടെ ബിസിനസിന് കിട്ടുന്ന ഫലം കൊണ്ടാണ് അളക്കുന്നത്:',
      tapMore: 'കൂടുതൽ അറിയാൻ ഏതിലെങ്കിലും ടാപ്പ് ചെയ്യൂ.', offerSpoken: 'ഞങ്ങൾ നൽകുന്നത് ഇവയാണ്:',
      offerAsk: 'ആവശ്യാനുസരണം ആപ്പുകളും സോഫ്റ്റ്‌വെയറും ഞങ്ങൾ നിർമ്മിക്കുന്നു.\n\nഡെമോയ്ക്കോ സംസാരിക്കാനോ ഞങ്ങളുടെ ടീം നിങ്ങളെ ബന്ധപ്പെടട്ടെ?',
      wcYes: 'ശരി, എന്നെ ബന്ധപ്പെടൂ', wcNo: 'വേണ്ട, വെറുതെ നോക്കുന്നു',
      interestAsk: 'ഏത് ഉൽപ്പന്നത്തിലാണ് കൂടുതൽ താൽപ്പര്യം, അല്ലെങ്കിൽ എന്തിനെക്കുറിച്ചാണ് സംസാരിക്കേണ്ടത്?', custom: 'പ്രത്യേകം നിർമ്മിക്കാൻ', interestedIn: 'താൽപ്പര്യം: {x}',
      noThanks: 'സാരമില്ല. ഈ സൈറ്റിൽ എല്ലാം കാണാം, അല്ലെങ്കിൽ എപ്പോൾ വേണമെങ്കിലും {mail} എന്നതിലേക്ക് എഴുതാം. നല്ല ദിവസം ആശംസിക്കുന്നു, {name}!',
      startOver: 'വീണ്ടും തുടങ്ങാം',
      howContact: 'നന്ദി, {name}. നിങ്ങളെ എങ്ങനെ ബന്ധപ്പെടണം?', mEmail: 'ഇമെയിൽ', mPhone: 'ഫോൺ കോൾ',
      callTimeAsk: 'വിളിക്കാൻ നല്ല സമയം ഏതാണ്? (നിങ്ങളുടെ പ്രാദേശിക സമയം)', tm1: 'രാവിലെ (9–12)', tm2: 'ഉച്ചയ്ക്ക് (12–4)', tm3: 'വൈകിട്ട് (4–7)', tm4: 'എപ്പോൾ വേണമെങ്കിലും',
      phoneAsk: 'രാജ്യത്തിന്റെ കോഡ് സഹിതം നിങ്ങളുടെ ഫോൺ നമ്പർ എന്താണ്?',
      phoneRetry: 'മുഴുവൻ നമ്പർ കിട്ടിയില്ല. രാജ്യത്തിന്റെ കോഡ് സഹിതം താഴെ എഴുതാമോ?',
      emailAskThanks: 'നന്ദി. നിങ്ങളുടെ ഇമെയിൽ വിലാസം?', emailAsk: 'നിങ്ങളുടെ ഇമെയിൽ വിലാസം?',
      phoneOpt: 'ഫോൺ നമ്പർ കൂടി തരാമോ? നമ്പർ പറയൂ, അല്ലെങ്കിൽ “ഒഴിവാക്കുക” എന്ന് പറയൂ.', skip: 'ഒഴിവാക്കുക',
      needWeb: 'നിലവിലുള്ള വെബ്സൈറ്റ് ആപ്പാക്കി മാറ്റണം', needIdea: 'ആശയത്തിൽ നിന്ന് ആപ്പ് നിർമ്മിക്കണം', needExplore: 'ഉൽപ്പന്നങ്ങൾ നോക്കുന്നു', needProducts: 'ഞങ്ങളുടെ ഉൽപ്പന്നങ്ങളിൽ താൽപ്പര്യം',
      checkDetails: 'ദയവായി വിവരങ്ങൾ പരിശോധിക്കൂ',
      fName: 'പേര്', fLocJob: 'ഇപ്പോഴത്തെ സ്ഥലം', fRelocate: 'കോയമ്പത്തൂരിൽ ആഴ്ചയിൽ 5 ദിവസം ജോലി ചെയ്യാൻ തയ്യാർ', fSkill: 'ഏറ്റവും മികച്ചത്', fProjects: 'നിങ്ങൾ നിർമ്മിച്ച ആപ്പുകൾ', fEmail: 'ഇമെയിൽ',
      fLoc: 'രാജ്യം / നഗരം', fNeed: 'നിങ്ങൾക്ക് വേണ്ടത്', fWebsite: 'വെബ്സൈറ്റ് (ഉണ്ടെങ്കിൽ)', fReq: 'ആവശ്യം', fPlatform: 'പ്ലാറ്റ്ഫോമുകൾ', fTimeline: 'സമയം', fMode: 'ബന്ധപ്പെടേണ്ട വിധം',
      fCallTime: 'വിളിക്കാൻ നല്ല സമയം ({tz})', localTime: 'നിങ്ങളുടെ പ്രാദേശിക സമയം', fPhone: 'ഫോൺ (രാജ്യ കോഡ് സഹിതം)', optPhone: 'ഫോൺ',
      sendJob: 'എന്റെ വിവരങ്ങൾ അയയ്ക്കുക', sendClient: 'Inraa-യ്ക്ക് അയയ്ക്കുക',
      formNote: 'മറുപടി നൽകാനായി നിങ്ങളുടെ വിവരങ്ങൾ Inraa ടീമിന്റെ {email} എന്ന വിലാസത്തിലേക്ക് മാത്രമേ പോകൂ.',
      formMsgJob: 'ഏകദേശം കഴിഞ്ഞു. താഴെയുള്ള വിവരങ്ങൾ പരിശോധിച്ച്, ഞാൻ തെറ്റായി കേട്ടത് തിരുത്തി, അയയ്ക്കൂ.',
      formMsgClient: 'നിങ്ങളുടെ ആവശ്യത്തിന്റെ ചുരുക്കം ഇതാ. പരിശോധിച്ച്, ഞാൻ തെറ്റായി കേട്ടത് തിരുത്തി, അയയ്ക്കൂ.',
      errName: 'ദയവായി പേര് ചേർക്കൂ.', errEmail: 'ദയവായി ഇമെയിൽ വിലാസം പരിശോധിക്കൂ.', errPhone: 'വിളിക്കാനായി ദയവായി ഫോൺ നമ്പർ ചേർക്കൂ.',
      sending: 'അയയ്ക്കുന്നു…', tryAgain: 'വീണ്ടും ശ്രമിക്കൂ', sendFail: 'ക്ഷമിക്കണം, അയയ്ക്കാനായില്ല. വീണ്ടും ശ്രമിക്കൂ, അല്ലെങ്കിൽ {mail} എന്നതിലേക്ക് ഇമെയിൽ ചെയ്യൂ.',
      thanksJobApp: 'നന്ദി, {name}! നിങ്ങളുടെ വിവരങ്ങൾ ഞങ്ങളുടെ ടീമിന് കിട്ടി.\n\nഅടുത്ത ഘട്ടം: നിങ്ങൾ നിർമ്മിച്ച ആപ്പുകളുടെ ലിങ്കുകൾ സഹിതം പോർട്ട്ഫോളിയോയും റെസ്യൂമെയും {mail} എന്നതിലേക്ക് അയയ്ക്കൂ.',
      thanksJob: 'നന്ദി, {name}! നിങ്ങളുടെ വിവരങ്ങൾ ഞങ്ങളുടെ ടീമിന് കിട്ടി.\n\nദയവായി പോർട്ട്ഫോളിയോയും റെസ്യൂമെയും {mail} എന്നതിലേക്ക് അയയ്ക്കൂ. നിങ്ങൾ നിർമ്മിച്ച ആപ്പുകളും ചേർക്കൂ; ഞങ്ങൾ ആദ്യം നോക്കുന്നത് അതാണ്.',
      goodLuck: 'എല്ലാ ആശംസകളും!',
      thanksClient: 'നന്ദി, {name}! നിങ്ങളുടെ ആവശ്യം ഞങ്ങളുടെ ടീമിന് കിട്ടി.',
      willCall: 'സാധാരണ ഒരു പ്രവൃത്തിദിവസത്തിനുള്ളിൽ ഞങ്ങൾ വിളിക്കും.', willCallAt: 'ഒരു പ്രവൃത്തിദിവസത്തിനുള്ളിൽ, നിങ്ങൾ പറഞ്ഞ സമയത്ത് ഞങ്ങൾ വിളിക്കും: {time}.', willEmail: 'ഒരു പ്രവൃത്തിദിവസത്തിനുള്ളിൽ ഞങ്ങൾ ഇമെയിൽ ചെയ്യും.',
      book: 'കോൾ ബുക്ക് ചെയ്യാൻ, നിങ്ങൾക്ക് സൗകര്യമുള്ള സമയം {mail} എന്നതിലേക്ക് എഴുതൂ. അതിരാവിലെയും (ഇന്ത്യൻ സമയം) ഞങ്ങൾ കോൾ എടുക്കും, അതിനാൽ ഓസ്ട്രേലിയ, ന്യൂസിലൻഡ്, ഗൾഫ് എന്നിവിടങ്ങളിലുള്ളവർക്കും സമയം കണ്ടെത്താൻ എളുപ്പമാണ്.',
      p_plotskart: 'റിയൽ എസ്റ്റേറ്റ് ഡെവലപ്പർമാർക്ക് പ്ലോട്ട്, ഫ്ലാറ്റ് വിൽപ്പന', p_mandapkart: 'കല്യാണ മണ്ഡപങ്ങൾക്ക് ഓൺലൈൻ ബുക്കിംഗ്', p_fitcheq: 'ജിമ്മുകൾക്ക് ഡയറ്റ്, വർക്കൗട്ട്, പുരോഗതി',
      p_voiceagent: 'നിങ്ങളുടെ വെബ്സൈറ്റിൽ ഉപഭോക്താക്കൾക്ക് ഉത്തരം നൽകുന്ന വോയ്സ് ഏജന്റ്', p_23d: 'ബിൽഡർമാർക്കും പ്ലോട്ട് പ്രൊമോട്ടർമാർക്കും ഇന്റീരിയർ ഡിസൈനർമാർക്കും ബ്രൗസറിൽ ഡ്രോയിംഗിൽ നിന്ന് 3D',
    },
  };

  // Words that help understand free speech or typing, per language. English is always checked too.
  // Keys: job, explore, build, web, idea, kindExplore, phone, contact, skip, restart, appdev (substring match);
  // yes, no (whole words); at, dot (spoken email); hi, name, place (prefixes to strip); nums (spoken digits).
  var KW = {
    en: {
      job: ['job', 'career', 'intern', 'placement', 'hiring', 'vacanc', 'opening', 'work for', 'work with you', 'join', 'fresher', 'resume', 'cv', 'apply'],
      explore: ['explor', 'product', 'offering', 'just looking', 'browsing', 'what do you', 'what you do', 'services'],
      build: ['app', 'software', 'website', 'site', 'build', 'develop', 'project', 'quote', 'idea', 'convert', 'automat', 'business', 'client', 'need'],
      web: ['website', 'site', 'convert', 'existing', 'web'], idea: ['idea', 'new', 'build', 'start'], kindExplore: ['explor', 'product', 'offering'],
      phone: ['phone', 'call', 'whatsapp', 'mobile'], contact: ['call', 'contact', 'demo', 'talk'], skip: ['skip'], restart: ['start', 'over', 'again'],
      appdev: ['app', 'android', 'ios', 'flutter', 'react', 'kotlin', 'swift', 'mobile', 'full stack', 'fullstack', 'full-stack', 'javascript', 'web app'],
      yes: ['yes', 'yeah', 'yep', 'sure', 'ok', 'okay', 'of course', 'definitely', 'willing', 'ready', 'can do', 'fine', 'absolutely', 'haan', 'already'],
      at: ['at the rate of', 'at the rate', 'at'], dot: ['dot', 'period', 'point'],
      hi: ['hi', 'hello', 'hey'], name: ['my name is', 'my name\'s', 'this is', 'i am', 'i\'m', 'it\'s', 'it is', 'call me', 'name is'],
      place: ['i am from', 'i\'m from', 'i am in', 'i\'m in', 'from', 'in', 'based in', 'connecting from', 'calling from'],
      nums: { zero: '0', oh: '0', o: '0', one: '1', two: '2', to: '2', too: '2', three: '3', four: '4', for: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9' },
    },
    nb: {
      job: ['jobb', 'stilling', 'praksis', 'karriere', 'ansett', 'søke', 'cv'], explore: ['utforsk', 'produkt', 'bare se', 'ser meg rundt', 'tjenest'],
      build: ['program', 'nettside', 'bygg', 'utvikl', 'prosjekt', 'idé', 'lage', 'laget'], web: ['nettside', 'nettsted', 'hjemmeside', 'gjøre om', 'eksisterende'],
      idea: ['idé', 'ide', 'ny'], kindExplore: ['produkt', 'utforsk'], phone: ['telefon', 'ring', 'mobil'], contact: ['kontakt', 'ring', 'demo', 'prat'],
      skip: ['hopp over', 'hopp'], restart: ['på nytt', 'igjen', 'start'], appdev: ['apputvikl', 'mobil'],
      yes: ['ja', 'jo', 'gjerne', 'sikkert', 'klart', 'absolutt', 'greit', 'kan', 'selvfølgelig'], no: ['nei', 'ikke', 'aldri'],
      at: ['krøllalfa', 'alfakrøll', 'snabel-a', 'at'], dot: ['punktum', 'prikk'], hi: ['hei', 'hallo', 'heisann'],
      name: ['jeg heter', 'mitt navn er', 'navnet mitt er', 'jeg er', 'det er'], place: ['jeg er fra', 'jeg bor i', 'fra', 'i'],
      nums: { null: '0', en: '1', ett: '1', to: '2', tre: '3', fire: '4', fem: '5', seks: '6', sju: '7', syv: '7', åtte: '8', ni: '9', pluss: '+' },
    },
    sv: {
      job: ['jobb', 'tjänst', 'praktik', 'karriär', 'anställ', 'söker arbete', 'cv'], explore: ['utforska', 'produkt', 'tittar bara', 'kollar bara', 'tjänster'],
      build: ['program', 'webbplats', 'hemsida', 'bygg', 'utveckl', 'projekt', 'idé'], web: ['webbplats', 'hemsida', 'sajt', 'göra om', 'befintlig'],
      idea: ['idé', 'ide', 'ny'], kindExplore: ['produkt', 'utforska'], phone: ['telefon', 'ring', 'mobil'], contact: ['kontakt', 'ring', 'demo', 'samtal'],
      skip: ['hoppa över', 'hoppa'], restart: ['börja om', 'igen', 'starta'], appdev: ['apputveckl', 'mobil'],
      yes: ['ja', 'javisst', 'visst', 'absolut', 'gärna', 'okej', 'kan', 'självklart'], no: ['nej', 'inte', 'aldrig'],
      at: ['snabel-a', 'snabela', 'at'], dot: ['punkt'], hi: ['hej', 'hallå', 'tjena'],
      name: ['jag heter', 'mitt namn är', 'jag är', 'det är'], place: ['jag är från', 'jag bor i', 'från', 'i'],
      nums: { noll: '0', ett: '1', en: '1', två: '2', tre: '3', fyra: '4', fem: '5', sex: '6', sju: '7', åtta: '8', nio: '9', plus: '+' },
    },
    da: {
      job: ['job', 'stilling', 'praktik', 'karriere', 'ansæt', 'cv'], explore: ['udforsk', 'produkt', 'kigger bare', 'ser mig omkring', 'tjenest'],
      build: ['program', 'software', 'hjemmeside', 'byg', 'udvikl', 'projekt', 'idé'], web: ['hjemmeside', 'websted', 'lave om', 'eksisterende'],
      idea: ['idé', 'ide', 'ny'], kindExplore: ['produkt', 'udforsk'], phone: ['telefon', 'ring', 'mobil'], contact: ['kontakt', 'ring', 'demo', 'snak'],
      skip: ['spring over', 'spring'], restart: ['forfra', 'igen', 'start'], appdev: ['appudvikl', 'mobil'],
      yes: ['ja', 'jo', 'gerne', 'sikkert', 'klart', 'absolut', 'kan', 'selvfølgelig'], no: ['nej', 'ikke', 'aldrig'],
      at: ['snabel-a', 'snabela', 'at'], dot: ['punktum', 'prik'], hi: ['hej', 'hallo', 'goddag'],
      name: ['jeg hedder', 'mit navn er', 'jeg er', 'det er'], place: ['jeg er fra', 'jeg bor i', 'fra', 'i'],
      nums: { nul: '0', en: '1', et: '1', to: '2', tre: '3', fire: '4', fem: '5', seks: '6', syv: '7', otte: '8', ni: '9', plus: '+' },
    },
    fi: {
      job: ['työ', 'harjoittel', 'ura', 'rekry', 'hae', 'cv'], explore: ['tutustu', 'tuott', 'selail', 'katselen', 'palvelu'],
      build: ['sovellu', 'ohjelm', 'sivusto', 'verkkosivu', 'rakenta', 'kehit', 'projekti', 'idea', 'teettä'], web: ['verkkosivu', 'sivusto', 'muunta', 'muutta'],
      idea: ['idea', 'uusi'], kindExplore: ['tuott', 'tutustu'], phone: ['puhel', 'soit'], contact: ['yhtey', 'soit', 'esittel', 'demo'],
      skip: ['ohita'], restart: ['alusta', 'uudelleen', 'aloita'], appdev: ['sovelluskehit', 'mobiili'],
      yes: ['kyllä', 'joo', 'juu', 'voin', 'sopii', 'valmis', 'tietysti', 'totta kai'], no: ['ei', 'en', 'emme', 'enkä', 'eikä'],
      at: ['ät', 'miukumauku', 'at'], dot: ['piste'], hi: ['hei', 'moi', 'terve', 'moikka'],
      name: ['nimeni on', 'mun nimi on', 'minun nimeni on', 'olen', 'minä olen'], place: ['olen kotoisin', 'asun', 'olen'],
      nums: { nolla: '0', yksi: '1', kaksi: '2', kolme: '3', neljä: '4', viisi: '5', kuusi: '6', seitsemän: '7', kahdeksan: '8', yhdeksän: '9', plus: '+' },
    },
    pl: {
      job: ['prac', 'staż', 'praktyk', 'karier', 'rekrut', 'zatrudn', 'cv'], explore: ['produkt', 'przegląd', 'rozglądam', 'ofert', 'usług'],
      build: ['aplikacj', 'oprogramowan', 'stron', 'zbudow', 'stworz', 'projekt', 'pomysł', 'zlec'], web: ['stron', 'witryn', 'zamian', 'przekształ', 'istniejąc'],
      idea: ['pomysł', 'now'], kindExplore: ['produkt', 'poznać'], phone: ['telefon', 'zadzwo', 'dzwo', 'komórk'], contact: ['kontakt', 'zadzwo', 'prezentacj', 'demo', 'rozmow'],
      skip: ['pomiń', 'pomin'], restart: ['od nowa', 'jeszcze raz', 'zacznij'], appdev: ['aplikacj', 'mobiln'],
      yes: ['tak', 'jasne', 'oczywiście', 'pewnie', 'dobrze', 'mogę', 'chętnie'], no: ['nie', 'nigdy'],
      at: ['małpa', 'malpa', 'at'], dot: ['kropka'], hi: ['cześć', 'dzień dobry', 'witam', 'hej'],
      name: ['nazywam się', 'mam na imię', 'jestem', 'to'], place: ['jestem z', 'mieszkam w', 'z', 'w'],
      nums: { zero: '0', jeden: '1', dwa: '2', trzy: '3', cztery: '4', pięć: '5', sześć: '6', siedem: '7', osiem: '8', dziewięć: '9', plus: '+' },
    },
    af: {
      job: ['werk', 'pos', 'internskap', 'loopbaan', 'aanstel', 'cv'], explore: ['produk', 'verken', 'kyk net', 'kyk rond', 'diens'],
      build: ['sagteware', 'webwerf', 'bou', 'ontwikkel', 'projek', 'idee'], web: ['webwerf', 'omskep', 'omskakel', 'bestaande'],
      idea: ['idee', 'nuwe'], kindExplore: ['produk', 'verken'], phone: ['telefoon', 'bel', 'selfoon'], contact: ['kontak', 'bel', 'demonstrasie', 'demo', 'gesels'],
      skip: ['slaan oor'], restart: ['begin oor', 'weer'], appdev: ['app-ontwikkel', 'selfoon'],
      yes: ['ja', 'seker', 'natuurlik', 'goed', 'kan', 'beslis'], no: ['nee', 'nie', 'nooit'],
      at: ['at', 'by'], dot: ['punt'], hi: ['hallo', 'goeiedag', 'haai', 'môre'],
      name: ['my naam is', 'ek is', 'dit is'], place: ['ek is van', 'ek woon in', 'van', 'in'],
      nums: { nul: '0', een: '1', twee: '2', drie: '3', vier: '4', vyf: '5', ses: '6', sewe: '7', agt: '8', nege: '9', plus: '+' },
    },
    ar: {
      job: ['وظيف', 'توظيف', 'تدريب', 'عمل لديكم', 'سيرة'], explore: ['منتج', 'استكشاف', 'أتصفح', 'اتصفح', 'خدمات'],
      build: ['تطبيق', 'برنامج', 'برمج', 'موقع', 'تطوير', 'مشروع', 'فكرة'], web: ['موقع', 'تحويل'],
      idea: ['فكرة', 'جديد'], kindExplore: ['منتج', 'استكشاف'], phone: ['هاتف', 'اتصال', 'مكالمة', 'جوال', 'واتساب'], contact: ['تواصل', 'اتصال', 'عرض', 'مكالمة'],
      skip: ['تخطي', 'تخطى'], restart: ['من جديد', 'ابدأ', 'إعادة'], appdev: ['تطبيق', 'جوال'],
      yes: ['نعم', 'أجل', 'اجل', 'بالتأكيد', 'حسنا', 'حسنًا', 'طبعا', 'طبعًا', 'موافق', 'أستطيع', 'استطيع'], no: ['لا', 'لن', 'ليس', 'لست', 'مستحيل'],
      at: ['آت', 'ات', 'at'], dot: ['نقطة', 'دوت'], hi: ['مرحبا', 'مرحبًا', 'السلام عليكم', 'أهلا', 'اهلا'],
      name: ['اسمي', 'أنا', 'انا'], place: ['أنا من', 'انا من', 'أعيش في', 'من', 'في'],
      nums: { 'صفر': '0', 'واحد': '1', 'اثنان': '2', 'اثنين': '2', 'ثلاثة': '3', 'أربعة': '4', 'اربعة': '4', 'خمسة': '5', 'ستة': '6', 'سبعة': '7', 'ثمانية': '8', 'تسعة': '9', 'زائد': '+' },
    },
    ta: {
      job: ['வேலை', 'பணி', 'இன்டர்ன்', 'பயிற்சி', 'ரெஸ்யூம்'], explore: ['தயாரிப்பு', 'பார்க்கிறேன்', 'பார்க்க', 'சேவை'],
      build: ['ஆப்', 'மென்பொருள்', 'வெப்சைட்', 'இணையதள', 'உருவாக்', 'திட்ட', 'யோசனை'], web: ['வெப்சைட்', 'இணையதள', 'மாற்ற'],
      idea: ['யோசனை', 'புதிய'], kindExplore: ['தயாரிப்பு'], phone: ['தொலைபேசி', 'போன்', 'அழை', 'மொபைல்', 'வாட்ஸ்'], contact: ['தொடர்பு', 'அழை', 'டெமோ', 'பேச'],
      skip: ['தவிர்'], restart: ['மீண்டும்', 'தொடங்கு'], appdev: ['ஆப்', 'செயலி', 'மொபைல்'],
      yes: ['ஆம்', 'ஆமாம்', 'சரி', 'முடியும்', 'நிச்சயமாக', 'தயார்'], no: ['இல்லை', 'முடியாது', 'வேண்டாம்'],
      at: ['அட்', 'at'], dot: ['டாட்', 'புள்ளி'], hi: ['வணக்கம்', 'ஹலோ', 'ஹாய்'],
      name: ['என் பெயர்', 'என் பேர்', 'என்னுடைய பெயர்', 'நான்'], place: [],
      nums: { 'பூஜ்யம்': '0', 'ஒன்று': '1', 'இரண்டு': '2', 'மூன்று': '3', 'நான்கு': '4', 'ஐந்து': '5', 'ஆறு': '6', 'ஏழு': '7', 'எட்டு': '8', 'ஒன்பது': '9' },
    },
    hi: {
      job: ['नौकरी', 'जॉब', 'इंटर्न', 'भर्ती', 'करियर', 'काम चाहिए'], explore: ['प्रोडक्ट', 'देख रहे', 'देखना', 'सेवा', 'उत्पाद'],
      build: ['ऐप', 'एप', 'सॉफ्टवेयर', 'सॉफ़्टवेयर', 'वेबसाइट', 'बनवा', 'प्रोजेक्ट', 'आइडिया'], web: ['वेबसाइट', 'साइट', 'बदल', 'मौजूदा'],
      idea: ['आइडिया', 'विचार', 'नया'], kindExplore: ['प्रोडक्ट', 'उत्पाद'], phone: ['फोन', 'फ़ोन', 'कॉल', 'मोबाइल', 'व्हाट्स'], contact: ['संपर्क', 'कॉल', 'डेमो', 'बात'],
      skip: ['छोड़', 'छोड'], restart: ['फिर से', 'दोबारा', 'शुरू'], appdev: ['ऐप', 'एप', 'मोबाइल'],
      yes: ['हाँ', 'हां', 'हा', 'जी', 'ठीक', 'ज़रूर', 'जरूर', 'बिल्कुल', 'तैयार', 'haan', 'ha'], no: ['नहीं', 'नही', 'ना', 'मत', 'nahi', 'nahin'],
      at: ['ऐट', 'एट', 'at'], dot: ['डॉट', 'डाट', 'बिंदु'], hi: ['नमस्ते', 'नमस्कार', 'हैलो', 'हेलो', 'हाय'],
      name: ['मेरा नाम है', 'मेरा नाम', 'मैं'], place: [],
      nums: { 'शून्य': '0', 'ज़ीरो': '0', 'जीरो': '0', 'एक': '1', 'दो': '2', 'तीन': '3', 'चार': '4', 'पाँच': '5', 'पांच': '5', 'छह': '6', 'छः': '6', 'सात': '7', 'आठ': '8', 'नौ': '9', 'प्लस': '+' },
    },
    ml: {
      job: ['ജോലി', 'ഇന്റേൺ', 'തൊഴിൽ', 'കരിയർ', 'ഒഴിവ്'], explore: ['ഉൽപ്പന്ന', 'നോക്കു', 'സേവന', 'കാണ'],
      build: ['ആപ്പ്', 'ആപ്പ', 'സോഫ്റ്റ്', 'വെബ്സൈറ്റ്', 'നിർമ്മി', 'പ്രോജക്ട്', 'ആശയ'], web: ['വെബ്സൈറ്റ്', 'സൈറ്റ്', 'മാറ്റ', 'നിലവിലുള്ള'],
      idea: ['ആശയ', 'ഐഡിയ', 'പുതിയ'], kindExplore: ['ഉൽപ്പന്ന'], phone: ['ഫോൺ', 'വിളി', 'കോൾ', 'മൊബൈൽ', 'വാട്സ്'], contact: ['ബന്ധപ്പെട', 'വിളി', 'ഡെമോ', 'സംസാരി'],
      skip: ['ഒഴിവാക്ക', 'വേണ്ട'], restart: ['വീണ്ടും', 'തുടങ്ങ'], appdev: ['ആപ്പ്', 'മൊബൈൽ'],
      yes: ['അതെ', 'അതേ', 'ശരി', 'തീർച്ചയായും', 'ഉവ്വ്', 'തയ്യാറാണ്', 'തയ്യാർ', 'വേണം', 'അയയ്ക്കൂ'], no: ['ഇല്ല', 'അല്ല', 'വേണ്ട', 'പറ്റില്ല', 'കഴിയില്ല'],
      at: ['അറ്റ്', 'at'], dot: ['ഡോട്ട്', 'കുത്ത്'], hi: ['നമസ്കാരം', 'ഹലോ', 'ഹായ്'],
      name: ['എന്റെ പേര്', 'എന്റെ പേര', 'ഞാൻ'], place: [],
      nums: { 'പൂജ്യം': '0', 'സീറോ': '0', 'ഒന്ന്': '1', 'രണ്ട്': '2', 'മൂന്ന്': '3', 'നാല്': '4', 'അഞ്ച്': '5', 'ആറ്': '6', 'ഏഴ്': '7', 'എട്ട്': '8', 'ഒമ്പത്': '9', 'ഒൻപത്': '9', 'പ്ലസ്': '+' },
    },
  };

  // Languages: name in the language itself, name for the team's email, speech locale.
  var LANGS = {
    en: { name: 'English', en: 'English', loc: 'en-IN' },
    nb: { name: 'Norsk', en: 'Norwegian (Bokmål)', loc: 'nb-NO', re: /^(nb|no|nn)\b/i },
    sv: { name: 'Svenska', en: 'Swedish', loc: 'sv-SE' },
    da: { name: 'Dansk', en: 'Danish', loc: 'da-DK' },
    fi: { name: 'Suomi', en: 'Finnish', loc: 'fi-FI' },
    pl: { name: 'Polski', en: 'Polish', loc: 'pl-PL' },
    af: { name: 'Afrikaans', en: 'Afrikaans', loc: 'af-ZA' },
    ar: { name: 'العربية', en: 'Arabic', loc: 'ar-AE', rtl: true },
    ta: { name: 'தமிழ்', en: 'Tamil', loc: 'ta-IN' },
    hi: { name: 'हिन्दी', en: 'Hindi', loc: 'hi-IN' },
    ml: { name: 'മലയാളം', en: 'Malayalam', loc: 'ml-IN' },
  };
  var ORDER = ['en', 'nb', 'sv', 'da', 'fi', 'pl', 'af', 'ar', 'ta', 'hi', 'ml'];
  // Where someone browses from, guessed from the time zone (no IP lookup, nothing sent anywhere).
  var TZ_COUNTRY = {
    'Europe/Oslo': 'NO', 'Arctic/Longyearbyen': 'NO', 'Europe/Stockholm': 'SE', 'Europe/Copenhagen': 'DK', 'Europe/Helsinki': 'FI', 'Europe/Mariehamn': 'FI',
    'Europe/Warsaw': 'PL', 'Africa/Johannesburg': 'ZA', 'Pacific/Auckland': 'NZ', 'Pacific/Chatham': 'NZ', 'Antarctica/Macquarie': 'AU',
    'Asia/Dubai': 'AE', 'Asia/Kuwait': 'KW', 'Asia/Riyadh': 'SA', 'Asia/Qatar': 'QA', 'Asia/Bahrain': 'BH', 'Asia/Muscat': 'OM',
    'Asia/Kolkata': 'IN', 'Asia/Calcutta': 'IN', 'Europe/London': 'GB', 'Europe/Dublin': 'IE',
  };
  // A country's own language. Not listed means English. The Gulf, India and South Africa stay English unless
  // the browser itself asks for Arabic, Tamil, Hindi, Malayalam or Afrikaans; the switcher offers those.
  var COUNTRY_LANG = { NO: 'nb', SJ: 'nb', SE: 'sv', DK: 'da', FI: 'fi', AX: 'fi', PL: 'pl' };
  var EN_LOC = { AU: 'en-AU', NZ: 'en-NZ', ZA: 'en-ZA', IN: 'en-IN', GB: 'en-GB', IE: 'en-IE', US: 'en-US', CA: 'en-CA', NO: 'en-GB', SE: 'en-GB', DK: 'en-GB', FI: 'en-GB', PL: 'en-GB' };
  var GULF = { AE: 1, KW: 1, SA: 1, QA: 1, BH: 1, OM: 1 };

  function navLangs() {
    var l = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || 'en'];
    return Array.prototype.map.call(l, function (s) { return String(s).replace(/_/g, '-'); });
  }
  function baseLang(tag) { var b = String(tag).toLowerCase().split('-')[0]; return b === 'no' || b === 'nn' ? 'nb' : b; }
  function detectCountry() {
    var tz = '';
    try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) {}
    var cc = TZ_COUNTRY[tz] || (/^Australia\//.test(tz) ? 'AU' : '');
    if (cc) return { cc: cc, tz: tz, how: 'time zone ' + tz };
    var ls = navLangs();
    for (var i = 0; i < ls.length; i++) { var m = /-([A-Za-z]{2})$/.exec(ls[i]); if (m) return { cc: m[1].toUpperCase(), tz: tz, how: 'browser locale ' + ls[i] + (tz ? ', time zone ' + tz : '') }; }
    return { cc: '', tz: tz, how: tz ? 'time zone ' + tz + ' (not mapped)' : 'no clues' };
  }
  function countryName(cc) {
    if (!cc) return 'Unknown';
    try { return new Intl.DisplayNames(['en'], { type: 'region' }).of(cc) || cc; } catch (e) { return cc; }
  }
  var WHERE = detectCountry();

  // The browser's own first language wins when we have it (a Norwegian browser in Dubai gets Norwegian).
  // An English browser gets the language of the country it is browsing from.
  function detectLang() {
    var ls = navLangs();
    for (var i = 0; i < ls.length; i++) {
      var b = baseLang(ls[i]);
      if (!STR[b]) continue;
      if (b === 'en') break;
      return b;
    }
    return COUNTRY_LANG[WHERE.cc] || 'en';
  }
  function locFor(code) {
    if (code === 'en') return EN_LOC[WHERE.cc] || 'en-IN';
    if (code === 'ar') return GULF[WHERE.cc] ? 'ar-' + WHERE.cc : 'ar-AE';
    return LANGS[code].loc;
  }

  // ------------------------------------------------------------------ voices
  function voices() { return TTS ? speechSynthesis.getVoices() || [] : []; }
  var NICE = /female|heera|neerja|veena|zira|aria|jenny|samantha|natural|online|google/i;
  function voiceFor(code) {
    var vs = voices(), loc = locFor(code).toLowerCase();
    var base = (LANGS[code] && LANGS[code].re) || new RegExp('^' + code + '\\b', 'i');
    function vl(v) { return String(v.lang || '').replace(/_/g, '-'); }
    var exact = vs.filter(function (v) { return vl(v).toLowerCase() === loc; });
    var same = vs.filter(function (v) { return base.test(vl(v)); });
    function nice(list) { return list.find(function (v) { return NICE.test(v.name); }); }
    var pick = nice(exact) || exact[0];
    if (!pick && code === 'en') { var gbus = same.filter(function (v) { return /en-(GB|US)/i.test(vl(v)); }); pick = nice(gbus) || gbus[0]; }
    return pick || nice(same) || same[0] || null;
  }

  // ------------------------------------------------------------------ language state
  var L = 'en', chosenByVisitor = false;
  try { var saved = localStorage.getItem('iva-lang'); if (saved && STR[saved]) { L = saved; chosenByVisitor = true; } } catch (e) {}
  if (!chosenByVisitor) L = detectLang();

  // ------------------------------------------------------------------ what the assistant knows (one JSON file per language)
  // t: {topic: [chip label, answer, 'keyword|two words|~weak keyword']}, pk: product sectors, qw: words that open a question.
  var KB = {}, kbWait = {};
  function loadKb(code) {
    if (KB[code]) return Promise.resolve(KB[code]);
    return kbWait[code] = kbWait[code] || fetch('/assets/voice/' + code + '.json?v=4', { credentials: 'same-origin' }).then(function (r) {
      if (!r.ok) throw new Error(r.status);
      return r.json();
    }).then(function (j) { KB[code] = j; return j; }).catch(function () { kbWait[code] = null; return null; });
  }
  function ready() { return Promise.all([loadKb('en'), loadKb(L)]); }
  function ui(key) { return function (tt, lang) { return ((KB[lang] || KB.en).ui[key]) || KB.en.ui[key]; }; }
  var INR = /^Asia\/(Kolkata|Calcutta)$/.test(WHERE.tz);
  var PLAN = INR ? { rm: '₹4,999', rs: '₹24,999', sm: '₹19,999', ss: '₹69,999', fm: '₹39,999', fs: '₹1,19,999' }
    : { rm: '$79', rs: '$399', sm: '$349', ss: '$1,199', fm: '$699', fs: '$2,499' };
  // "1,999" would read as a decimal in these languages.
  function localNum(str, lang) { return /^(en|ar|ta|hi|ml)$/.test(lang) ? str : str.replace(/(\d),(?=\d{2,3}(?!\d))/g, lang === 'da' ? '$1.' : '$1\u00a0'); }
  function answerText(id, lang) { return localNum(fill((KB[lang] || KB.en).t[id][1], PLAN), lang); }

  function fill(s, vars) { return s.replace(/\{(\w+)\}/g, function (m, k) { return vars[k] != null ? vars[k] : m; }); }
  function mailLink(subject) { return '<a href="mailto:' + LEAD_TO + (subject ? '?subject=' + encodeURIComponent(subject) : '') + '" dir="ltr">' + LEAD_TO + '</a>'; }
  var recorded = false; // true while a line is written for the recordings
  function tr(lang) {
    return function (key, vars) {
      var d = STR[lang] || STR.en, s = d[key] != null ? d[key] : STR.en[key];
      if (s == null) return key;
      var v = { mail: mailLink(), email: LEAD_TO };
      if (vars) Object.keys(vars).forEach(function (k) { v[k] = vars[k]; });
      if (recorded) {
        if (key === 'willCallAt') s = d.willCall;
        if (key === 'hiringSpoken') s = d.hiring;
        v.name = '';
      }
      return fill(s, v);
    };
  }
  function t(key, vars) { return tr(L)(key, vars); }
  function K(key, vars) { return function (tt) { return tt(key, vars); }; }
  function render(build, lang) { return typeof build === 'function' ? build(tr(lang), lang) : String(build); }
  // Every line is recorded in every language but English (assets/voice/<lang>/, made by tools/voice/), so a
  // language is spoken even where the device has no voice for it. "clips" lists the recordings there are.
  function clips(code) { var k = KB[code]; return k && k.clips ? k.clips : ''; }
  // Last resort: no voice and no recordings, so the text stays in the language and English is spoken.
  function fallback() { return L !== 'en' && !voiceFor(L) && !clips(L) && voices().length > 0; }

  // ------------------------------------------------------------------ styles
  var css = `
.iva-fab{position:fixed;right:max(18px,env(safe-area-inset-right,0px));bottom:max(18px,env(safe-area-inset-bottom,0px));z-index:70;width:76px;height:76px;border:0;padding:0;background:none;cursor:pointer;-webkit-tap-highlight-color:transparent}
.iva-fab{border-radius:50%;background:radial-gradient(circle at 30% 25%,#9cc3ff 0,#5b8fe0 45%,#2b62c4 100%);box-shadow:0 10px 26px rgba(34,109,180,.45)}
.iva-fab svg{position:absolute;inset:7px;width:calc(100% - 14px);height:calc(100% - 14px);overflow:visible;filter:drop-shadow(0 4px 6px rgba(10,40,110,.35));animation:iva-bob 3.2s ease-in-out infinite}
.iva-fab:focus-visible{outline:2px solid #226db4;outline-offset:4px;border-radius:50%}
.iva-fab .iva-arm-l{transform-origin:24px 52px;animation:iva-wave 3.2s ease-in-out infinite}
.iva-fab .iva-eyes{transform-origin:50px 50px;animation:iva-blink 4.5s infinite}
.iva-ring{position:absolute;inset:0;border-radius:50%;border:3px solid rgba(43,98,196,.55);animation:iva-ring 2.4s ease-out infinite;pointer-events:none}
.iva-badge{position:absolute;top:-2px;right:-2px;min-width:20px;height:20px;border-radius:10px;background:#e42527;color:#fff;font:600 12px/20px var(--z-font,"DM Sans",sans-serif);text-align:center;box-shadow:0 0 0 2px #fff;animation:iva-pop 1.6s ease-in-out infinite}
.iva-tip{position:fixed;right:max(104px,calc(env(safe-area-inset-right,0px) + 104px));bottom:calc(max(18px,env(safe-area-inset-bottom,0px)) + 20px);z-index:70;max-width:230px;background:#fff;color:#1f1f1f;border:1px solid #e6e6e6;border-radius:14px 14px 4px 14px;padding:10px 30px 10px 14px;font:400 14px/1.4 var(--z-font,"DM Sans",sans-serif);box-shadow:0 10px 30px rgba(0,0,0,.12);cursor:pointer;animation:iva-in .35s ease-out}
.iva-tip b{display:block;font-weight:600;color:#000}
.iva-tip .iva-x{position:absolute;top:4px;right:6px;border:0;background:none;color:#8a8a8a;font-size:18px;line-height:1;cursor:pointer;padding:2px 4px}
.iva-tip[dir=rtl]{padding:10px 14px 10px 30px}.iva-tip[dir=rtl] .iva-x{right:auto;left:6px}
.iva-panel{position:fixed;right:max(18px,env(safe-area-inset-right,0px));bottom:max(18px,env(safe-area-inset-bottom,0px));z-index:71;width:380px;height:min(620px,calc(100vh - 110px));display:flex;flex-direction:column;background:#fff;border:1px solid #e6e6e6;border-radius:18px;box-shadow:0 20px 60px rgba(0,0,0,.18);overflow:hidden;font-family:var(--z-font,"DM Sans",sans-serif);color:#1f1f1f;animation:iva-in .25s ease-out}
.iva-panel[hidden],.iva-tip[hidden],.iva-fab[hidden]{display:none}
.iva-head{display:flex;align-items:center;gap:8px;padding:12px 12px 12px 14px;background:linear-gradient(135deg,#226db4,#5b8fe0);color:#fff}
.iva-head svg{width:40px;height:40px;flex:none}
.iva-head .t{flex:1;min-width:0;line-height:1.25}.iva-head .t b{display:block;font-weight:600;font-size:15px}.iva-head .t span{font-size:12px;opacity:.85}
.iva-ib{border:0;background:rgba(255,255,255,.16);color:#fff;width:32px;height:32px;border-radius:50%;cursor:pointer;display:grid;place-items:center;flex:none}
.iva-ib:hover{background:rgba(255,255,255,.28)}.iva-ib svg{width:17px;height:17px}
.iva-lw{position:relative;display:flex;align-items:center;flex:none;height:32px;border-radius:16px;background:rgba(255,255,255,.16);color:#fff}
.iva-lw:hover{background:rgba(255,255,255,.28)}.iva-lw:focus-within{outline:2px solid #fff;outline-offset:1px}
.iva-lw svg{position:absolute;left:8px;width:15px;height:15px;pointer-events:none}
.iva-lang{-webkit-appearance:none;appearance:none;border:0;background:none;color:#fff;height:32px;max-width:104px;padding:0 10px 0 27px;font:500 12.5px/32px inherit;font-family:inherit;cursor:pointer;outline:none;text-overflow:ellipsis}
.iva-lang option{color:#1f1f1f;background:#fff}
.iva-panel[dir=rtl] .iva-head{padding:12px 14px 12px 12px}
.iva-panel[dir=rtl] .iva-lw svg{left:auto;right:8px}.iva-panel[dir=rtl] .iva-lang{padding:0 27px 0 10px}
.iva-log{flex:1;overflow-y:auto;padding:14px;display:flex;flex-direction:column;gap:8px;background:#f7f9fc}
.iva-m{max-width:86%;padding:9px 12px;border-radius:14px;font-size:14.5px;line-height:1.45;white-space:pre-line;word-wrap:break-word}
.iva-m.b{align-self:flex-start;background:#fff;border:1px solid #e6e6e6;border-bottom-left-radius:4px}
.iva-m.u{align-self:flex-end;background:#226db4;color:#fff;border-bottom-right-radius:4px}
.iva-m.n{align-self:center;max-width:92%;padding:4px 10px;font-size:12.5px;line-height:1.4;color:#5c5c5c;background:#ecf3fc;border-radius:10px;text-align:center}
.iva-panel[dir=rtl] .iva-m.b{border-bottom-left-radius:14px;border-bottom-right-radius:4px}
.iva-panel[dir=rtl] .iva-m.u{border-bottom-right-radius:14px;border-bottom-left-radius:4px}
.iva-panel[dir=rtl] .iva-send svg{transform:scaleX(-1)}
.iva-m a{color:inherit;text-decoration:underline}
.iva-cards{display:flex;flex-direction:column;gap:6px;align-self:stretch}
.iva-card{display:block;padding:9px 12px;border:1px solid #e6e6e6;border-radius:12px;background:#fff;color:#1f1f1f;font-size:13.5px;line-height:1.4;text-decoration:none}
.iva-card b{color:#226db4;font-weight:600}.iva-card:hover{border-color:#226db4;text-decoration:none}
.iva-chips{display:flex;flex-wrap:wrap;gap:6px;padding:8px 14px 0;background:#fff}
.iva-chip{border:1px solid #226db4;background:#fff;color:#226db4;border-radius:16px;padding:5px 11px;font-weight:500;font-size:13px;font-family:inherit;cursor:pointer}
.iva-chip:hover{background:#ecf3fc}
.iva-bar{display:flex;align-items:center;gap:8px;padding:10px 12px 12px;background:#fff;border-top:1px solid #f0f0f0}
.iva-bar input{flex:1;min-width:0;border:1px solid #e6e6e6;border-radius:20px;padding:9px 14px;font-weight:400;font-size:14.5px;font-family:inherit;color:#1f1f1f;background:#fff}
.iva-bar input:focus{outline:none;border-color:#226db4}
.iva-mic,.iva-send{width:40px;height:40px;border-radius:50%;border:0;cursor:pointer;display:grid;place-items:center;flex:none}
.iva-mic{background:#ecf3fc;color:#226db4}.iva-mic svg,.iva-send svg{width:19px;height:19px}
.iva-mic.on{background:#e42527;color:#fff;animation:iva-pulse 1.2s ease-in-out infinite}
.iva-send{background:#226db4;color:#fff}
.iva-status{font-size:12px;color:#8a8a8a;padding:0 14px 2px;min-height:0;background:#fff}
.iva-form{align-self:stretch;background:#fff;border:1px solid #e6e6e6;border-radius:12px;padding:12px;display:flex;flex-direction:column;gap:8px}
.iva-form label{display:flex;flex-direction:column;gap:3px;font-size:12px;color:#5c5c5c}
.iva-form input,.iva-form select,.iva-form textarea{border:1px solid #e6e6e6;border-radius:8px;padding:7px 9px;font-weight:400;font-size:14px;font-family:inherit;color:#1f1f1f;background:#fff;width:100%;box-sizing:border-box}
.iva-form textarea{min-height:64px;resize:vertical}
.iva-form .iva-go{margin-top:4px;border:0;border-radius:20px;background:#e42527;color:#fff;font-weight:600;font-size:14px;font-family:inherit;padding:10px;cursor:pointer}
.iva-form .iva-go:disabled{opacity:.6;cursor:default}
.iva-form .iva-err{color:#e42527;font-size:12.5px}
.iva-form .iva-note{font-size:11.5px;color:#8a8a8a}
.iva-speaking .iva-mouth{animation:iva-talk .28s ease-in-out infinite alternate}
.iva-dots span{display:inline-block;width:6px;height:6px;margin:0 2px;border-radius:50%;background:#8a8a8a;animation:iva-dot 1s infinite}.iva-dots span:nth-child(2){animation-delay:.15s}.iva-dots span:nth-child(3){animation-delay:.3s}
body.mm-open .iva-fab,body.mm-open .iva-tip{display:none}
@keyframes iva-bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-6px)}}
@keyframes iva-wave{0%,55%,100%{transform:rotate(0)}62%{transform:rotate(-22deg)}70%{transform:rotate(8deg)}78%{transform:rotate(-18deg)}86%{transform:rotate(4deg)}}
@keyframes iva-blink{0%,92%,100%{transform:scaleY(1)}95%{transform:scaleY(.1)}}
@keyframes iva-ring{0%{transform:scale(.85);opacity:.9}100%{transform:scale(1.35);opacity:0}}
@keyframes iva-pop{0%,100%{transform:scale(1)}50%{transform:scale(1.15)}}
@keyframes iva-in{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
@keyframes iva-pulse{0%,100%{box-shadow:0 0 0 0 rgba(228,37,39,.5)}50%{box-shadow:0 0 0 8px rgba(228,37,39,0)}}
@keyframes iva-talk{from{transform:scaleY(.6)}to{transform:scaleY(1.5)}}
@keyframes iva-dot{0%,100%{opacity:.3}50%{opacity:1}}
@media (max-width:560px){.iva-panel{right:0;left:0;bottom:0;width:auto;height:min(88vh,680px);border-radius:18px 18px 0 0}.iva-fab{width:66px;height:66px}.iva-tip{right:92px}}
@media (prefers-reduced-motion:reduce){.iva-fab svg,.iva-fab .iva-arm-l,.iva-ring,.iva-badge{animation:none}}`;
  var st = document.createElement('style');
  st.textContent = css;
  document.head.appendChild(st);

  // ------------------------------------------------------------------ robot (drawn from the supplied design)
  function robot(id) {
    return '<svg viewBox="0 0 100 100" aria-hidden="true"><defs>' +
      '<linearGradient id="' + id + 'b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#dfe7f5"/></linearGradient>' +
      '<linearGradient id="' + id + 's" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#bfe0ff"/><stop offset="1" stop-color="#6fa8f0"/></linearGradient>' +
      '<radialGradient id="' + id + 'g" cx=".5" cy=".4" r=".6"><stop offset="0" stop-color="#ffffff" stop-opacity=".95"/><stop offset="1" stop-color="#e8f3ff" stop-opacity=".9"/></radialGradient></defs>' +
      '<ellipse class="iva-arm-l" cx="17" cy="40" rx="7" ry="13" transform="rotate(-28 17 40)" fill="url(#' + id + 'b)" stroke="#cdd9ee" stroke-width="1"/>' +
      '<ellipse cx="86" cy="64" rx="5.5" ry="9" transform="rotate(10 86 64)" fill="url(#' + id + 'b)" stroke="#cdd9ee" stroke-width="1"/>' +
      '<path d="M30 30 L34 18 Q36 14 40 19 L44 25 L56 25 L60 19 Q64 14 66 18 L70 30 Q82 38 82 58 Q82 84 50 86 Q18 84 18 58 Q18 38 30 30 Z" fill="url(#' + id + 'b)" stroke="#cdd9ee" stroke-width="1"/>' +
      '<rect x="28" y="36" width="44" height="34" rx="14" fill="url(#' + id + 's)"/>' +
      '<rect x="30" y="38" width="40" height="30" rx="12" fill="#9fcdfc" opacity=".55"/>' +
      '<g class="iva-eyes"><rect x="38" y="45" width="8" height="7" rx="2.2" fill="url(#' + id + 'g)"/><rect x="54" y="45" width="8" height="7" rx="2.2" fill="url(#' + id + 'g)"/></g>' +
      '<path class="iva-mouth" style="transform-origin:50px 60px" d="M45 58 Q50 63 55 58" stroke="#fff" stroke-width="2.4" fill="none" stroke-linecap="round"/>' +
      '</svg>';
  }
  var ICON = {
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    sound: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10v4h4l5 4V6L8 10z"/><path d="M16 9a4 4 0 010 6M18.5 6.5a7.5 7.5 0 010 11"/></svg>',
    mute: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10v4h4l5 4V6L8 10z"/><path d="M17 10l4 4M21 10l-4 4"/></svg>',
    mic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0014 0M12 18v3"/></svg>',
    send: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12l16-8-6 16-2-6z"/></svg>',
    globe: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 010 18M12 3a14 14 0 000 18"/></svg>',
  };

  // ------------------------------------------------------------------ DOM
  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  var fab = el('button', 'iva-fab', robot('ivf') + '<span class="iva-ring"></span><span class="iva-badge">1</span>');
  fab.type = 'button';
  var tip = el('div', 'iva-tip');
  tip.hidden = true;
  var panel = el('section', 'iva-panel');
  panel.hidden = true;
  panel.setAttribute('role', 'dialog');
  panel.innerHTML =
    '<div class="iva-head">' + robot('ivh') + '<div class="t"><b class="iva-title"></b><span class="iva-sub"></span></div>' +
    '<label class="iva-lw">' + ICON.globe + '<select class="iva-lang"></select></label>' +
    (TTS ? '<button class="iva-ib iva-snd" type="button"></button>' : '') +
    '<button class="iva-ib iva-cls" type="button">' + ICON.close + '</button></div>' +
    '<div class="iva-log" aria-live="polite"></div><div class="iva-chips"></div><div class="iva-status"></div>' +
    '<form class="iva-bar">' + (SR ? '<button class="iva-mic" type="button">' + ICON.mic + '</button>' : '') +
    '<input type="text" dir="auto" autocomplete="off">' +
    '<button class="iva-send" type="submit">' + ICON.send + '</button></form>';
  document.body.appendChild(tip);
  document.body.appendChild(fab);
  document.body.appendChild(panel);

  var log = panel.querySelector('.iva-log'), chipsBox = panel.querySelector('.iva-chips'), status = panel.querySelector('.iva-status');
  var bar = panel.querySelector('.iva-bar'), input = bar.querySelector('input'), micBtn = bar.querySelector('.iva-mic');
  var sndBtn = panel.querySelector('.iva-snd'), head = panel.querySelector('.iva-head'), langSel = panel.querySelector('.iva-lang');

  // Every label on the robot, tip and panel, in the current language.
  function applyLang() {
    var dir = LANGS[L].rtl ? 'rtl' : 'ltr';
    panel.dir = dir; tip.dir = dir;
    panel.lang = tip.lang = L === 'nb' ? 'nb' : L;
    fab.setAttribute('aria-label', t('fab'));
    tip.innerHTML = '<button class="iva-x" type="button" aria-label="' + esc(t('dismiss')) + '">×</button><b>' + esc(t('tipTitle')) + '</b>' + esc(t('tipText'));
    panel.setAttribute('aria-label', t('dialog'));
    panel.querySelector('.iva-title').textContent = t('title');
    panel.querySelector('.iva-sub').textContent = SR ? t('subTalk') : t('subType');
    panel.querySelector('.iva-cls').setAttribute('aria-label', t('close'));
    if (micBtn) micBtn.setAttribute('aria-label', t('mic'));
    input.setAttribute('aria-label', t('answer'));
    input.placeholder = SR ? t('phTalk') : t('phType');
    bar.querySelector('.iva-send').setAttribute('aria-label', t('send'));
    langSel.setAttribute('aria-label', t('lang'));
    langSel.parentNode.title = t('lang');
    paintSnd();
    fillLangs();
  }
  function fillLangs() {
    langSel.innerHTML = ORDER.map(function (c) { return '<option value="' + c + '" lang="' + c + '"' + (c === L ? ' selected' : '') + '>' + LANGS[c].name + '</option>'; }).join('');
  }

  // Get noticed: show the tip after a few seconds, once per visit.
  var seen = false;
  try { seen = sessionStorage.getItem('iva-seen') === '1'; } catch (e) {}
  if (!seen) setTimeout(function () { if (panel.hidden) tip.hidden = false; }, 4000);
  tip.addEventListener('click', function (e) { if (e.target.closest('.iva-x')) { tip.hidden = true; markSeen(); return; } open(); });
  function markSeen() { try { sessionStorage.setItem('iva-seen', '1'); } catch (e) {} var b = fab.querySelector('.iva-badge'); if (b) b.remove(); var r = fab.querySelector('.iva-ring'); if (r) r.remove(); }

  // ------------------------------------------------------------------ speech
  var muted = false, voiceOn = !!SR, rec = null, listening = false, speakTimer = null;
  try { muted = localStorage.getItem('iva-muted') === '1'; } catch (e) {}
  function paintSnd() { if (sndBtn) { sndBtn.innerHTML = muted ? ICON.mute : ICON.sound; sndBtn.setAttribute('aria-label', muted ? t('unmute') : t('mute')); } }
  if (sndBtn) sndBtn.addEventListener('click', function () { muted = !muted; try { localStorage.setItem('iva-muted', muted ? '1' : '0'); } catch (e) {} if (muted) hush(true); paintSnd(); });

  // Voices often arrive after the page loads: refresh the switcher, the auto-picked language and the no-voice note.
  if (TTS) speechSynthesis.onvoiceschanged = function () {
    if (!chosenByVisitor && !step) { var d = detectLang(); if (d !== L) { L = d; applyLang(); } }
    fillLangs();
    maybeNote();
  };

  // A line as the sentences to be said. Keep in step with the recordings: tools/voice/lines.js runs this same code.
  /* units:start */
  function units(raw, mail, mailSpoken, rupee) {
    return raw.replace(/<[^>]+>/g, '').replace(/[☀-➿]|[\uD83C-\uDBFF][\uDC00-\uDFFF]/g, '').split(mail).join(mailSpoken)
      .replace(/(\d)[\u00a0,.](?=\d{2,3}(?!\d))/g, '$1').replace(/₹/g, rupee + ' ')
      .replace(/[,،]\s*(?=[.!?؟।])/g, '').replace(/ +(?=[,،.!?؟।])/g, '')
      .replace(/([.!?؟।])[ \t]+/g, '$1\n').split(/\n+/)
      .map(function (x) { return x.replace(/\s+/g, ' ').trim(); }).filter(function (x) { return /[^\s.,!?:;•()]/.test(x); });
  }
  function clipId(x) { var h = 2166136261; for (var i = 0; i < x.length; i++) { h ^= x.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }
  /* units:end */
  function spoken(build, lang, rec) {
    recorded = rec;
    try { return units(render(build, lang), LEAD_TO, tr(lang)('emailSpoken'), KB[lang] ? KB[lang].ui.rupee : 'rupees'); } finally { recorded = false; }
  }

  // One player for all recordings. Phones allow sound only from a player first started inside a tap.
  var player = window.Audio ? new Audio() : null, unlocked = false;
  if (player) document.addEventListener('click', function (e) {
    if (unlocked || !(e.target.closest && e.target.closest('.iva-fab,.iva-tip,.iva-panel,[data-talk]'))) return;
    unlocked = true;
    player.src = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';
    var p = player.play(); if (p) p.catch(function () {});
  }, true);

  // Stop talking. The interrupted line must not open the microphone, unless the visitor only muted the robot.
  var turn = 0, ending = null;
  function hush(goOn) {
    var f = ending;
    turn++; ending = null;
    clearTimeout(speakTimer);
    head.classList.remove('iva-speaking');
    if (TTS) speechSynthesis.cancel();
    if (player) { player.onended = player.onerror = null; player.pause(); }
    if (goOn && f) f();
  }

  // build: a function(t) that writes the line in the language t speaks. Said by the device if it has a voice for
  // the language, from the recordings if not, and in English only if there is neither.
  function speak(build, then) {
    hush();
    if (muted || panel.hidden) { if (then) then(); return; }
    var me = turn, lang = fallback() ? 'en' : L;
    function fin() { if (me !== turn) return; ending = null; turn++; clearTimeout(speakTimer); head.classList.remove('iva-speaking'); if (then) then(); }
    ending = then;
    head.classList.add('iva-speaking');
    if (TTS && (lang === 'en' || voiceFor(lang))) device(); else play();

    function device() {
      var list = spoken(build, lang, false), v = voiceFor(lang), left = list.length;
      if (!left) return fin();
      // Sentence by sentence: some browsers cut off a long text halfway.
      list.forEach(function (x) {
        var u = new SpeechSynthesisUtterance(x);
        if (v) try { u.voice = v; } catch (e) {}
        u.lang = v ? v.lang : locFor(lang);
        u.rate = 1.02;
        u.onend = function () { if (!--left) fin(); };
        u.onerror = function () { if (me !== turn) return; if (clips(lang)) { speechSynthesis.cancel(); clearTimeout(speakTimer); play(); } else if (!--left) fin(); };
        try { speechSynthesis.speak(u); } catch (e) { left = 0; } // speech must never stall the conversation
      });
      if (!left) return fin();
      speakTimer = setTimeout(fin, 2500 + list.join(' ').length * 75); // some browsers never fire onend
    }
    function play() {
      if (me !== turn || play.on) return;
      play.on = true;
      var have = ' ' + clips(lang) + ' ';
      var urls = player ? spoken(build, lang, true).map(clipId).filter(function (h) { return have.indexOf(' ' + h + ' ') >= 0; }).map(function (h) { return '/assets/voice/' + lang + '/' + h + '.mp3'; }) : [];
      urls.slice(1).forEach(function (x) { fetch(x).catch(function () {}); }); // ready before they are needed
      (function next() {
        if (me !== turn) return;
        clearTimeout(speakTimer);
        var url = urls.shift();
        if (!url) return fin();
        var moved = false;
        function go() { if (!moved && me === turn) { moved = true; next(); } }
        player.onended = player.onerror = go;
        player.src = url;
        speakTimer = setTimeout(go, 30000);
        var p = player.play();
        if (p) p.catch(function (e) { if (me === turn && e && e.name === 'NotAllowedError') fin(); });
      })();
    }
  }

  function listen() {
    if (!SR || !voiceOn || listening || panel.hidden) return;
    rec = new SR();
    rec.lang = locFor(L); // recognition works in the visitor's language even when the voice falls back to English
    rec.interimResults = true;
    rec.continuous = false;
    var finalText = '';
    rec.onresult = function (e) {
      var tx = '';
      for (var i = e.resultIndex; i < e.results.length; i++) { tx += e.results[i][0].transcript; if (e.results[i].isFinal) finalText += e.results[i][0].transcript; }
      input.value = finalText || tx;
    };
    rec.onerror = function (e) {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { voiceOn = false; setStatus(t('micBlocked')); }
    };
    rec.onend = function () {
      listening = false; micBtn.classList.remove('on'); setStatus('');
      var tx = (finalText || '').trim();
      if (tx) { input.value = ''; handle(tx); }
    };
    try { hush(); rec.start(); listening = true; micBtn.classList.add('on'); setStatus(t('listening')); } catch (e) { listening = false; }
  }
  function stopListening() { if (rec && listening) { try { rec.abort(); } catch (e) {} } listening = false; if (micBtn) micBtn.classList.remove('on'); setStatus(''); }
  if (micBtn) micBtn.addEventListener('click', function () { if (listening) { stopListening(); return; } voiceOn = true; listen(); });
  function setStatus(s) { status.textContent = s; status.style.padding = s ? '4px 14px 0' : '0 14px'; }

  // ------------------------------------------------------------------ chat primitives
  var transcript = [], last = null, notedFor = '';
  function add(who, html) {
    var m = el('div', 'iva-m ' + who, html);
    if (who === 'u') m.dir = 'auto';
    log.appendChild(m);
    log.scrollTop = log.scrollHeight;
    if (who !== 'n') transcript.push((who === 'b' ? 'Assistant: ' : 'Visitor: ') + m.textContent);
    return m;
  }
  // Tell the visitor once per language when their language has no voice on this device.
  function maybeNote() {
    if (panel.hidden || !step || !fallback() || notedFor === L) return;
    notedFor = L;
    add('n', esc(t('noVoice')));
  }
  function chipLabel(c, lang) {
    var k = KB[lang] || KB.en, id = c.slice(2);
    if (c.indexOf('q:') === 0) return k.ui[id] || k.t[id][0];
    if (c.indexOf('u:') === 0) return k.ui[id];
    return tr(lang)(c);
  }
  // A chip is a dictionary key (label in the current language) or {id, label}.
  function chips(list) {
    chipsBox.innerHTML = '';
    (list || []).forEach(function (c) {
      var ch = typeof c === 'string' ? { id: c, label: chipLabel(c, L) } : c;
      var b = el('button', 'iva-chip', esc(ch.label));
      b.type = 'button';
      b.addEventListener('click', function () { stopListening(); handle(ch.label, ch); });
      chipsBox.appendChild(b);
    });
  }
  // Bot says something; when it finishes speaking, listen for the reply (unless a form is waiting).
  function say(build, opts) {
    opts = opts || {};
    last = { build: build, opts: opts };
    chips(opts.chips);
    add('b', render(build, L));
    if (opts.quiet) return;
    speak(opts.speak || build, function () { if (!opts.noListen && step) listen(); });
  }
  function cards(items) {
    var box = el('div', 'iva-cards');
    items.forEach(function (it) {
      var a = el('a', 'iva-card', '<b>' + esc(it.name) + '</b> · ' + esc(it.text));
      a.href = it.url; if (/^https?:/.test(it.url)) { a.target = '_blank'; a.rel = 'noopener'; }
      box.appendChild(a);
    });
    log.appendChild(box);
    log.scrollTop = log.scrollHeight;
  }

  bar.addEventListener('submit', function (e) {
    e.preventDefault();
    var tx = input.value.trim();
    if (!tx) return;
    input.value = '';
    stopListening();
    handle(tx);
  });

  // The visitor picks a language: keep it, relabel everything and ask the current question again in it.
  langSel.addEventListener('change', function () {
    var c = langSel.value;
    if (!STR[c] || c === L) return;
    L = c; chosenByVisitor = true;
    try { localStorage.setItem('iva-lang', c); } catch (e) {}
    stopListening();
    hush();
    applyLang();
    ready().then(function () { if (L === c) resume(); });
  });
  function resume() {
    if (!step || step === 'name' && !after || step === 'ask' && transcript.length < 2) { start(); return; }
    maybeNote();
    if (step === 'form') { var f = log.querySelector('.iva-form'); if (f) { keepForm(f); f.remove(); } showForm(); return; }
    if (last) say(last.build, last.opts);
  }

  // ------------------------------------------------------------------ understanding answers
  var low = function (s) { return String(s).toLowerCase(); };
  function words(group) { return (KW.en[group] || []).concat(L !== 'en' && KW[L] ? KW[L][group] || [] : []); }
  function has(s, list) { s = low(s); return list.some(function (w) { return s.indexOf(w) >= 0; }); }
  function kw(s, group) { return has(s, words(group)); }
  function toks(s) { return low(s).split(/[\s,.!?;:،؟।"“”„«»()]+/).filter(Boolean); }
  function hasWord(s, list) { var tk = toks(s), ls = low(s); return list.some(function (w) { return w.indexOf(' ') >= 0 ? ls.indexOf(w) >= 0 : tk.indexOf(w) >= 0; }); }
  function no(s) { return /\b(no|nope|not|never|can't|cannot|won't|unable|don't)\b/i.test(s) || (L !== 'en' && hasWord(s, (KW[L] || {}).no || [])); }
  function yes(s) { return !no(s) && (has(s, KW.en.yes) || (L !== 'en' && hasWord(s, (KW[L] || {}).yes || []))); }
  function reEsc(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  function prefixRe(group) { var l = words(group).slice().sort(function (a, b) { return b.length - a.length; }); return l.length ? new RegExp('^(' + l.map(reEsc).join('|') + ')(\\s+|$)', 'i') : null; }
  function digits(s) { return String(s).replace(/[٠-٩]/g, function (d) { return d.charCodeAt(0) - 0x660; }).replace(/[۰-۹]/g, function (d) { return d.charCodeAt(0) - 0x6F0; }).replace(/[०-९]/g, function (d) { return d.charCodeAt(0) - 0x966; }).replace(/[൦-൯]/g, function (d) { return d.charCodeAt(0) - 0xD66; }); }
  function cleanName(s) {
    var hi = prefixRe('hi'), nm = prefixRe('name');
    s = s.trim().replace(/[,!.]+/g, ' ').trim();
    if (hi) s = s.replace(hi, '').trim();
    if (nm) s = s.replace(nm, '').trim();
    s = s.replace(/[.!?,।]+$/, '').replace(/\s+(है|हूँ|हूं|എന്നാണ്|ആണ്)$/, '').split(/\s+/).slice(0, 4).join(' ');
    return s.replace(/(^|\s)(\S)/g, function (m, a, c) { return a + c.toUpperCase(); });
  }
  function cleanPlace(s) { var p = prefixRe('place'); s = s.trim(); for (var i = 0; i < 2 && p; i++) s = s.replace(p, '').trim(); return s.replace(/[.!?]+$/, '').trim(); }
  function spokenEmail(s) {
    var tx = ' ' + low(digits(s)) + ' ';
    words('at').slice().sort(function (a, b) { return b.length - a.length; }).forEach(function (w) { tx = tx.split(' ' + w + ' ').join('@'); });
    words('dot').forEach(function (w) { tx = tx.split(' ' + w + ' ').join('.'); });
    tx = tx.replace(/\s(underscore)\s/g, '_').replace(/\s(dash|hyphen)\s/g, '-');
    tx = tx.replace(/^\s*(my email (id )?is|email (id )?is|it is|it's)\s*/i, '').replace(/\s+/g, '');
    return tx.replace(/[.,]+$/, '');
  }
  function spokenPhone(s) {
    var num = {}; [KW.en.nums, (KW[L] || {}).nums || {}].forEach(function (m) { Object.keys(m).forEach(function (k) { num[k] = m[k]; }); });
    var out = '', ws = low(digits(s)).replace(/plus/g, ' + ').split(/[\s,.-]+/), rep = 1;
    ws.forEach(function (w) {
      if (w === 'double') { rep = 2; return; }
      if (w === 'triple') { rep = 3; return; }
      if (w === '+') { out += '+'; return; }
      var d = /^\+?\d+$/.test(w) ? w : num[w];
      if (d === '+') { out += '+'; return; }
      if (d != null) { out += rep > 1 && d.length === 1 ? Array(rep + 1).join(d) : d; }
      rep = 1;
    });
    return out;
  }
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;

  // ------------------------------------------------------------------ which topic is this question about?
  function norm(s) {
    return low(digits(s)).normalize('NFC').replace(/[\u200B-\u200D]/g, '').replace(/[\u064B-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
      .replace(/['’]/g, '').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim().split(' ')
      .map(function (w) { var r = w.replace(/^و?(ال|لل)/, ''); return r.length > 1 ? r : w; });
  }
  // Short Latin words must match exactly; longer ones also match with an ending ("booking" finds "bookings").
  function wordHit(w, k) { return w === k || (k.length > 4 || /[^\u0000-\u024F]/.test(k)) && k.length > 2 && w.indexOf(k) === 0; }
  function score(tk, list) {
    var used = {}, sum = 0;
    list.split('|').map(function (k) { return { weak: k[0] === '~', w: norm(k) }; }).sort(function (a, b) { return b.w.length - a.w.length; }).forEach(function (k) {
      for (var i = 0; i + k.w.length <= tk.length; i++) {
        var ok = k.w.every(function (w, j) { return !used[i + j] && wordHit(tk[i + j], w); });
        if (!ok) continue;
        k.w.forEach(function (w, j) { used[i + j] = 1; });
        sum += k.weak ? 1 : k.w.length > 1 ? k.w.length + 2 : 2;
        return;
      }
    });
    return sum;
  }
  var BRAND = { plotskart: /\bplots? ?[kc]art/, mandapkart: /\bmandap ?[kc]art/, fitcheq: /\bfit ?che(q|ck|que)/, '23d': /\b2 ?(to )?3 ?d\b|\b2d to 3d/ };
  var WHY = ['why', 'hvorfor', 'varför', 'miksi', 'dlaczego', 'czemu', 'hoekom', 'waarom', 'لماذا', 'ليش', 'ஏன்', 'yen', 'क्यों', 'kyun', 'എന്തുകൊണ്ട്', 'എന്തിന്', 'എന്തിനാണ്'];
  function topicIn(tk, lang) {
    var k = KB[lang], sc = {}, best = null;
    if (!k) return null;
    Object.keys(k.t).forEach(function (id) { sc[id] = score(tk, k.t[id][2]); });
    ['jobs', 'products', 'contact'].forEach(function (id) { sc[id] = score(tk, k[id]); });
    Object.keys(k.pk).forEach(function (id) { sc['p:' + id] = score(tk, k.pk[id]); });
    Object.keys(sc).forEach(function (id) { if (sc[id] >= 2 && (!best || sc[id] > sc[best])) best = id; });
    if (!best) return null;
    var named = ['vareception', 'vasales', 'vafounder'].filter(function (id) { return sc[id] >= 1; });
    if (named.length > 1 && named.some(function (id) { return sc[id] >= 2; })) return 'vaplans';
    var why = tk.some(function (w) { return WHY.indexOf(w) >= 0; });
    var inVa = topic ? topic.indexOf('va') === 0 : /^\/voice-agent/.test(location.pathname);
    if (best === 'raas' && why) best = 'whyraas';
    if (best === 'va' && why) best = 'vawhy';
    if (best === 'price' || best === 'vaplans' || best === 'va' && sc.price >= 2) {
      var plan = ['vareception', 'vasales', 'vafounder'].filter(function (id) { return sc[id] >= 2; });
      if (plan.length) best = plan.length > 1 ? 'vaplans' : plan[0];
      else if (best === 'price' && (why || sc.cheap >= 2)) best = 'cheap';
      else if (inVa || sc.va >= 2) best = 'vaplans';
    }
    if (best === 'process' && (inVa || sc.va >= 2)) best = 'vahow';
    return best;
  }
  function findTopic(text) {
    if (!KB.en) return null;
    var tk = norm(text), flat = tk.join(' ');
    for (var b in BRAND) if (BRAND[b].test(flat)) return 'p:' + b;
    return topicIn(tk, L) || (L !== 'en' ? topicIn(tk, 'en') : null);
  }
  function isQuestion(text) {
    if (/[?؟]\s*$/.test(text)) return true;
    var flat = ' ' + norm(text).join(' ') + ' ';
    return [L, 'en'].some(function (c) { return KB[c] && KB[c].qw.some(function (q) { var i = flat.indexOf(' ' + norm(q).join(' ') + ' '); return /^(ta|hi|ml)$/.test(c) ? i >= 0 : i === 0; }); });
  }

  // ------------------------------------------------------------------ data from the site
  var openings = null; // [{title, facts:[...], url}]
  function loadOpenings() {
    if (openings) return Promise.resolve(openings);
    return fetch(CAREERS_URL, { credentials: 'same-origin' }).then(function (r) { return r.text(); }).then(function (html) {
      var d = new DOMParser().parseFromString(html, 'text/html');
      var h = d.querySelector('.job h1, main h1');
      openings = h ? [{ title: h.textContent.trim(), facts: Array.prototype.map.call(d.querySelectorAll('.facts span'), function (s) { return s.textContent.trim(); }), url: CAREERS_URL }] : [];
      return openings;
    }).catch(function () { openings = []; return openings; });
  }
  // Product names stay as they are; taglines come from STR. Prices (in rupees) only in English.
  function products(tt, lang) {
    var p = CFG.products || {};
    var list = Object.keys(p).map(function (k) {
      var tag = STR[lang] && STR[lang]['p_' + k] ? tt('p_' + k) : p[k].tagline;
      return { name: p[k].name, text: tag + (lang === 'en' && p[k].price ? ' (' + (k === 'voiceagent' ? 'From ' + PLAN.rm + '/month' : p[k].price) + ')' : ''), url: p[k].url || '/#products' };
    });
    if (!list.length) list = [
      { name: 'Plotskart', text: tt('p_plotskart'), url: 'https://plotskart.in' },
      { name: 'Mandapkart', text: tt('p_mandapkart'), url: 'https://mandapkart.in' },
      { name: 'Fitcheq', text: tt('p_fitcheq'), url: 'https://fitcheq.inraasolution.com/demo/' },
      { name: 'Inraa Voice Agent', text: tt('p_voiceagent'), url: '/voice-agent/' },
    ];
    list.push({ name: '2-3D', text: tt('p_23d'), url: '/2-3D/' });
    return list;
  }

  // ------------------------------------------------------------------ conversation
  var lead = {}, step = null, after = null, topic = null, cta = null, openingShown = false;
  var MENU = /^\/voice-agent/.test(location.pathname) ? ['q:vaplans', 'q:vawhy', 'q:vahow', 'q:vademo', 'q:bot', 'q:raas', 'q:jobs']
    : ['q:about', 'q:raas', 'q:products', 'q:price', 'q:va', 'q:vision', 'q:partner', 'q:jobs', 'intBuild'];
  // What to offer after each answer.
  var NEXT = {
    about: ['q:raas', 'q:products', 'q:team', 'q:vision'], raas: ['q:whyraas', 'q:process', 'q:price', 'intBuild'], whyraas: ['q:process', 'q:cheap', 'q:sla', 'intBuild'],
    vision: ['q:mission', 'q:motto', 'q:raas', 'q:partner'], mission: ['q:vision', 'q:whyraas', 'q:partner', 'intBuild'], motto: ['q:raas', 'q:vision', 'q:partner'], team: ['q:jobs', 'q:where', 'q:proof'], where: ['q:team', 'q:sla', 'intBuild'],
    partner: ['q:sla', 'q:cheap', 'q:proof', 'intBuild'], sla: ['q:time', 'q:price', 'q:partner'], time: ['q:process', 'q:price', 'intBuild'],
    price: ['q:cheap', 'q:vaplans', 'q:products', 'intBuild'], cheap: ['q:price', 'q:proof', 'q:partner'], process: ['q:time', 'q:price', 'intBuild'], build: ['intBuild', 'q:price', 'q:time'],
    data: ['q:cancel', 'q:process'], proof: ['q:products', 'q:vademo', 'q:team'], cancel: ['q:data', 'q:price'],
    va: ['q:vawhy', 'q:vaplans', 'q:vahow', 'q:vademo'], vawhy: ['q:vaplans', 'q:vatrust', 'q:vademo'], vaplans: ['q:vareception', 'q:vasales', 'q:vafounder', 'q:vademo'],
    vareception: ['q:vasales', 'q:vafounder', 'q:vademo'], vasales: ['q:vareception', 'q:vafounder', 'q:vademo'], vafounder: ['q:valangs', 'q:vasales', 'q:vademo'],
    vahow: ['q:vatrust', 'q:vaplans', 'q:vademo'], vatrust: ['q:vahow', 'q:cancel', 'q:vademo'], valangs: ['q:vafounder', 'q:vademo'], vademo: ['wcYes', 'q:vaplans', 'q:vahow'],
    bot: ['q:va', 'q:vaplans', 'q:about'], thanks: ['wcYes', 'startOver'],
  };
  var INTENTS = ['intJob', 'intBuild', 'intExplore'];
  var CLIENT_KINDS = ['ckWeb', 'ckIdea', 'ckExplore'];
  var SKILLS = ['sk1', 'sk2', 'sk3', 'sk4', 'sk5', 'sk6', 'sk7'];
  var PLATFORMS = ['plBoth', 'plAndroid', 'plIos', 'plWeb', 'plUnsure'];
  var WHEN = ['wh1', 'wh2', 'wh3', 'wh4'];
  var TIMES = ['tm1', 'tm2', 'tm3', 'tm4'];

  function go(next, build, opts) { step = next; say(build, opts); }
  // Answers picked from chips are kept in the visitor's language for the form and in English for the team.
  function pick(field, build) { lead[field] = render(build, L); lead._loc[field] = lead[field]; lead._en[field] = render(build, 'en'); }
  function val(field) { var v = lead[field]; return v && lead._en[field] && v === lead._loc[field] ? lead._en[field] : v; }

  function start() {
    lead = { page: location.href, started: new Date().toString(), _en: {}, _loc: {}, _asked: [] };
    transcript = []; last = null; notedFor = '';
    log.innerHTML = '';
    after = null; topic = null; cta = null; openingShown = false;
    step = KB.en ? 'ask' : 'name';
    maybeNote();
    if (KB.en) go('ask', ui('greet'), { chips: MENU, quiet: quiet });
    else go('name', K('greet'), { quiet: quiet }); // the knowledge file did not load: name, place, reason for the visit
  }

  // Contact flows need a name; questions do not, so it is asked only when a visitor wants something sent.
  function withName(next) {
    if (lead.name) return next();
    after = next;
    go('name', ui('askName'));
  }
  // Answer a topic. back: the question to return to when the visitor asked in the middle of a flow.
  function answer(id, back) {
    if (lead._asked.indexOf(id) < 0) lead._asked.push(id);
    if (!back) { step = 'ask'; topic = id; cta = null; }
    var opts = back ? back.opts : { chips: NEXT[id] || MENU }, items = null, build;
    if (id === 'products') { if (!back) return explore(); build = ui('products'); items = products(t, L); build = K('offerIntro'); }
    else if (id === 'contact') { build = K('book'); if (!back) { opts = { chips: ['wcYes', 'q:where', 'q:sla'] }; cta = 'wcYes'; } }
    else if (id.indexOf('p:') === 0) {
      var key = id.slice(2);
      items = products(t, L).filter(function (p) { return low(p.name).replace(/\W/g, '') === key; });
      build = function (tt, lang) {
        var p = (CFG.products || {})[key], own = products(tt, lang).filter(function (x) { return low(x.name).replace(/\W/g, '') === key; })[0];
        return lang === 'en' && p ? p.name + ': ' + p.summary + ' ' + p.price + '.' : own.name + ': ' + own.text + '.';
      };
      if (!back) { opts = { chips: ['wcYes', 'q:products', 'q:raas', 'q:sla'] }; cta = 'wcYes'; }
    }
    else build = function (tt, lang) { return answerText(id, lang); };
    if (!back && (id === 'vademo' || id === 'thanks')) cta = 'wcYes';
    if (!back && (NEXT[id] || []).indexOf('intBuild') >= 0) cta = 'intBuild';
    if (!back) { say(build, opts); if (items) cards(items); return; }
    say(function (tt, lang) { return render(build, lang) + '\n\n' + ui('back')(tt, lang) + ' ' + render(back.build, lang); }, opts);
    last = back;
  }
  function showJobs(back) {
    if (lead._asked.indexOf('jobs') < 0) lead._asked.push('jobs');
    if (!back) { step = 'ask'; topic = 'jobs'; cta = 'intJob'; }
    var s0 = step;
    loadOpenings().then(function (list) {
      if (step !== s0) return;
      var o = list[0];
      if (!back) openingShown = !!o;
      say(function (tt, lang) {
        return (o ? tt('hiring') + '\n\n• ' + esc(o.title) + (o.facts.length ? ' (' + esc(o.facts.join(', ')) + ')' : '') + '\n\n' + tt('readMore', { url: o.url }) : tt('noOpenings')) +
          (back ? '\n\n' + ui('back')(tt, lang) + ' ' + render(back.build, lang) : '');
      }, { chips: back ? back.opts.chips : ['intJob', 'q:team', 'q:where', 'q:about'], noListen: back && back.opts.noListen });
      if (back) last = back;
    });
  }
  // Nothing matched: say so and offer to pass it on.
  function ask(text) {
    var id = findTopic(text);
    if (id === 'jobs') return showJobs();
    if (id) return answer(id);
    if (toks(text).every(function (w) { return words('hi').indexOf(w) >= 0; })) return go('ask', ui('menu'), { chips: MENU });
    if (cta && yes(text)) return act(cta);
    if (cta && no(text)) { cta = null; return go('ask', ui('menu'), { chips: MENU }); }
    if (!isQuestion(text) && kw(text, 'build')) return client();
    lead.question = text; cta = 'u:sendQ'; topic = null;
    go('ask', ui('noAnswer'), { chips: ['u:sendQ'].concat(MENU.slice(0, 4)) });
  }
  // A chip, or a spoken "yes" to what was just offered.
  function act(id) {
    cta = null;
    if (id === 'startOver') return start();
    if (id === 'q:jobs') return showJobs();
    if (id.indexOf('q:') === 0) return answer(id.slice(2));
    if (id === 'intJob') return candidate();
    if (id === 'intBuild') return client();
    if (id === 'u:sendQ') {
      lead.type = 'Client';
      pick('need', ui('needQ'));
      lead.requirement = lead.question;
      return contactStep();
    }
    // wcYes
    lead.type = 'Client';
    if (topic && topic.indexOf('va') === 0 || !topic && /^\/voice-agent/.test(location.pathname)) {
      pick('need', ui('needVoice'));
      return go('vurl', K('askUrl'));
    }
    if (topic && topic.indexOf('p:') === 0) {
      var nm = products(t, L).filter(function (p) { return low(p.name).replace(/\W/g, '') === topic.slice(2); })[0].name;
      pick('need', K('needProducts'));
      pick('requirement', function (tt) { return tt('interestedIn', { x: nm }); });
      return contactStep();
    }
    return askInterest();
  }
  function askInterest() {
    if (!lead.need || lead.need === lead._loc.need) pick('need', K('needProducts'));
    var names = products(t, L).map(function (p) { return { id: 'product', label: p.name }; }).concat(['custom']);
    return go('interest', K('interestAsk'), { chips: names });
  }

  function handle(text, chip) {
    add('u', esc(text));
    chips([]);
    var s = step, id = chip && chip.id;
    if (!s) return;

    if (s === 'ask' || s === 'done') return id ? act(id) : s === 'done' && kw(text, 'restart') && !findTopic(text) ? start() : ask(text);
    // A question in the middle of a flow: answer it, then ask ours again. Long free-text answers count only with a question mark.
    if (!id && s !== 'wantContact' && last && (/^(idea|req|built)$/.test(s) ? /[?؟]\s*$/.test(text) : isQuestion(text))) {
      var tp = findTopic(text);
      if (tp === 'jobs') return showJobs(last);
      if (tp) return answer(tp, last);
    }

    if (s === 'name') {
      lead.name = cleanName(text) || text;
      return go('where', function (tt) { return tt('niceMeet', { name: esc(lead.name) }); });
    }
    if (s === 'where') {
      lead.location = cleanPlace(text) || text;
      if (after) { var next = after; after = null; return next(); }
      return go('intent', K('whatBrings'), { chips: INTENTS });
    }
    if (s === 'intent') {
      if (id === 'intJob' || (!id && kw(text, 'job'))) return candidate();
      if (id === 'intExplore' || (!id && kw(text, 'explore'))) { lead.type = 'Client'; return explore(); }
      if (id === 'intBuild' || (!id && kw(text, 'build'))) return client();
      return go('intent', K('intentRetry'), { chips: INTENTS });
    }

    // ---------- job seeker
    if (s === 'relocate') {
      var isNo = id === 'rlNo' || (!id && no(text)), isYes = id === 'rlYes' || id === 'rlHere' || (!id && yes(text));
      if (isNo) pick('relocate', K('noWord')); else if (isYes) pick('relocate', K('yesWord')); else lead.relocate = text;
      return go('skill', function (tt) { return (isNo ? tt('relocNo') + '\n\n' : tt('relocYes') + ' ') + tt('bestAt'); }, { chips: SKILLS });
    }
    if (s === 'skill') {
      if (id) pick('skill', K(id)); else lead.skill = text;
      lead.appDev = id ? id === 'sk1' : kw(text, 'appdev');
      return go('built', K(lead.appDev ? 'builtApp' : 'builtOther'));
    }
    if (s === 'built') {
      lead.projects = text;
      return withName(function () { go('cemail', K('askEmailJob')); });
    }
    if (s === 'cemail') {
      var em = spokenEmail(text);
      if (!EMAIL_RE.test(em)) return go('cemail', K('emailRetry'), { noListen: true });
      lead.email = em;
      return showForm();
    }

    // ---------- client
    if (s === 'kind') {
      if (id === 'ckExplore' || (!id && kw(text, 'kindExplore'))) return explore();
      if (id === 'ckWeb' || (!id && kw(text, 'web'))) { pick('need', K('needWeb')); return go('url', K('askUrl')); }
      if (id === 'ckIdea' || (!id && kw(text, 'idea'))) { pick('need', K('needIdea')); return go('idea', K('askIdea')); }
      return go('kind', K('kindRetry'), { chips: CLIENT_KINDS });
    }
    if (s === 'url') {
      lead.website = digits(text).replace(/\s+(dot|punktum|punkt|piste|kropka|punt|نقطة|டாட்|डॉट|ഡോട്ട്)\s+/gi, '.').replace(/\s+/g, '');
      return go('req', K('askReq'));
    }
    if (s === 'vurl') {
      lead.website = digits(text).replace(/\s+(dot|punktum|punkt|piste|kropka|punt|نقطة|டாட்|डॉट|ഡോട്ട്)\s+/gi, '.').replace(/\s+/g, '');
      return go('vplan', ui('whichPlan'), { chips: ['Reception', 'Sales', 'Founder'].map(function (p) { return { id: 'plan', label: p }; }).concat(['plUnsure']) });
    }
    if (s === 'vplan') { if (id === 'plUnsure') pick('requirement', K(id)); else lead.requirement = text; return contactStep(); }
    if (s === 'idea') { lead.requirement = text; return go('platform', K('platformWho'), { chips: PLATFORMS }); }
    if (s === 'req') { lead.requirement = text; return go('platform', K('platformWhich'), { chips: PLATFORMS }); }
    if (s === 'platform') { if (id) pick('platform', K(id)); else lead.platform = text; return go('when', K('whenAsk'), { chips: WHEN }); }
    if (s === 'when') { if (id) pick('timeline', K(id)); else lead.timeline = text; return contactStep(); }
    if (s === 'wantContact') {
      if (!id && isQuestion(text) && findTopic(text)) return ask(text);
      if (id === 'wcYes' || (!id && (yes(text) || kw(text, 'contact')))) {
        return askInterest();
      }
      if (KB.en) return id === 'wcNo' || no(text) ? go('ask', ui('menu'), { chips: MENU }) : id ? act(id) : ask(text);
      step = 'done';
      return say(function (tt) { return tt('noThanks', { name: esc(lead.name) }) + '\n\n' + tt('book'); }, { chips: ['startOver'] });
    }
    if (s === 'interest') {
      if (id !== 'custom' && (findTopic(text) || '').indexOf('va') === 0) { topic = 'va'; return act('wcYes'); }
      pick('requirement', function (tt) { return tt('interestedIn', { x: id === 'custom' ? tt('custom') : text }); });
      return contactStep();
    }
    if (s === 'mode') {
      lead.mode = id === 'mPhone' || (!id && kw(text, 'phone')) ? 'Phone' : 'Email';
      if (lead.mode === 'Phone') return go('time', K('callTimeAsk'), { chips: TIMES });
      return go('email', K('emailAsk'));
    }
    if (s === 'time') { if (id) pick('callTime', K(id)); else lead.callTime = text; return go('phone', K('phoneAsk')); }
    if (s === 'phone') {
      var ph = spokenPhone(text);
      if (ph.replace(/\D/g, '').length < 7) return go('phone', K('phoneRetry'), { noListen: true });
      lead.phone = ph;
      return go('email', K('emailAskThanks'));
    }
    if (s === 'email') {
      var e2 = spokenEmail(text);
      if (!EMAIL_RE.test(e2)) return go('email', K('emailRetry'), { noListen: true });
      lead.email = e2;
      if (lead.mode === 'Email') return go('phoneOpt', K('phoneOpt'), { chips: ['skip'] });
      return showForm();
    }
    if (s === 'phoneOpt') {
      if (id !== 'skip' && !kw(text, 'skip') && !no(text)) { var p2 = spokenPhone(text); if (p2.replace(/\D/g, '').length >= 7) lead.phone = p2; }
      return showForm();
    }
    if (s === 'form' && KB.en) {
      var ft = findTopic(text);
      if (ft && ft !== 'jobs' && ft !== 'products') { say(function (tt, lang) { return ft === 'contact' || ft.indexOf('p:') === 0 ? tt('book') : answerText(ft, lang); }, { noListen: true }); last = null; }
    }
  }

  function candidate() {
    lead.type = 'Job seeker';
    step = 'relocate';
    if (openingShown) { lead.opening = openings[0].title; return go('relocate', K('relocAsk'), { chips: ['rlYes', 'rlHere', 'rlNo'] }); }
    var thinking = add('b', '<span class="iva-dots"><span></span><span></span><span></span></span>');
    loadOpenings().then(function (list) {
      thinking.remove(); transcript.pop();
      var o = list[0];
      lead.opening = o ? o.title : 'No listed opening';
      say(function (tt) {
        return (o ? tt('hiring') + '\n\n• ' + esc(o.title) + (o.facts.length ? ' (' + esc(o.facts.join(', ')) + ')' : '') + '\n\n' + tt('readMore', { url: o.url }) : tt('noOpenings')) + '\n\n' + tt('relocAsk');
      }, {
        chips: ['rlYes', 'rlHere', 'rlNo'],
        speak: function (tt) { return (o ? tt('hiringSpoken', { title: o.title }) + ' ' + o.facts.join(', ') + '. ' : '') + tt('relocAsk'); },
      });
    });
  }

  function client() {
    lead.type = 'Client';
    go('kind', K('clientGreat'), { chips: CLIENT_KINDS });
  }

  function explore() {
    pick('need', K('needExplore'));
    step = 'wantContact';
    chips([]);
    add('b', esc(t('offerIntro')));
    cards(products(t, L));
    say(function (tt) { return tt('tapMore') + ' ' + tt('offerAsk'); }, {
      chips: ['wcYes', 'wcNo'],
      speak: function (tt, lang) {
        return tt('offerSpoken') + '\n' + products(tt, lang).map(function (p) { return p.name + ', ' + p.text.replace(/ *\(.*\)/, ''); }).join('.\n') + '.\n' + tt('offerAsk');
      },
    });
  }

  function contactStep() {
    if (!lead.name) return withName(contactStep);
    go('mode', function (tt) { return tt('howContact', { name: esc(lead.name) }); }, { chips: ['mEmail', 'mPhone'] });
  }

  // Review form: everything collected, editable, then sent to the team.
  var formFields = [];
  function keepForm(f) { formFields.forEach(function (x) { if (f.elements[x[0]]) lead[x[0]] = f.elements[x[0]].value.trim(); }); }
  function showForm() {
    step = 'form';
    stopListening();
    chips([]);
    last = null;
    var isJob = lead.type === 'Job seeker';
    var tz = WHERE.tz;
    var fields = formFields = isJob
      ? [['name', 'fName', 'text'], ['location', 'fLocJob', 'text'], ['relocate', 'fRelocate', 'text'], ['skill', 'fSkill', 'text'], ['projects', 'fProjects', 'area'], ['email', 'fEmail', 'email']]
      : [['name', 'fName', 'text'], ['location', 'fLoc', 'text'], ['need', 'fNeed', 'text'], ['website', 'fWebsite', 'text'], ['requirement', 'fReq', 'area'], ['platform', 'fPlatform', 'text'], ['timeline', 'fTimeline', 'text'],
        ['mode', 'fMode', 'select'], ['callTime', 'fCallTime', 'text'], ['email', 'fEmail', 'email'], ['phone', 'fPhone', 'tel']];
    var f = el('form', 'iva-form');
    f.noValidate = true;
    var html = '<div style="font-size:13.5px;color:#1f1f1f;font-weight:600">' + esc(t('checkDetails')) + '</div>';
    fields.forEach(function (x) {
      var v = esc(lead[x[0]] || ''), label = esc(t(x[1], { tz: tz || t('localTime') }));
      var ltr = x[2] === 'email' || x[2] === 'tel' || x[0] === 'website' ? ' dir="ltr"' : ' dir="auto"';
      if (x[2] === 'area') html += '<label>' + label + '<textarea name="' + x[0] + '"' + ltr + '>' + v + '</textarea></label>';
      else if (x[2] === 'select') html += '<label>' + label + '<select name="' + x[0] + '"><option value="Email"' + (lead.mode !== 'Phone' ? ' selected' : '') + '>' + esc(t('fEmail')) + '</option><option value="Phone"' + (lead.mode === 'Phone' ? ' selected' : '') + '>' + esc(t('optPhone')) + '</option></select></label>';
      else html += '<label>' + label + '<input name="' + x[0] + '" type="' + x[2] + '" value="' + v + '"' + ltr + '></label>';
    });
    html += '<div class="iva-err" hidden></div><button class="iva-go" type="submit">' + esc(t(isJob ? 'sendJob' : 'sendClient')) + '</button>' +
      '<div class="iva-note">' + esc(t('formNote')) + '</div>';
    f.innerHTML = html;
    var msg = K(isJob ? 'formMsgJob' : 'formMsgClient');
    add('b', esc(t(isJob ? 'formMsgJob' : 'formMsgClient')));
    log.appendChild(f);
    log.scrollTop = log.scrollHeight;
    speak(msg);

    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var err = f.querySelector('.iva-err'), btn = f.querySelector('.iva-go');
      keepForm(f);
      err.hidden = true;
      if (!lead.name) { err.textContent = t('errName'); err.hidden = false; return; }
      if (!EMAIL_RE.test(lead.email || '')) { err.textContent = t('errEmail'); err.hidden = false; f.elements.email.focus(); return; }
      if (!isJob && lead.mode === 'Phone' && (lead.phone || '').replace(/\D/g, '').length < 7) { err.textContent = t('errPhone'); err.hidden = false; f.elements.phone.focus(); return; }
      btn.disabled = true; btn.textContent = t('sending');
      send(isJob).then(function () {
        f.remove();
        finish(isJob);
      }).catch(function () {
        btn.disabled = false; btn.textContent = t('tryAgain');
        err.innerHTML = t('sendFail');
        err.hidden = false;
      });
    });
  }

  // What goes to the team, in English labels: country and language first, then the answers.
  function leadData(isJob) {
    var who = { 'Lead type': isJob ? 'Job seeker' : 'Client', Name: lead.name,
      'Detected country': countryName(WHERE.cc) + ' (from ' + WHERE.how + ')',
      'Language used': LANGS[L].en + ' (' + locFor(L) + '), ' + (chosenByVisitor ? 'picked by the visitor' : 'auto-detected'),
      Voice: muted ? 'Muted' : !TTS && L === 'en' ? 'No speech in this browser' : fallback() ? 'No ' + LANGS[L].en + ' voice on the device, spoke English' : 'Spoke ' + LANGS[L].en,
      'Browser languages': navLangs().join(', ') };
    var data = isJob
      ? { 'Current location': lead.location, Opening: lead.opening, 'Willing to work from Coimbatore 5 days': val('relocate'), 'Best at': val('skill'), 'Good at app development': lead.appDev ? 'Yes' : 'Not stated', 'Apps built': lead.projects, email: lead.email }
      : { 'Country / city': lead.location, Need: val('need'), Website: lead.website, Requirement: val('requirement'), Platforms: val('platform'), Timeline: val('timeline'), 'Contact by': lead.mode, 'Best time to call': val('callTime'), Phone: lead.phone, email: lead.email };
    Object.keys(data).forEach(function (k) { who[k] = data[k]; });
    Object.keys(who).forEach(function (k) { if (!who[k]) delete who[k]; });
    if (lead._asked.length) who['Asked about'] = lead._asked.map(function (id) { return id.indexOf('p:') === 0 ? id.slice(2) : KB.en.t[id] ? KB.en.t[id][0] : id; }).join(' · ');
    who['Page'] = lead.page;
    who['Conversation'] = transcript.join('\n').slice(0, 4000);
    who._subject = (isJob ? 'Voice assistant · Job seeker: ' : 'Voice assistant · New client lead: ') + lead.name + ' (' + countryName(WHERE.cc) + ', ' + LANGS[L].en + ')';
    who._replyto = lead.email;
    who._template = 'table';
    who._captcha = 'false';
    return who;
  }
  function send(isJob) {
    return fetch('https://formsubmit.co/ajax/' + LEAD_TO, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(leadData(isJob)),
    }).then(function (r) { return r.json().then(function (j) { if (!r.ok || String(j.success) !== 'true') throw new Error(j.message || 'send failed'); }); });
  }

  function finish(isJob) {
    step = 'done';
    if (isJob) {
      return say(function (tt) {
        return tt(lead.appDev ? 'thanksJobApp' : 'thanksJob', { name: esc(lead.name), mail: mailLink('Portfolio - ' + lead.name) }) + '\n\n' + tt('goodLuck');
      }, { chips: ['startOver'], noListen: true });
    }
    say(function (tt) {
      var when = lead.mode === 'Phone' ? (lead.callTime ? tt('willCallAt', { time: esc(lead.callTime) }) : tt('willCall')) : tt('willEmail');
      return tt('thanksClient', { name: esc(lead.name) }) + ' ' + when + '\n\n' + tt('book');
    }, { chips: ['startOver'], noListen: true });
  }

  // ------------------------------------------------------------------ open / close
  // id: a topic to answer straight away. Without a tap on the page first (a /#talk link) the robot opens silently.
  var quiet = false;
  function open(id) {
    id = typeof id === 'string' ? id : '';
    tip.hidden = true; markSeen();
    panel.hidden = false; fab.hidden = true;
    var fresh = !step && !log.children.length;
    if (!fresh && !id) { input.focus(); return; }
    function begin() {
      if (panel.hidden) return;
      if (!step) { quiet = !!id || !!(navigator.userActivation && !navigator.userActivation.hasBeenActive); start(); quiet = false; }
      if (id && KB.en && (id === 'jobs' || id === 'products' || KB.en.t[id])) {
        if (step !== 'ask' && step !== 'done' && step !== 'wantContact') { input.focus(); return; } // mid-form: keep their place
        stopListening();
        add('u', esc(chipLabel('q:' + id, L)));
        act('q:' + id);
      }
    }
    if (KB.en && KB[L]) begin(); // already loaded: stay inside the tap so phones allow the voice
    else ready().then(begin);
  }
  function close() {
    stopListening();
    hush();
    panel.hidden = true; fab.hidden = false;
  }
  applyLang();
  fab.addEventListener('click', open);
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-talk]');
    if (b) { e.preventDefault(); open(b.getAttribute('data-talk')); }
  });
  function fromHash() { var m = /^#talk(?:=(\w+))?$/.exec(location.hash); if (m) open(m[1] || ''); }
  window.addEventListener('hashchange', fromHash);
  fromHash();
  // Fetch the answers once the page has settled, so the first tap is instant.
  if (document.readyState === 'complete') setTimeout(ready, 800); else window.addEventListener('load', function () { setTimeout(ready, 800); });
  panel.querySelector('.iva-cls').addEventListener('click', close);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !panel.hidden) close(); });
})();
