/* =========================================================
   OSCAR LIBRARY — QUESTION UNDERSTANDING & CONVERSATION
   Rule-based. No external AI service or API.
   v3: every suggested question has a clear answer, shuffled
   human-style openings/closings, 10+ welcome messages per role,
   smarter understanding (class, dates, compare days/classes/
   genders, rankings, trends) and polite "no data / not sure" replies.

   All original function names, arguments and return shapes are kept.
   Everything new is additive (see the NEW sections below).
========================================================= */


/* ---------------------------------------------------------
   1. NORMALISE QUESTIONS
   Correct common spelling variations and typing styles.
--------------------------------------------------------- */

function oscarNormalizeQuestion_(question) {

  let q = String(question || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’‘]/g, "'")
    .replace(/[^\w\s/:.-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const corrections = [
    [/\bsumarise\b/g, 'summarise'],
    [/\bsummery\b/g, 'summary'],
    [/\bsumarize\b/g, 'summarize'],
    [/\batendence\b/g, 'attendance'],
    [/\battendence\b/g, 'attendance'],
    [/\battendace\b/g, 'attendance'],
    [/\bstudens\b/g, 'students'],
    [/\bstudnts\b/g, 'students'],
    [/\bpresnt\b/g, 'present'],
    [/\babscent\b/g, 'absent'],
    [/\babsense\b/g, 'absence'],
    [/\bplz\b/g, 'please'],
    [/\bpls\b/g, 'please'],
    [/\bwhats\b/g, 'what is'],
    [/\bwana\b/g, 'want to'],
    // --- added: more typing variations (purely additive) ---
    [/\bwhat s\b/g, 'what is'],
    [/\bhow s\b/g, 'how is'],
    [/\b(sumbit|submitt|subit)\b/g, 'submit'],
    [/\b(submision|submition)\b/g, 'submission'],
    [/\b(attandance|atandance|attendnce)\b/g, 'attendance'],
    [/\bcalss\b/g, 'class'],
    [/\b(clases|clasess)\b/g, 'classes'],
    [/\b(repot|raport)\b/g, 'report'],
    [/\b(downlod|dowload|donwload)\b/g, 'download'],
    [/\bwich\b/g, 'which'],
    [/\bwat\b/g, 'what'],
    [/\bhw\b/g, 'how'],
    [/\bu\b/g, 'you'],
    [/\bur\b/g, 'your'],
    [/\babt\b/g, 'about'],
    [/\brnk\b/g, 'rank'],
    [/\bperfomance\b/g, 'performance']
  ];

  corrections.forEach(function(item) {
    q = q.replace(item[0], item[1]);
  });

  return q;
}


/* ---------------------------------------------------------
   2. IDENTIFY ATTENDANCE QUESTIONS
   "How-to" / definition questions that the knowledge base can
   answer are NOT treated as data questions, so they are never
   sent to the attendance-records path by mistake.
--------------------------------------------------------- */

function oscarIsAttendanceQuestion_(q) {
  if (oscarFindKnowledge_(q)) return false;
  return /\b(summarise|summarize|summary|attendance|present|absent|absence|boys|girls|students|class|classes|school|records|figures|statistics|how many|percentage|rate|rank|ranking|trend|trends|compare|comparison|briefing|overview|submitted|submission|submissions|attention)\b/i.test(q) ||
    oscarDetectIntent_(q) !== null;
}


/* ---------------------------------------------------------
   3. UNDERSTAND ORDINARY CONVERSATION
   Replies now shuffle, so Oscar never sounds like a recording.
--------------------------------------------------------- */

function oscarConversationalReply_(q, session) {

  const username =
    session && session.username
      ? session.username
      : 'there';

  // Specific guidance first, so "hello, how do I submit attendance?" gets the guidance.
  const kb = oscarKnowledgeReply_(q, session);
  if (kb) return kb;

  if (/^(hi|hello|hey|good morning|good afternoon|good evening)\b/.test(q)) {
    return {
      reply: oscarGreeting_(session),
      suggestions: oscarStarterQuestions_(session)
    };
  }

  if (/^(how are you|how are you doing)\b/.test(q)) {
    return { reply: oscarFill_(oscarPick_('howru', OSCAR_HOWRU_), username) };
  }

  if (/^(thank you|thanks|thank you very much)\b/.test(q)) {
    return { reply: oscarFill_(oscarPick_('thanks', OSCAR_THANKS_), username) };
  }

  if (/^(bye|goodbye|see you|talk to you later)\b/.test(q)) {
    return { reply: oscarFill_(oscarPick_('bye', OSCAR_BYE_), username) };
  }

  if (/^(who are you|what is your name|your name)\b/.test(q)) {
    return { reply: oscarFill_(oscarPick_('who', OSCAR_WHO_), username) };
  }

  // --- added: short everyday replies ---
  if (/^(ok|okay|alright|great|nice|cool|perfect|good|fine|got it|i see|understood)$/.test(q)) {
    return { reply: oscarFill_(oscarPick_('ok', OSCAR_OK_), username) };
  }
  if (/^(sorry|my bad|excuse me)\b/.test(q)) {
    return { reply: oscarFill_(oscarPick_('sorry', OSCAR_SORRY_), username) };
  }
  if (/^(good night|goodnight|have a nice day|see you tomorrow)\b/.test(q)) {
    return { reply: oscarFill_(oscarPick_('night', OSCAR_NIGHT_), username) };
  }
  if (/^(nice to meet you|pleased to meet you)\b/.test(q)) {
    return { reply: 'Nice to meet you too, ' + username + '! I am here whenever you need help with attendance.' };
  }
  if (/^(you are|you re|well done|good job|great job|nice work|awesome|amazing|brilliant|smart|clever|love you)\b/.test(q)) {
    return { reply: oscarFill_(oscarPick_('praise', OSCAR_PRAISE_), username) };
  }

  return null;
}


/* ---------------------------------------------------------
   4. EXTRACT DATES FROM DIFFERENT FORMATS

   Supported:
   2026-09-25
   25/09/2026
   25-09-2026
   25 September 2026
   September 25, 2026
--------------------------------------------------------- */

function oscarExtractDate_(question) {

  const q = String(question || '').toLowerCase();

  let match = q.match(/\b(20\d{2})-(\d{1,2})-(\d{1,2})\b/);

  if (match) {
    return oscarBuildValidDate_(
      Number(match[1]),
      Number(match[2]),
      Number(match[3])
    );
  }

  match = q.match(/\b(\d{1,2})[\/-](\d{1,2})[\/-](20\d{2})\b/);

  if (match) {
    // Day/month/year format.
    return oscarBuildValidDate_(
      Number(match[3]),
      Number(match[2]),
      Number(match[1])
    );
  }

  const months = {
    january: 1,
    february: 2,
    march: 3,
    april: 4,
    may: 5,
    june: 6,
    july: 7,
    august: 8,
    september: 9,
    october: 10,
    november: 11,
    december: 12
  };

  // Example: 25 September 2026
  match = q.match(
    /\b(\d{1,2})(?:st|nd|rd|th)?\s+(january|february|march|april|may|june|july|august|september|october|november|december)\s+(20\d{2})\b/
  );

  if (match) {
    return oscarBuildValidDate_(
      Number(match[3]),
      months[match[2]],
      Number(match[1])
    );
  }

  // Example: September 25, 2026
  match = q.match(
    /\b(january|february|march|april|may|june|july|august|september|october|november|december)\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(20\d{2})\b/
  );

  if (match) {
    return oscarBuildValidDate_(
      Number(match[3]),
      months[match[1]],
      Number(match[2])
    );
  }

  return null;
}


/* ---------------------------------------------------------
   5. VALIDATE AND FORMAT A DATE
--------------------------------------------------------- */

function oscarBuildValidDate_(year, month, day) {

  const date = new Date(Date.UTC(year, month - 1, day));

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }

  return [
    year,
    String(month).padStart(2, '0'),
    String(day).padStart(2, '0')
  ].join('-');
}


/* =========================================================
   ===================  ADDITIONS  =========================
========================================================= */


/* ---------------------------------------------------------
   6. ROLE HELPER (role is read the same way the frontend does)
   Unknown role => nothing is blocked, so admins are never refused.
--------------------------------------------------------- */

function oscarRoleOf_(session) {
  const r = session && (session.role || (session.user && session.user.role));
  return r ? String(r).toUpperCase() : '';
}


/* ---------------------------------------------------------
   6b. SHUFFLE HELPERS (NEW)
   oscarPick_ never gives the same sentence twice in a row.
--------------------------------------------------------- */

var OSCAR_LAST_PICK_ = {};

function oscarPick_(key, list) {
  if (!list || !list.length) return '';
  if (list.length === 1) return list[0];
  let i, tries = 0;
  do {
    i = Math.floor(Math.random() * list.length);
    tries++;
  } while (i === OSCAR_LAST_PICK_[key] && tries < 8);
  OSCAR_LAST_PICK_[key] = i;
  return list[i];
}

function oscarFill_(text, name) {
  return String(text || '').replace(/\{name\}/g, name || 'there');
}

function oscarNameOf_(session) {
  return session && session.username ? session.username : 'there';
}

function oscarTimeOfDay_() {
  let h;
  try {
    const hasApps = typeof Utilities !== 'undefined' && typeof Session !== 'undefined';
    h = hasApps ? Number(Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'H')) : new Date().getHours();
  } catch (e) { h = new Date().getHours(); }
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}


/* ---------------------------------------------------------
   6c. PHRASE POOLS (NEW) — greetings, small talk, lead-ins, closers
--------------------------------------------------------- */

var OSCAR_GREET_STAFF_ = [
  "Hello {name}! It is lovely to see you. I'm Oscar, and I'm here to help with today's attendance. What would you like to do?",
  "Hi {name}! Oscar here. I'm ready to help you submit your class attendance whenever you are.",
  "Welcome, {name}! I'm Oscar. Need a hand entering the numbers or understanding a figure? Just ask me.",
  "Hello there, {name}! Hope your day is going well. Shall we get your class attendance sorted?",
  "Hi {name}, great to see you! I can guide you step by step through submitting attendance. Where shall we start?",
  "Hey {name}! Oscar at your service. Ask me anything about submitting or correcting attendance.",
  "Nice to see you, {name}! Let me know if you would like help with today's register.",
  "Hello {name}! I'm all ears. Is there something about attendance I can explain today?",
  "Hi {name}! Your friendly attendance assistant is here. How can I make your day easier?",
  "Welcome back, {name}! Would you like to check what you have already submitted today?",
  "Good to have you here, {name}! Ask me how to submit, fix a mistake, or understand your numbers.",
  "Hello {name}! Every pupil counted, every day, and I'm here to help you do it. What do you need?",
  "Hi {name}! Need a quick reminder of how the attendance page works? Just ask me."
];

var OSCAR_GREET_ADMIN_ = [
  "Hello {name}! Oscar here, ready with your school attendance insights. Would you like today's summary?",
  "Welcome, {name}! I can brief you on the whole school, a single class, or who has not submitted yet. Where shall we begin?",
  "Hi {name}! Good to see you. Shall I check how attendance looks across the school today?",
  "Hello {name}! I'm ready to compare classes, boys and girls, or different days. What would you like to see?",
  "Hi there, {name}! Would you like a quick look at which classes need attention today?",
  "Welcome back, {name}! Ask me for rankings, trends or a class summary and I'll go through the records for you.",
  "Hey {name}! Oscar at your service. Shall I find out who has not submitted attendance yet?",
  "Good to see you, {name}! I can also help you download reports. What would you like to do first?",
  "Hello {name}! Ready when you are. Try asking me to compare today with yesterday.",
  "Hi {name}! Your attendance assistant is here. Would you like the school briefing for today?",
  "Nice to see you, {name}! I can break attendance down by class, by gender or by day. Just say the word.",
  "Hello {name}! Let's keep every pupil counted. What would you like me to look into?"
];

function oscarGreeting_(session) {
  const admin = oscarRoleOf_(session) === 'ADMIN';
  const g = oscarFill_(oscarPick_(admin ? 'greetA' : 'greetS', admin ? OSCAR_GREET_ADMIN_ : OSCAR_GREET_STAFF_), oscarNameOf_(session));
  return g;
}

/* A fresh welcome message for when the chat is opened.
   Call it from your backend if you want the opening message to change
   every time (see the note in the hand-over message). */
function oscarWelcomeMessage_(session) {
  const admin = oscarRoleOf_(session) === 'ADMIN';
  const g = oscarFill_(oscarPick_(admin ? 'greetA' : 'greetS', admin ? OSCAR_GREET_ADMIN_ : OSCAR_GREET_STAFF_), oscarNameOf_(session));
  return oscarTimeOfDay_() + '! ' + g;
}

var OSCAR_HOWRU_ = [
  "I'm doing well, thank you for asking! How can I help you with attendance today?",
  "Feeling great, {name}! What would you like to look at today?",
  "All good on my side, thank you! Ready to help with anything attendance related.",
  "I'm wonderful, thanks {name}! What can I do for you?"
];
var OSCAR_THANKS_ = [
  "You're welcome, {name}! Is there anything else you would like to check?",
  "My pleasure, {name}! Would you like to ask me something else?",
  "Anytime, {name}! Let me know if you need anything else.",
  "Glad I could help, {name}! Is there another question on your mind?",
  "No problem at all! Would you like me to look into anything else?"
];
var OSCAR_BYE_ = [
  "Goodbye, {name}! Have a productive day.",
  "See you soon, {name}! I'll be here whenever you need me.",
  "Take care, {name}! Come back anytime.",
  "Bye for now, {name}! Wishing you a lovely day."
];
var OSCAR_WHO_ = [
  "I'm Oscar, the school attendance assistant for G.S St Michael Kabare II. I can guide you through the system and help administrators understand attendance records.",
  "My name is Oscar! I'm the attendance assistant at G.S St Michael Kabare II, here to guide you through the system and explain the attendance figures.",
  "I'm Oscar, a robot assistant built into the G.S St Michael Kabare II attendance system. Ask me anything about attendance, {name}!"
];
var OSCAR_OK_ = [
  "Great! Let me know if there is anything else I can help you with.",
  "Wonderful! Is there anything else you would like to ask?",
  "Perfect! I'm here if you need anything else, {name}.",
  "Alright! Just say the word if you have another question."
];
var OSCAR_SORRY_ = [
  "No problem at all, {name}. How can I help?",
  "That's perfectly fine, {name}! What would you like to ask?",
  "No worries! Tell me what you need and we'll sort it out."
];
var OSCAR_NIGHT_ = [
  "Thank you, {name}! Have a lovely time. See you next time.",
  "Rest well, {name}! I'll be here when you come back.",
  "You too, {name}! Take care."
];
var OSCAR_PRAISE_ = [
  "That is very kind of you, {name}! I'm happy to help. What else can I do for you?",
  "Thank you, {name}! You've made my day. Is there anything else you would like to check?",
  "Aww, thank you! I'm always glad to be useful. What would you like to look at next?"
];

/* "Exactly here is...", "I've gone through...", "Perfect...", "Yes, you can..." */
var OSCAR_LEAD_DATA_ = [
  "Exactly, here is what I found:",
  "I've gone through the records and found this:",
  "Perfect! Here is what the records show:",
  "Sure thing, here you go:",
  "Alright, I've checked the attendance records. Here is what I found:",
  "Here is the picture from the records:",
  "Done! I've looked through the records and this is what stands out:",
  "Great question! This is what the figures say:",
  "Of course! Here is what I found:",
  "Let me share what I found in the records:",
  "Yes, I have it right here:",
  "I've had a careful look at the records. Here is the result:"
];
var OSCAR_LEAD_INFO_ = [
  "Exactly, here is what you need to know:",
  "Good question! Here is the answer:",
  "Perfect, let me explain:",
  "Sure, happy to help! Here you go:",
  "Of course! Here is what I can tell you:",
  "Great, I have the answer right here:",
  "Alright, here is the explanation:",
  "I'm glad you asked! Here it is:"
];
var OSCAR_LEAD_HOW_ = [
  "Of course, here is how to do it:",
  "Sure, it is easy! Here are the steps:",
  "Happy to guide you. Here is how:",
  "Perfect, let me walk you through it:",
  "Exactly, here is what to do:",
  "Great question! Here is how it works:",
  "No problem at all. Here is the way to do it:"
];
var OSCAR_LEAD_YES_ = [
  "Yes, you can! Here is how:",
  "Yes, absolutely! Here is what to do:",
  "Yes, of course! Let me show you:",
  "Yes, you can do that. Here is how:"
];

var OSCAR_CLOSE_KB_ = {
  submit: [
    "Would you like to know how to correct a mistake after submitting?",
    "Shall I also explain what the numbers mean?",
    "Would you like me to tell you why a submission might not go through?",
    "Is there another step you would like me to walk you through?",
    "Would you like to check what you have submitted today?"
  ],
  fix: [
    "Would you like me to show you how to submit attendance step by step?",
    "Shall I explain what the numbers mean so it is easier to double-check them?",
    "Would you like to check what you have submitted today?",
    "Is there anything else you would like to fix or understand?"
  ],
  meaning: [
    "Would you like me to explain how the attendance percentage is worked out?",
    "Shall I tell you what counts as a good attendance percentage?",
    "Would you like to see today's summary next?",
    "Is there another figure you would like me to explain?"
  ],
  admin_view: [
    "Would you like me to give you the school summary for today?",
    "Shall I check which classes have not submitted yet?",
    "Would you like to see how the classes rank today?",
    "Would you like me to compare today with yesterday?",
    "Is there something else you would like to do with the reports?"
  ],
  login: [
    "Would you like help with anything else once you are logged in?",
    "Shall I show you how to submit attendance after you log in?",
    "Is there anything else troubling you with the system?",
    "Would you like me to explain anything else?"
  ],
  about: [
    "What would you like to explore first?",
    "Would you like to see what I can do for you?",
    "Is there something about attendance you would like to ask me?",
    "How can I help you today?"
  ],
  generic_staff: [
    "Is there anything else you would like to know about attendance?",
    "Would you like me to explain anything else, {name}?",
    "Would you like to ask me another question?",
    "Shall I walk you through anything else?",
    "Feel free to ask me another question whenever you are ready."
  ],
  generic_admin: [
    "Is there anything else you would like me to check?",
    "Would you like me to look into something else, {name}?",
    "Shall I give you the school summary for today?",
    "Would you like to ask me another question?",
    "Feel free to ask me something else whenever you are ready."
  ]
};

var OSCAR_KB_CLOSEKEY_ = {
  how_submit: 'submit', when_submit: 'submit', non_school_day: 'submit',
  cannot_submit: 'fix', correct_mistake: 'fix', already_submitted: 'fix', future_date: 'fix', offline: 'fix',
  percentage_meaning: 'meaning', numbers_meaning: 'meaning', present_absent_defs: 'meaning', good_pct: 'meaning',
  why_attendance_matters: 'meaning', trend_meaning: 'meaning', attention_meaning: 'meaning', boys_girls_total: 'meaning',
  download_report: 'admin_view', class_howto: 'admin_view', date_howto: 'admin_view', monitoring_howto: 'admin_view',
  history_howto: 'admin_view', dashboard_howto: 'admin_view', tips: 'admin_view',
  login_help: 'login', session_expired: 'login', logout: 'login', login_serial: 'login', remember_me: 'login',
  about_me: 'about', capabilities: 'about', oscar_tools: 'about', clear_safe: 'about', dark_mode: 'about'
};

var OSCAR_CLOSE_DATA_ = {
  school_summary: [
    "Would you like me to show which classes need attention?",
    "Shall I compare boys and girls for you?",
    "Would you like to see how the classes rank?",
    "Would you like to see how today compares with yesterday?",
    "Would you like me to check which classes have not submitted yet?"
  ],
  class_summary: [
    "Would you like me to compare boys and girls in this class?",
    "Would you like to see this class's trend over the past week?",
    "Shall I summarise another class for you?",
    "Would you like me to compare this class with another one?"
  ],
  gender: [
    "Would you like to see how the classes rank?",
    "Shall I show the attendance trend over the past week?",
    "Would you like a summary for one particular class?",
    "Would you like to know which classes need attention?"
  ],
  rank: [
    "Would you like me to show which classes need attention?",
    "Shall I compare boys and girls?",
    "Would you like to see the trend for the past week?",
    "Would you like a closer look at one of these classes?"
  ],
  attention: [
    "Would you like me to rank all the classes?",
    "Shall I check which classes have not submitted?",
    "Would you like a closer look at one of these classes?",
    "Would you like to see the attendance trend?"
  ],
  not_submitted: [
    "Would you like to know which teachers have already submitted?",
    "Shall I give you the school summary for the classes that have submitted so far?",
    "Is there anything else you would like to check?",
    "Would you like to see which classes need attention?"
  ],
  teachers_submitted: [
    "Would you like to see who has not submitted yet?",
    "Shall I give you the school summary for today?",
    "Would you like to see how the classes rank?",
    "Is there anything else you would like to check?"
  ],
  trend: [
    "Would you like me to compare two particular days?",
    "Shall I show which classes need attention?",
    "Would you like to see the trend for one class?",
    "Would you like to see how the classes rank?"
  ],
  compare_days: [
    "Would you like me to compare boys and girls as well?",
    "Would you like to see the attendance trend for the week?",
    "Would you like to compare another pair of days?",
    "Would you like the full summary for one of these days?"
  ],
  compare_classes: [
    "Would you like me to compare boys and girls in these classes?",
    "Shall I show how all the classes rank?",
    "Would you like to compare another pair of classes?",
    "Would you like the trend for one of them?"
  ],
  counts: [
    "Would you like the full summary for this?",
    "Shall I compare boys and girls?",
    "Would you like to know which classes have the most absences?",
    "Is there another number you would like?"
  ],
  my_submissions: [
    "Would you like to see today's attendance summary for your class?",
    "Would you like to know how to correct a number if something looks wrong?",
    "Shall I explain what the percentage means?",
    "Is there anything else you would like to check?"
  ],
  staff_summary: [
    "Would you like me to explain what these numbers mean?",
    "Would you like to know how to correct a mistake?",
    "Shall I explain how the percentage is worked out?",
    "Is there anything else I can help you with?"
  ]
};

var OSCAR_UNKNOWN_ = [
  "I'm sorry, {name}, I'm not sure I understood that one. Did you mean one of these? Tap a suggestion below, or try asking in a different way.",
  "Hmm, I haven't quite got that, {name}. Could one of these be what you meant? You can also rephrase your question.",
  "I want to get this right for you, {name}, but I'm not sure what you mean. Here are some questions I can answer. Tap one, or try again in other words.",
  "That one is new to me, {name}! I've noted it so I can learn. In the meantime, did you mean one of these?",
  "Sorry, {name}, I couldn't find a good answer to that. Perhaps one of these suggestions is close to what you need?",
  "I'm still learning, {name}, and I'm afraid I don't know this yet. Would one of these questions help instead?",
  "Oops, I'm not certain what you are asking, {name}. Please try one of these, or say it a little differently.",
  "Thank you for asking, {name}! I can't answer that just yet, but I've noted it down. Maybe one of these will help?"
];

var OSCAR_OFFTOPIC_ = [
  "That's an interesting question, {name}, but I'm built just for school attendance. I'd love to help with something in that area. Perhaps one of these?",
  "I wish I could help with that, {name}, but my speciality is attendance and the attendance system. Would one of these help instead?",
  "Good thinking, {name}, but that is outside what I know. I'm at my best with attendance questions. Shall we try one of these?"
];

var OSCAR_NODATA_ADMIN_ = [
  "I've gone through the records, {name}, but I couldn't find any attendance {what} {when}. It may simply not have been submitted yet. Would you like me to check who hasn't submitted?",
  "Hmm, there is nothing recorded {what} {when} at the moment. That usually means the register has not been submitted yet. Would you like to try a different date?",
  "I looked carefully, {name}, and there are no attendance records {what} {when}. Perhaps it was a non-school day, or teachers have not submitted yet.",
  "Sorry, {name}, the records are empty {what} {when}. If you expected data, the Monitoring section can show who is still pending.",
  "I searched the records but came up empty {what} {when}. Shall we try another date?",
  "There is no attendance on file {what} {when} just yet. Would you like me to look at yesterday instead?"
];
var OSCAR_NODATA_STAFF_ = [
  "I've checked, {name}, but I couldn't find any attendance submitted {what} {when}. Would you like me to show you how to submit it?",
  "Nothing has been recorded {what} {when} yet. Whenever you are ready, I can walk you through submitting it.",
  "Hmm, I don't see any submission {what} {when}. Would you like me to explain the steps to submit attendance?",
  "The records show no attendance {what} {when} so far. Shall I guide you through the submission page?",
  "I looked through the records and found nothing {what} {when}. If you have not submitted yet, I can help you do it."
];

var OSCAR_NOPROVIDER_ = [
  "I'm sorry, {name}, I can't reach the attendance records at the moment. Please try again in a little while, or check the Dashboard directly.",
  "Oh dear, {name}, I couldn't open the attendance records just now. Please try again shortly.",
  "I'm having trouble reading the records right now, {name}. Please give it a moment and ask me again."
];

var OSCAR_ERROR_ = [
  "Oops, something went wrong while I was checking the records. Please try again in a moment.",
  "I'm sorry, I ran into a small problem while looking that up. Could you ask me again, please?",
  "Sorry about that! I couldn't finish checking the records. Please try once more."
];

var OSCAR_ADMINONLY_ = [
  "That is an administrator feature, so I can't open it for you. Please ask your school administrator for help with it. I'm happy to help with submitting attendance or understanding the numbers.",
  "I'm afraid that one is for administrators only. Your school administrator can help you with it. In the meantime, would you like me to explain how to submit attendance or what the numbers mean?"
];

var OSCAR_STAFF_DECLINE_ = [
  "That view is for school administrators, {name}, so I can't share it here. I can show what you have submitted, or explain how to submit and read the numbers. What would you prefer?",
  "I'm sorry, {name}, school-wide figures are kept for administrators. I'd be glad to help with your own class attendance instead. Would one of these help?"
];


/* ---------------------------------------------------------
   6d. HUMANISE (NEW): lead-in + answer + closing question
--------------------------------------------------------- */

function oscarCloserKey_(id, role) {
  let k = OSCAR_KB_CLOSEKEY_[id] || 'generic';
  if (role === 'ADMIN' && (k === 'submit' || k === 'fix')) k = 'admin_view';
  if (k === 'generic') k = role === 'ADMIN' ? 'generic_admin' : 'generic_staff';
  return k;
}

function oscarHumanise_(text, id, nq, role, name) {
  const NOLEAD = { about_me: 1, capabilities: 1 };
  const YESIDS = { how_submit: 1, correct_mistake: 1, download_report: 1, class_howto: 1, date_howto: 1, use_system: 1, dark_mode: 1, tips: 1, history_howto: 1, monitoring_howto: 1 };
  const canQ = /\b(can i|can we|is it possible|may i|am i able)\b/.test(nq || '');
  const howQ = /\bhow (do|can|to|should|would)\b/.test(nq || '') || /^(where|steps)\b/.test(nq || '');
  let lead = '';
  if (!NOLEAD[id]) {
    lead = canQ && YESIDS[id] ? oscarPick_('leadY', OSCAR_LEAD_YES_)
      : howQ ? oscarPick_('leadH', OSCAR_LEAD_HOW_)
      : oscarPick_('leadI', OSCAR_LEAD_INFO_);
  }
  const key = oscarCloserKey_(id, role);
  const closer = oscarFill_(oscarPick_('closeKb_' + key, OSCAR_CLOSE_KB_[key]), name);
  return (lead ? lead + '\n' : '') + text + '\n' + closer;
}

/* Follow-up suggestions after knowledge answers. Every question here is answerable. */
function oscarKbFollow_(id, role) {
  const S = {
    sub: 'How do I submit attendance?', fix: 'How do I correct an attendance mistake?', pct: 'What does attendance percentage mean?',
    num: 'What do the numbers mean?', why: 'Why can’t I submit?', mine: 'What attendance have I submitted today?',
    sum: 'Show me today’s attendance summary', good: 'What is a good attendance percentage?', can: 'What can you do?'
  };
  const A = {
    sum: 'Summarise today for the whole school', who: 'Who hasn’t submitted today?', att: 'Which classes need attention?',
    rank: 'Rank classes by attendance', gen: 'Compare boys’ and girls’ attendance', trend: 'Show attendance trends',
    dl: 'How do I download a report?', use: 'How do I use the system?', cmp: 'Compare today with yesterday',
    low: 'Which class has the lowest attendance today?', teach: 'Which teachers have submitted attendance?', pct: 'What does attendance percentage mean?'
  };
  const staff = {
    how_submit: [S.fix, S.num, S.why], cannot_submit: [S.sub, S.fix], correct_mistake: [S.sub, S.num, S.pct],
    percentage_meaning: [S.num, S.good, S.sum], numbers_meaning: [S.pct, S.good, S.sub], present_absent_defs: [S.num, S.pct],
    date_howto: [S.mine, S.sum], why_attendance_matters: [S.sub, S.num], when_submit: [S.sub, S.why],
    non_school_day: [S.sub, S.num], login_help: [S.sub, S.can], session_expired: [S.sub, S.can], logout: [S.sub, S.can],
    login_serial: [S.sub, S.can], remember_me: [S.sub, S.can], good_pct: [S.pct, S.num, S.sum],
    use_system: [S.sub, S.fix, S.num], capabilities: [S.sub, S.fix, S.why], oscar_tools: [S.can, S.sub],
    already_submitted: [S.fix, S.mine], future_date: [S.sub, S.why], offline: [S.sub, S.why], boys_girls_total: [S.sub, S.num],
    dark_mode: [S.sub, S.can], class_missing: [S.sub, S.why], tips: [S.num, S.why]
  };
  const admin = {
    how_submit: [A.use, A.sum], cannot_submit: [A.who, A.sum], correct_mistake: [A.sum, A.who],
    percentage_meaning: [A.sum, A.att, A.gen], numbers_meaning: [A.sum, A.rank], present_absent_defs: [A.sum, A.gen],
    download_report: [A.sum, A.use, A.rank], class_howto: [A.sum, A.low, 'Summarise one class'], date_howto: [A.sum, A.cmp, A.trend],
    attention_meaning: [A.att, A.rank, A.who], trend_meaning: [A.trend, A.att, A.rank], why_attendance_matters: [A.sum, A.att],
    when_submit: [A.who, A.sum], non_school_day: [A.who, A.sum], login_help: [A.use, A.sum], session_expired: [A.use, A.sum],
    logout: [A.use, A.sum], login_serial: [A.use, A.sum], remember_me: [A.use, A.sum], good_pct: [A.att, A.rank, A.pct],
    use_system: [A.sum, A.who, A.dl], capabilities: [A.sum, A.who, A.att], oscar_tools: [A.sum, A.use],
    monitoring_howto: [A.who, A.teach, A.sum], history_howto: [A.trend, A.cmp, A.sum], dashboard_howto: [A.sum, A.dl, A.trend],
    tips: [A.att, A.trend, A.rank], dark_mode: [A.use, A.sum], class_missing: [A.use, A.sum]
  };
  const list = role === 'ADMIN'
    ? (admin[id] || [A.sum, A.who, A.att])
    : (staff[id] || [S.sub, S.num, S.fix]);
  return list.slice(0, 3);
}


/* ---------------------------------------------------------
   7. KNOWLEDGE BASE — "how do I…" and "what does … mean" answers
   Edit the wording here to match your exact screens/buttons.
   roles: 'ALL' or 'ADMIN' (admin-only topics are politely
   declined for teachers).  answer: text or {ADMIN:…, STAFF:…}.
   Text supports **bold** and "- " bullets (Oscar's chat renders them).
--------------------------------------------------------- */

function oscarKnowledgeBase_() {
  return [

    // --- NEW: placed first so they are not swallowed by the broader "how ... submit" rule ---
    {
      id: 'monitoring_howto', roles: 'ADMIN',
      test: function(q) {
        return /\b(how|where)\b.*\b(see|check|know|find|view)\b.*\b(who|which)\b.*\b(submitted|submit)\b/.test(q) ||
          /\bmonitoring (page|section|tab|screen)\b/.test(q) || /\bwhat (is|does) (the )?monitoring\b/.test(q);
      },
      answer:
        '**Seeing who has submitted**\n' +
        '- Open the **Monitoring** tab and choose the date.\n' +
        '- Press **Check attendance status**.\n' +
        '- You will see which classes are submitted or missing, and which staff have submitted.\n' +
        'You can also simply ask me: "Who hasn\'t submitted today?".'
    },

    {
      id: 'history_howto', roles: 'ADMIN',
      test: function(q) {
        return /\b(how|where)\b.*\b(history|past records|old records|previous records|earlier records)\b/.test(q) ||
          /\bhistory (page|section|tab|screen)\b/.test(q) || /\bwhat (is|does) (the )?history\b/.test(q);
      },
      answer:
        '**Viewing attendance history**\n' +
        '- Open the **History** tab.\n' +
        '- Choose the **From** and **To** dates.\n' +
        '- Press **View history** to see every submission in that period, with staff, class and percentages.\n' +
        'For a quick look at a period you can also ask me: "Show attendance trends".'
    },

    {
      id: 'dashboard_howto', roles: 'ADMIN',
      test: function(q) {
        return /\b(how|what|where)\b.*\bdashboard\b.*\b(filter|filters|date|class|refresh|work|works|use)\b/.test(q) ||
          /\b(how|where)\b.*\b(refresh|reload)\b.*\b(dashboard|data|figures)\b/.test(q);
      },
      answer:
        '**Using the dashboard**\n' +
        '- Pick the **Dashboard date** and, if you like, a **Class filter**.\n' +
        '- Use **Previous day**, **Today** and **Next day** to move quickly between dates.\n' +
        '- Press **Refresh dashboard** to reload the latest figures.\n' +
        '- The cards, charts and the class table update for the date and class you chose.'
    },

    {
      id: 'how_submit', roles: 'ALL',
      test: function(q) {
        return /\bhow (do|can|should|would|to|must)\b.*\b(submit|send|enter|record|take|mark|fill|upload)\b/.test(q) ||
          /\b(steps|guide|procedure|process|instructions?)\b.*\b(submit|enter|record|taking)\b/.test(q) ||
          /\bsubmit(ting)? (my |the |class )?attendance\b.*\b(steps|guide|help)\b/.test(q);
      },
      answer:
        '**How to submit your class attendance**\n' +
        '- Log in and open the attendance entry page for your class.\n' +
        "- Check that the date is today's date.\n" +
        '- Choose your class from the list.\n' +
        '- Enter the totals and the number present for boys and for girls (you can use the + and − buttons).\n' +
        '- Check the numbers carefully. Present should never be more than the total.\n' +
        '- Press **Submit attendance**, review the summary, then confirm and wait for the success message.\n' +
        'After you submit, the administrators can see your class in their summary.'
    },

    {
      id: 'cannot_submit', roles: 'ALL',
      test: function(q) {
        return /\bwhy\b.*\b(can ?t|cannot|can not|unable|not able|wont|won t|not)\b.*\bsubmit/.test(q) ||
          /\b(can ?t|cannot|can not|unable to|not able to|fails? to|failed to|wont|won t)\b.*\bsubmit/.test(q) ||
          /\bsubmit(ting)?\b.*\b(not working|fails|failed|error|problem|disabled|stuck|nothing happens)\b/.test(q) ||
          /\bsubmit button\b/.test(q);
      },
      answer:
        '**Common reasons attendance will not submit**\n' +
        '- Your login session expired. Log in again and retry.\n' +
        '- A number is missing, or is bigger than the class total.\n' +
        '- Attendance for your class was already submitted for that date.\n' +
        '- The date selected is wrong (for example a holiday or a future date).\n' +
        '- Weak internet. Wait a moment and try again.\n' +
        'If it still fails, tell your school administrator which class and date it was.'
    },

    {
      id: 'correct_mistake', roles: 'ALL',
      test: function(q) {
        return /\b(wrong|incorrect|mistake|mistaken|error|typo)\b.*\b(number|numbers|figure|figures|attendance|entry|data|class)\b/.test(q) ||
          /\b(correct|fix|edit|change|update|undo|amend|modify)\b.*\b(attendance|number|numbers|entry|submission|figure|figures|mistake)\b/.test(q) ||
          /\bi (entered|typed|put|submitted|wrote)\b.*\b(wrong|incorrect)\b/.test(q) ||
          /\bwrong number\b/.test(q);
      },
      answer:
        '**Correcting an attendance mistake**\n' +
        '- Do not worry, mistakes happen.\n' +
        '- If you have not submitted yet, simply fix the number and then submit.\n' +
        '- If you already submitted, open the same class and date and enter the correct numbers again if the system allows it.\n' +
        '- If it will not let you change it, tell your school administrator the class, the date and the correct numbers so they can correct it.\n' +
        'Please correct it on the same day, so the school figures stay accurate.'
    },

    {
      id: 'percentage_meaning', roles: 'ALL',
      test: function(q) {
        return /\b(percentage|percent|rate)\b.*\b(mean|means|meaning|calculated|calculate|worked out|computed|formula|define|definition)\b/.test(q) ||
          /\bhow (is|are|do you|does)\b.*\b(percentage|percent|rate)\b.*\b(calculated|worked|computed|get|found)\b/.test(q) ||
          /^what is (the )?attendance (percentage|rate)$/.test(q);
      },
      answer:
        '**Attendance percentage**\n' +
        'It shows how many learners were present out of the class total.\n' +
        '**Present ÷ Total learners × 100**\n' +
        'Example: 45 learners present in a class of 50 → 45 ÷ 50 × 100 = **90%**.\n' +
        'A higher percentage means better attendance. Many schools aim for 90% or more.'
    },

    {
      id: 'good_pct', roles: 'ALL',
      test: function(q) {
        return /\bwhat (is|s|counts as|would be|should be)\b.*\b(good|acceptable|healthy|normal|target)\b.*\b(percentage|rate|attendance)\b/.test(q) ||
          /\bwhat (do|does) the (colou?rs?|chips?)\b/.test(q) ||
          /\b(green|amber|yellow|orange|red)\b.*\b(mean|means|stand for|show|shows|indicate)\b/.test(q);
      },
      answer:
        '**What is a good attendance percentage?**\n' +
        'A common target is **90% or more**. The colours in the class table help you read it quickly:\n' +
        '- **Green**: 90% and above. Healthy attendance.\n' +
        '- **Amber**: 75% to 89%. Worth keeping an eye on.\n' +
        '- **Red**: below 75%. Needs follow-up.'
    },

    {
      id: 'numbers_meaning', roles: 'ALL',
      test: function(q) {
        return /\bwhat (do|does|are|is)\b.*\b(numbers?|figures?|columns?|totals?|fields?|boxes|results?)\b.*\bmean/.test(q) ||
          /\b(explain|understand|read)\b.*\b(numbers?|figures?|totals?|summary)\b/.test(q) ||
          /\bmeaning of (the )?(numbers?|figures?|totals?)\b/.test(q);
      },
      answer:
        '**What the numbers mean**\n' +
        '- **Present**: learners who came to school that day.\n' +
        '- **Absent**: learners who did not come.\n' +
        '- **Total**: all learners registered in the class (present + absent).\n' +
        '- **Boys / Girls**: the same counts split by gender.\n' +
        '- **Percentage**: present ÷ total × 100.\n' +
        'If a number looks wrong, ask me how to correct an attendance mistake.'
    },

    {
      id: 'boys_girls_total', roles: 'ALL',
      test: function(q) {
        return /\b(total boys|total girls|boys total|girls total)\b.*\b(what|mean|means|enter|put|write)\b/.test(q) ||
          /\bwhat (do|should) i (enter|put|write)\b.*\b(total)\b/.test(q);
      },
      answer:
        '**Total boys / Total girls**\n' +
        'Enter **everyone registered** in the class, whether they came or not. Then, in **Boys present** and **Girls present**, enter only those who came today. ' +
        'Oscar and the system work out the absent numbers for you.'
    },

    {
      id: 'present_absent_defs', roles: 'ALL',
      test: function(q) {
        return /\bwhat (does|do|is)\b.*\b(present|absent|absence|enrolment|enrollment)\b.*\bmean\b/.test(q) ||
          /\bdifference between (present|absent|enrolment|enrollment)\b/.test(q) ||
          /\bdefine (present|absent|absence|enrolment|enrollment)\b/.test(q);
      },
      answer:
        '**Present** means the learner came to school that day. **Absent** means the learner did not come. ' +
        '**Total** (enrolment) is everyone registered in the class, so present + absent = total.'
    },

    {
      id: 'download_report', roles: 'ADMIN',
      test: function(q) {
        return /\b(download|export|print|save|generate|get)\b.*\b(report|reports|pdf|excel|spreadsheet|sheet|csv)\b/.test(q) ||
          /\bhow\b.*\b(download|export|print)\b/.test(q);
      },
      answer:
        '**Downloading a report**\n' +
        '- Open the **Reports** tab.\n' +
        '- Choose **Report from**, **Report to** and, if you want just one class, the class.\n' +
        '- Press **Download CSV** to get the file, or **Print report** to print.\n' +
        '- **Use dashboard date** copies the date and class you are viewing.\n' +
        'If you only want a quick overview, you can also ask me: "Summarise today for the whole school".'
    },

    {
      id: 'class_howto', roles: 'ADMIN',
      test: function(q) {
        return /\bhow (do|can|to)\b.*\b(summari[sz]e|see|view|check|get|open)\b.*\b(one|a|single|each|specific|particular|certain)? ?class\b/.test(q);
      },
      answer:
        '**Seeing one class**\n' +
        '- Ask me with the class name, for example: "Summarise today\'s attendance for P4".\n' +
        '- Or tap "Summarise one class" in my suggestions and pick the class.\n' +
        '- You can add a date too, for example "Summarise attendance for P4 on 25 September 2026".'
    },

    {
      id: 'date_howto', roles: 'ALL',
      test: function(q) {
        return /\b(how|can)\b.*\b(ask|check|see|view|get)\b.*\b(attendance|summary)\b.*\b(date|day|past|previous|earlier|old|another|different)\b/.test(q) ||
          /\b(attendance|summary) (for|on|of) (a |an )?(past|previous|earlier|another|different|specific|particular) (date|day)\b/.test(q);
      },
      answer:
        '**Asking about a particular date**\n' +
        'Just type the date in your question. I understand these formats:\n' +
        '- 2026-09-25\n- 25/09/2026\n- 25 September 2026\n- September 25, 2026\n' +
        'I also understand "today", "yesterday", "day before yesterday" and "last Friday".\n' +
        'Example: "Summarise attendance for 25 September 2026".'
    },

    {
      id: 'attention_meaning', roles: 'ALL',
      test: function(q) {
        return /\bwhat (does|do|is)\b.*\b(attention|at risk|concern)\b.*\b(mean|means|defin)/.test(q) ||
          /\bhow (do|does) you (decide|choose|know|pick)\b.*\b(attention|need)/.test(q);
      },
      answer:
        '**Classes that need attention**\n' +
        'Usually these are classes with lower attendance than the rest of the school (below 90%, or well under the school average), ' +
        'a sudden drop compared with the day before, or no attendance submitted yet. Ask me "Which classes need attention?" to see them from the latest figures.'
    },

    {
      id: 'trend_meaning', roles: 'ALL',
      test: function(q) {
        return /\bwhat (is|are|does)\b.*\b(trend|trends)\b/.test(q) || /\bexplain\b.*\btrends?\b/.test(q);
      },
      answer:
        '**Attendance trend**\n' +
        'A trend shows whether attendance is going up, going down or staying the same over several days or weeks. ' +
        'It helps you notice problems early instead of reacting to just one day.'
    },

    {
      id: 'why_attendance_matters', roles: 'ALL',
      test: function(q) {
        return /\bwhy (is|are|does)\b.*\battendance\b.*\b(important|matter|needed|necessary|useful)\b/.test(q) ||
          /\bimportance of (daily )?attendance\b/.test(q) || /^what is attendance$/.test(q);
      },
      answer:
        '**Why attendance matters**\n' +
        'Attendance shows which learners are at school every day. Regular attendance helps learners keep up with lessons, ' +
        'and accurate records help the school notice absences early and support learners and families.'
    },

    {
      id: 'tips', roles: 'ALL',
      test: function(q) {
        return /\b(improve|increase|boost|raise)\b.*\battendance\b/.test(q) ||
          /\btips\b.*\battendance\b/.test(q) ||
          /\bhow (can|do|to)\b.*\b(reduce|lower|cut|stop)\b.*\babsen/.test(q);
      },
      answer:
        '**Ideas to improve attendance**\n' +
        '- Follow up early with families of learners who are often absent.\n' +
        '- Look for patterns, such as particular days of the week or particular classes.\n' +
        '- Celebrate classes and learners with great attendance.\n' +
        '- Check the trends regularly so a drop is noticed in days, not weeks.\n' +
        '- Keep the register accurate and submitted on time, so everyone can trust the figures.'
    },

    {
      id: 'when_submit', roles: 'ALL',
      test: function(q) {
        return /\bwhen\b.*\b(should|must|do|can|have to)\b.*\b(submit|send|enter|record)\b/.test(q) ||
          /\b(deadline|cut ?off|time limit)\b/.test(q) ||
          /\bwhat time\b.*\b(submit|attendance)\b/.test(q);
      },
      answer:
        '**When to submit**\n' +
        'Submit attendance on every school day, as early as possible after you take the register, using the time your school has agreed. ' +
        'Submitting early lets administrators see the whole school picture the same morning.'
    },

    {
      id: 'future_date', roles: 'ALL',
      test: function(q) {
        return /\b(future|tomorrow|next day|next week|in advance|ahead of time)\b.*\b(attendance|submit|date)\b/.test(q) ||
          /\bsubmit\b.*\b(tomorrow|future|in advance)\b/.test(q);
      },
      answer:
        '**Dates in the future**\n' +
        'Attendance can only be submitted for today or for days that have already passed. ' +
        'Please take the register on the day itself and submit it then.'
    },

    {
      id: 'already_submitted', roles: 'ALL',
      test: function(q) {
        return /\b(already submitted|submitted twice|submit twice|twice|duplicate|double submission|submitted two times)\b/.test(q);
      },
      answer:
        '**If attendance was submitted twice**\n' +
        'Depending on how the system is set up, a second submission for the same class and date may be refused or may replace the first. ' +
        'Read the confirmation message carefully. If you see double entries or the wrong numbers, tell your school administrator the class, the date and the correct figures.'
    },

    {
      id: 'class_missing', roles: 'ALL',
      test: function(q) {
        return /\b(class|my class)\b.*\b(not (on|in|there|listed|showing|appearing|available)|missing from|cannot find|can t find|not found|is not there)\b/.test(q) ||
          /\bno class(es)? (in|on|showing|available)\b/.test(q);
      },
      answer:
        '**My class is not on the list**\n' +
        'The class list comes from the school\'s class setup. Please ask your school administrator to add your class to the CLASSES list, then refresh the page and try again.'
    },

    {
      id: 'non_school_day', roles: 'ALL',
      test: function(q) {
        return /\b(holiday|weekend|saturday|sunday|no school|school (is )?closed)\b/.test(q) &&
          /\b(should|must|need|do i|do we|can i|have to)\b/.test(q);
      },
      answer:
        'You only need to submit attendance on days when school is open. On holidays or weekends there is nothing to submit. ' +
        'If school opened on an unusual day, submit as normal.'
    },

    {
      id: 'login_serial', roles: 'ALL',
      test: function(q) {
        return /\bserial\b/.test(q) && /\b(what|where|which|forgot|forget|lost|find|get|need|enter)\b/.test(q);
      },
      answer:
        '**Serial number**\n' +
        'Your serial number is the private code given to you by the school administrator. You use it together with your username and email to sign in. ' +
        'If you forgot or lost it, please ask your school administrator. I cannot see or change it, to keep your account safe.'
    },

    {
      id: 'login_help', roles: 'ALL',
      test: function(q) {
        return /\b(forgot|forget|reset|lost|recover|change)\b.*\b(password|pin|login)\b/.test(q) ||
          /\bcan ?t (log ?in|sign ?in|login)\b/.test(q) || /\bcannot (log ?in|login|sign in)\b/.test(q) ||
          /\b(login|log in|sign in)\b.*\b(problem|issue|failed|error|not working)\b/.test(q) || /\bwrong password\b/.test(q);
      },
      answer:
        '**Login problems**\n' +
        '- Check your username, email and serial number carefully (watch capital letters).\n' +
        '- If you forgot your password or serial number, or the account is locked, please ask your school administrator to help.\n' +
        'I cannot see or change passwords, to keep your account safe.'
    },

    {
      id: 'remember_me', roles: 'ALL',
      test: function(q) {
        return /\bremember me\b/.test(q) || /\bremember my (username|email|login)\b/.test(q) || /\b(save|keep) my (login|username|email)\b/.test(q);
      },
      answer:
        '**Remember my username and email**\n' +
        'Tick the box on the sign-in page and the system will fill in your username and email next time on that same device. ' +
        'Your serial number is never saved. Avoid ticking it on a shared computer.'
    },

    {
      id: 'session_expired', roles: 'ALL',
      test: function(q) {
        return /\bsession\b.*\b(expired|expire|timeout|time out|ended)\b/.test(q) || /\b(logged out|keeps logging me out|log me out)\b/.test(q);
      },
      answer:
        'For your security, you are logged out after a period of inactivity. Just log in again and continue. ' +
        'Submit your attendance soon after logging in so the session does not run out in the middle of your work.'
    },

    {
      id: 'logout', roles: 'ALL',
      test: function(q) { return /\b(how|where)\b.*\b(log ?out|sign ?out|logout)\b/.test(q) || /^(log ?out|sign ?out)$/.test(q); },
      answer: 'Tap the gear icon at the top right and choose **Log out**. It is a good idea to log out when you finish, especially on a shared computer.'
    },

    {
      id: 'dark_mode', roles: 'ALL',
      test: function(q) {
        return /\b(dark|light|night) (mode|theme)\b/.test(q) || /\bchange (the )?(theme|colou?r scheme)\b/.test(q);
      },
      answer: 'Tap the gear icon at the top right, then choose **Dark mode** or **Light mode**. The system remembers your choice on that device.'
    },

    {
      id: 'offline', roles: 'ALL',
      test: function(q) {
        return /\b(offline|no internet|internet (is )?(down|off|slow|not working)|network (problem|error|issue)|connection (lost|problem|error))\b/.test(q);
      },
      answer:
        '**Working offline**\n' +
        'If you see the offline banner, attendance cannot be saved until you reconnect. Keep the page open, wait for the internet to return, then press **Submit attendance** again and check for the success message.'
    },

    {
      id: 'use_system', roles: 'ALL',
      test: function(q) {
        return /\bhow (do|can|to|does)\b.*\b(use|navigate|operate|work with|work)\b.*\b(system|app|website|site|dashboard|platform|this)\b/.test(q) ||
          /\b(getting started|guide me|show me around|help me use|new here)\b/.test(q);
      },
      answer: {
        ADMIN:
          '**Using the system as an administrator**\n' +
          '- **Dashboard**: choose a date and, if needed, a class.\n' +
          '- **Monitoring**: check which classes and staff have submitted, and which have not.\n' +
          '- **Reports**: download a CSV or print a report.\n' +
          '- **History**: look back at past submissions.\n' +
          '- Ask me anything, for example "Summarise today for the whole school" or "Who hasn\'t submitted today?".',
        STAFF:
          '**Using the system as a teacher**\n' +
          '- Log in and open the attendance entry page for your class.\n' +
          '- Enter today\'s numbers and submit.\n' +
          '- If you make a mistake, ask me how to correct it.\n' +
          '- Ask me anything about the numbers, for example "What does attendance percentage mean?".',
        ALL: 'Log in, open the attendance page, enter your class numbers and submit. Ask me if you get stuck on any step.'
      }
    },

    {
      id: 'capabilities', roles: 'ALL',
      test: function(q) {
        return /\bwhat (can|do) you (do|know)\b/.test(q) || /\bhow can you help\b/.test(q) ||
          /\bwhat (can|should|do) i ask\b/.test(q) || /\b(your|oscar s) (features|abilities|capabilities)\b/.test(q) ||
          /^(help|help me|menu|options)$/.test(q);
      },
      answer: {
        ADMIN:
          '**I can help you with**\n' +
          '- A school-wide attendance briefing for today or any date\n' +
          '- A summary for one class (just name the class)\n' +
          '- Which classes or teachers have not submitted\n' +
          '- Class rankings, lowest and highest attendance\n' +
          '- Boys vs girls, for the whole school or for one class\n' +
          '- Comparing two days, or two classes\n' +
          '- Trends over the past week, month or term\n' +
          '- How to use the system and download reports\n' +
          'Tap one of my suggestions or just type your question.',
        STAFF:
          '**I can help you with**\n' +
          '- How to submit your class attendance step by step\n' +
          '- What you have submitted today\n' +
          '- Correcting a mistake\n' +
          '- What the numbers and percentages mean\n' +
          '- Why something will not submit\n' +
          'Tap one of my suggestions or just type your question.',
        ALL: 'I can guide you through the attendance system and explain attendance figures. Just type your question.'
      }
    },

    {
      id: 'oscar_tools', roles: 'ALL',
      test: function(q) {
        return /\b(voice|microphone|mic|dictate|read aloud|read (it|answers?) (out|aloud)|clear (the |my )?(chat|conversation)|maximi[sz]e|expand|minimi[sz]e|kinyarwanda|french|change language|language)\b/.test(q) &&
          !/\b(summari|attendance|class|present|absent)\b/.test(q);
      },
      answer:
        '**Using my chat tools**\n' +
        '- **Microphone**: tap it, speak, then check the text and press send.\n' +
        '- **Read aloud**: tap the speaker icon under my answer. Tap again to stop.\n' +
        '- **Copy**: tap the copy icon under an answer.\n' +
        '- **Expand / minimise**: use the buttons at the top of the chat.\n' +
        '- **Language**: choose English, Kinyarwanda or French. The chat buttons change language; my answers may still be in English.\n' +
        '- **Clear**: the bin icon clears only this conversation. It never deletes attendance records.'
    },

    {
      id: 'clear_safe', roles: 'ALL',
      test: function(q) {
        return /\b(clear|delete|remove)\b.*\b(chat|conversation)\b.*\b(attendance|record|records|data)\b/.test(q) || /\bdoes clearing\b/.test(q);
      },
      answer: 'No. Clearing the conversation only removes the chat messages on your screen. Attendance records and all school data stay exactly as they are.'
    },

    {
      id: 'about_me', roles: 'ALL',
      test: function(q) {
        return /\bare you (an? )?(ai|robot|bot|human|real|chatgpt|gpt|machine|person)\b/.test(q) ||
          /\bwho (made|built|created|developed|programmed) you\b/.test(q) || /\b(what|who) is oscar\b/.test(q) || /\babout oscar\b/.test(q);
      },
      answer:
        "I'm Oscar, a robot assistant built into the G.S St Michael Kabare II attendance system. " +
        "I'm not a person. I answer from the school's attendance records and my built-in guides, and I'm here to make attendance easier."
    }
  ];
}

function oscarFindKnowledge_(q) {
  const nq = oscarNormalizeQuestion_(q);
  if (!nq) return null;
  const kb = oscarKnowledgeBase_();
  for (let i = 0; i < kb.length; i++) {
    try { if (kb[i].test(nq)) return kb[i]; } catch (e) {}
  }
  return null;
}

/* Same name, same arguments, same {reply} shape.
   Now the answer gets a shuffled lead-in, a friendly closing question,
   and (extra, optional) a few follow-up suggestions. */
function oscarKnowledgeReply_(q, session) {
  const entry = oscarFindKnowledge_(q);
  if (!entry) return null;
  const role = oscarRoleOf_(session);
  if (entry.roles === 'ADMIN' && role && role !== 'ADMIN') {
    return { reply: oscarPick_('adminonly', OSCAR_ADMINONLY_), suggestions: oscarKbFollow_('how_submit', role) };
  }
  let ans = entry.answer;
  if (ans && typeof ans === 'object') ans = ans[role] || ans.ALL || ans.STAFF || ans.ADMIN;
  const nq = oscarNormalizeQuestion_(q);
  return {
    reply: oscarHumanise_(String(ans), entry.id, nq, role, oscarNameOf_(session)),
    suggestions: oscarKbFollow_(entry.id, role)
  };
}


/* ---------------------------------------------------------
   8. INTENT DETECTION for the attendance-data questions
   (answers need your sheet data, so these only CLASSIFY).
   Returns: 'my_submissions' | 'not_submitted' | 'teachers_submitted' |
            'attention' | 'rank' | 'gender' | 'trend' | 'class_summary' |
            'school_summary' | 'counts' | null
--------------------------------------------------------- */

function oscarDetectIntent_(q, classNames) {
  const t = oscarNormalizeQuestion_(q);
  if (!t) return null;
  const ctxAtt = /\b(attendance|class|classes|school|students|learners|pupils|present|absent|teachers?|staff)\b/.test(t);
  const neg = /\b(not|yet|missing|pending|outstanding|late|hasn|haven|didn|isn|aren|never)\b/.test(t);
  const sub = /\b(submit|submitted|submission|submissions|sent|entered|recorded|reported|done|filled)\b/.test(t);

  if (/\b(what|which)\b.*\b(have i|did i|i have|i ve)\b.*\b(submitted|sent|entered|recorded)\b/.test(t) || /\bmy (submission|submissions|submitted|class attendance)\b/.test(t)) return 'my_submissions';
  if ((neg && sub) || /\b(missing|pending|outstanding) (attendance|submissions?|classes)\b/.test(t)) return 'not_submitted';
  if (/\b(teachers?|staff)\b/.test(t) && sub) return 'teachers_submitted';
  if (/\bneeds? attention\b|\bneeding attention\b|\bconcern|\bstruggl|\bat risk\b|\bworr|\blow attendance\b|\bpoor attendance\b|\bproblem (classes|areas)\b/.test(t)) return 'attention';
  if (ctxAtt && /\b(rank|ranking|rankings|ranked|league|leaderboard|best|top|highest|lowest|worst|performing|order)\b/.test(t)) return 'rank';
  if (/\bboys?\b.*\bgirls?\b|\bgirls?\b.*\bboys?\b|\bgender\b|\bmale\b.*\bfemale\b/.test(t)) return 'gender';
  if (ctxAtt && (/\b(trend|trends|over time|progress|pattern|patterns|improv\w*|declin\w*|weekly|monthly|termly)\b/.test(t) || /\b(last|past|previous|this) (week|month|term|few days)\b/.test(t))) return 'trend';
  if (/\b(one|a|single|specific|particular|each|certain) class\b/.test(t) || oscarExtractClass_(t, classNames)) return 'class_summary';
  if (/\b(summari[sz]e|summary|briefing|brief me|overview|snapshot|status|report on)\b/.test(t) && /\b(school|whole|entire|all|everyone|overall|today|attendance)\b/.test(t)) return 'school_summary';
  if (/\bhow many\b.*\b(present|absent|students|learners|pupils|boys|girls)\b/.test(t)) return 'counts';
  if (/\b(today|yesterday)\b.*\battendance\b|\battendance\b.*\b(today|yesterday)\b/.test(t)) return 'school_summary';
  return null;
}


/* ---------------------------------------------------------
   9. CLASS NAME EXTRACTION
   Pass the list of class names you already read from the sheet.
   Handles "P4", "p 4", "P4A". Longest match wins.
--------------------------------------------------------- */

function oscarExtractClass_(question, classNames) {
  if (!classNames || !classNames.length) return null;
  const q = oscarNormalizeQuestion_(question).replace(/\b([a-z]{1,2})\s+(\d{1,2})\b/g, '$1$2');
  let best = null;
  classNames.forEach(function(name) {
    const n = oscarNormalizeQuestion_(name).replace(/\s+/g, '');
    if (!n) return;
    const re = new RegExp('(^|[^a-z0-9])' + n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![a-z0-9])');
    if (re.test(q) && (!best || n.length > oscarNormalizeQuestion_(best).replace(/\s+/g, '').length)) best = name;
  });
  return best;
}


/* ---------------------------------------------------------
   10. RELATIVE DATES: today, yesterday, day before yesterday,
       last <weekday>.  Explicit dates still go through
       oscarExtractDate_ first, so existing behaviour is unchanged.
--------------------------------------------------------- */

function oscarDateOffset_(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const hasApps = typeof Utilities !== 'undefined' && typeof Session !== 'undefined';
  if (hasApps) return Utilities.formatDate(d, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  return d.toISOString().slice(0, 10);
}

function oscarExtractDateSmart_(question) {
  const explicit = oscarExtractDate_(question);
  if (explicit) return explicit;
  const q = oscarNormalizeQuestion_(question);
  if (/\bday before yesterday\b/.test(q)) return oscarDateOffset_(-2);
  if (/\byesterday\b/.test(q)) return oscarDateOffset_(-1);
  const m = q.match(/\blast (monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/);
  if (m) {
    const idx = { sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6 };
    const hasApps = typeof Utilities !== 'undefined' && typeof Session !== 'undefined';
    const now = new Date();
    const today = hasApps ? Number(Utilities.formatDate(now, Session.getScriptTimeZone(), 'u')) % 7 : now.getDay();
    const diff = ((today - idx[m[1]] + 7) % 7) || 7;
    return oscarDateOffset_(-diff);
  }
  if (/\b(today|this morning|right now)\b/.test(q)) return oscarDateOffset_(0);
  return null;
}

function oscarExtractPeriod_(question) {
  const q = oscarNormalizeQuestion_(question);
  if (/\b(this|last|past|previous|weekly)\b.*\bweek\b|\bweekly\b/.test(q)) return 'week';
  if (/\b(this|last|past|previous)\b.*\bmonth\b|\bmonthly\b/.test(q)) return 'month';
  if (/\b(this|last|past|previous)\b.*\bterm\b|\btermly\b/.test(q)) return 'term';
  return null;
}


/* ---------------------------------------------------------
   11. ONE-CALL HELPER (optional): everything Oscar can tell from
       the wording alone, for use by your data code.
--------------------------------------------------------- */

function oscarAnalyseQuestion_(question, classNames) {
  return {
    q: oscarNormalizeQuestion_(question),
    intent: oscarDetectIntent_(question, classNames),
    className: oscarExtractClass_(question, classNames),
    date: oscarExtractDateSmart_(question),
    period: oscarExtractPeriod_(question)
  };
}


/* =========================================================
   ===  "DID YOU MEAN…?" + UNANSWERED-QUESTIONS LOG  =======
========================================================= */

/* Where unanswered questions are recorded.
   Leave the ID empty to use the spreadsheet this script is attached to.
   (If your script is standalone, paste the Spreadsheet ID between the quotes.) */
var OSCAR_LOG_SPREADSHEET_ID_ = '';
var OSCAR_UNANSWERED_SHEET_   = 'Oscar_Unanswered';


/* ---------------------------------------------------------
   12. QUESTIONS OSCAR KNOWS (used for "Did you mean…?")
   r: 'ALL' | 'ADMIN' | 'STAFF'.  kw: extra words people may use.
   Every question here is one the system can already answer.
--------------------------------------------------------- */

function oscarKnownQuestions_() {
  return [
    { q: 'How do I submit attendance?', r: 'ALL', kw: 'send enter record register take mark fill daily upload class' },
    { q: 'How do I correct an attendance mistake?', r: 'ALL', kw: 'wrong error edit change fix update undo typo incorrect' },
    { q: 'What does attendance percentage mean?', r: 'ALL', kw: 'rate calculate formula percent explain meaning' },
    { q: 'What is a good attendance percentage?', r: 'ALL', kw: 'target acceptable healthy colours green amber red' },
    { q: 'What do the numbers mean?', r: 'ALL', kw: 'figures columns total present absent explain understand read' },
    { q: 'Why can’t I submit?', r: 'ALL', kw: 'cannot problem error stuck disabled fails not working button' },
    { q: 'When should I submit attendance?', r: 'ALL', kw: 'deadline time late morning daily cut off' },
    { q: 'I forgot my password', r: 'ALL', kw: 'login log in sign reset locked account username serial' },
    { q: 'How do I use the system?', r: 'ALL', kw: 'guide help start navigate dashboard app website' },
    { q: 'What can you do?', r: 'ALL', kw: 'help features abilities ask options' },
    { q: 'Why is attendance important?', r: 'ALL', kw: 'matter importance reason purpose' },
    { q: 'How do I improve attendance?', r: 'ALL', kw: 'tips increase boost reduce absence ideas' },

    { q: 'What attendance have I submitted today?', r: 'STAFF', kw: 'my class mine done sent entered' },
    { q: 'Show me today’s attendance summary', r: 'STAFF', kw: 'my class overview present absent' },

    { q: 'Summarise today for the whole school', r: 'ADMIN', kw: 'summary briefing overview school all everyone report status' },
    { q: 'Give me today’s school attendance briefing', r: 'ADMIN', kw: 'summary overview morning report status' },
    { q: 'Summarise one class', r: 'ADMIN', kw: 'single class specific grade stream' },
    { q: 'Who hasn’t submitted today?', r: 'ADMIN', kw: 'missing pending outstanding late not yet classes teachers' },
    { q: 'Which teachers have submitted attendance?', r: 'ADMIN', kw: 'staff done sent entered completed' },
    { q: 'Which classes need attention?', r: 'ADMIN', kw: 'low problem concern worry struggling poor weak' },
    { q: 'Rank classes by attendance', r: 'ADMIN', kw: 'ranking best worst highest lowest top bottom performance order league' },
    { q: 'Which class has the lowest attendance today?', r: 'ADMIN', kw: 'worst weakest bottom least poorest' },
    { q: 'Compare boys’ and girls’ attendance', r: 'ADMIN', kw: 'gender male female difference' },
    { q: 'Compare today with yesterday', r: 'ADMIN', kw: 'days dates difference change versus before' },
    { q: 'How many students are present today?', r: 'ADMIN', kw: 'count number total present learners pupils' },
    { q: 'Show attendance trends', r: 'ADMIN', kw: 'trend pattern progress week month term improve decline over time' },
    { q: 'How do I download a report?', r: 'ADMIN', kw: 'export print pdf excel spreadsheet csv save' },
    { q: 'How do I see one class?', r: 'ADMIN', kw: 'view check open summary specific' },
    { q: 'How do I see who hasn’t submitted?', r: 'ADMIN', kw: 'monitoring missing pending tab' }
  ];
}

function oscarStarterQuestions_(session) {
  return oscarRoleOf_(session) === 'ADMIN'
    ? ['Summarise today for the whole school', 'Who hasn’t submitted today?', 'How do I use the system?']
    : ['How do I submit attendance?', 'What do the numbers mean?', 'Why can’t I submit?'];
}


/* ---------------------------------------------------------
   13. SIMPLE FUZZY MATCHING (no external service)
--------------------------------------------------------- */

function oscarKey_(w) {
  if (w.length < 4) return w;
  if (/ies$/.test(w)) w = w.slice(0, -3) + 'y';
  else if (/(sses|ches|shes|xes)$/.test(w)) w = w.slice(0, -2);
  else if (/[^s]s$/.test(w)) w = w.slice(0, -1);
  return w.slice(0, 6);
}

function oscarTokenKeys_(text) {
  const stop = {
    the: 1, an: 1, is: 1, are: 1, do: 1, does: 1, did: 1, you: 1, your: 1, me: 1, my: 1, we: 1, to: 1, of: 1, for: 1,
    on: 1, in: 1, it: 1, this: 1, that: 1, what: 1, how: 1, can: 1, please: 1, and: 1, or: 1, with: 1, have: 1, has: 1,
    about: 1, tell: 1, show: 1, give: 1, want: 1, who: 1, which: 1, when: 1, where: 1, there: 1, any: 1, some: 1, today: 1, was: 1, will: 1, attendance: 1
  };
  const out = {};
  oscarNormalizeQuestion_(text).split(' ').forEach(function(w) {
    if (w.length > 1 && !stop[w]) out[oscarKey_(w)] = true;
  });
  return out;
}

function oscarSuggestSimilar_(question, session, max) {
  max = max || 3;
  const role = oscarRoleOf_(session);
  const want = role === 'ADMIN' ? { ALL: 1, ADMIN: 1 } : { ALL: 1, STAFF: 1 };   // teachers never see admin-only suggestions
  const qk = oscarTokenKeys_(question), qn = Object.keys(qk).length;
  const scored = [];

  oscarKnownQuestions_().forEach(function(c) {
    if (!want[c.r]) return;
    const ck = oscarTokenKeys_(c.q + ' ' + (c.kw || ''));
    let shared = 0;
    Object.keys(qk).forEach(function(k) { if (ck[k]) shared++; });
    if (!shared) return;
    const titleKeys = oscarTokenKeys_(c.q);
    let inTitle = 0;
    Object.keys(qk).forEach(function(k) { if (titleKeys[k]) inTitle++; });
    scored.push({ q: c.q, s: shared + inTitle * 0.5 - Object.keys(ck).length * 0.01 });
  });

  scored.sort(function(a, b) { return b.s - a.s; });
  const top = scored.length ? scored[0].s : 0;
  const out = scored.filter(function(x) { return x.s >= top * 0.6; }).slice(0, max).map(function(x) { return x.q; });
  return out.length && qn ? out : oscarStarterQuestions_(session).slice(0, max);
}


/* ---------------------------------------------------------
   14. LOG UNANSWERED QUESTIONS (never throws, never blocks a reply)
--------------------------------------------------------- */

function oscarSheetSafe_(v) {
  v = String(v == null ? '' : v);
  return /^[=+\-@]/.test(v) ? "'" + v : v;     // stops spreadsheet formula injection
}

function oscarLogUnanswered_(question, session, suggestions) {
  try {
    const raw = String(question || '').trim();
    if (!raw) return;
    const ss = OSCAR_LOG_SPREADSHEET_ID_
      ? SpreadsheetApp.openById(OSCAR_LOG_SPREADSHEET_ID_)
      : SpreadsheetApp.getActiveSpreadsheet();
    if (!ss) return;

    let sh = ss.getSheetByName(OSCAR_UNANSWERED_SHEET_);
    if (!sh) {
      sh = ss.insertSheet(OSCAR_UNANSWERED_SHEET_);
      sh.appendRow(['Time', 'User', 'Role', 'Question', 'Normalised', 'Suggested', 'Status']);
      sh.setFrozenRows(1);
      sh.getRange(1, 1, 1, 7).setFontWeight('bold');
    }
    if (sh.getLastRow() > 5000) sh.deleteRows(2, 500);   // keep the log from growing forever

    sh.appendRow([
      new Date(),
      oscarSheetSafe_(session && session.username),
      oscarRoleOf_(session),
      oscarSheetSafe_(raw.slice(0, 300)),
      oscarSheetSafe_(oscarNormalizeQuestion_(raw).slice(0, 300)),
      oscarSheetSafe_((suggestions || []).join(' | ')),
      'New'
    ]);
  } catch (e) { /* logging must never break Oscar */ }
}


/* ---------------------------------------------------------
   15. THE REPLACEMENT FOR YOUR GENERIC "I DON'T KNOW" REPLY
   Returns { reply, suggestions }. `suggestions` is optional extra
   data: an older frontend simply ignores it.
   Now polite, shuffled, and gently steers off-topic questions back.
--------------------------------------------------------- */

function oscarUnknownReply_(question, session) {
  const name = session && session.username ? session.username : 'there';
  const suggestions = oscarSuggestSimilar_(question, session, 3);
  oscarLogUnanswered_(question, session, suggestions);
  const t = oscarNormalizeQuestion_(question);
  const off = /\b(weather|joke|funny|football|soccer|news|movie|film|song|music|president|recipe|homework|maths?|capital of|bitcoin|love|girlfriend|boyfriend|game|games)\b/.test(t);
  const pool = off ? OSCAR_OFFTOPIC_ : OSCAR_UNKNOWN_;
  return {
    reply: oscarFill_(oscarPick_(off ? 'offtopic' : 'unknown', pool), name),
    suggestions: suggestions
  };
}


/* ---------------------------------------------------------
   16. REVIEW WHAT PEOPLE ASK (run from the Apps Script editor)
   Prints the most frequent unanswered questions, so you know what
   to add to oscarKnowledgeBase_() next.
--------------------------------------------------------- */

function oscarShowUnanswered() {
  const ss = OSCAR_LOG_SPREADSHEET_ID_ ? SpreadsheetApp.openById(OSCAR_LOG_SPREADSHEET_ID_) : SpreadsheetApp.getActiveSpreadsheet();
  const sh = ss && ss.getSheetByName(OSCAR_UNANSWERED_SHEET_);
  if (!sh || sh.getLastRow() < 2) { Logger.log('No unanswered questions logged yet.'); return []; }
  const rows = sh.getRange(2, 1, sh.getLastRow() - 1, 7).getValues(), count = {};
  rows.forEach(function(r) { const k = String(r[4] || r[3]); if (k) count[k] = (count[k] || 0) + 1; });
  const top = Object.keys(count).map(function(k) { return [count[k], k]; }).sort(function(a, b) { return b[0] - a[0]; }).slice(0, 25);
  top.forEach(function(t) { Logger.log(t[0] + ' x  ' + t[1]); });
  return top;
}


/* =========================================================
   ===========  NEW: SMARTER UNDERSTANDING  ================
   Class lists, several dates, compare days / classes / genders,
   ranking direction, periods. Pure wording analysis.
========================================================= */

var OSCAR_DAYS_ = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
var OSCAR_MONTHS_ = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function oscarReEsc_(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

function oscarShiftDate_(iso, n) {
  const p = String(iso).split('-');
  const d = new Date(Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2]) + n));
  return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
}

function oscarDateLabel_(iso) {
  const p = String(iso).split('-');
  if (p.length < 3) return String(iso);
  const d = new Date(Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2])));
  return OSCAR_DAYS_[d.getUTCDay()] + ' ' + Number(p[2]) + ' ' + OSCAR_MONTHS_[Number(p[1]) - 1] + ' ' + p[0];
}

function oscarShortDate_(iso) {
  const p = String(iso).split('-');
  if (p.length < 3) return String(iso);
  const d = new Date(Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2])));
  return OSCAR_DAYS_[d.getUTCDay()].slice(0, 3) + ' ' + Number(p[2]) + ' ' + OSCAR_MONTHS_[Number(p[1]) - 1].slice(0, 3);
}

function oscarWhen_(iso) {
  if (iso === oscarDateOffset_(0)) return 'today';
  if (iso === oscarDateOffset_(-1)) return 'yesterday';
  return 'on ' + oscarDateLabel_(iso);
}

function oscarDayWord_(iso) {
  if (iso === oscarDateOffset_(0)) return 'Today';
  if (iso === oscarDateOffset_(-1)) return 'Yesterday';
  return oscarDateLabel_(iso);
}

/* All dates in a question, in the order written. */
function oscarExtractAllDates_(question) {
  let q = String(question || '').toLowerCase();
  const found = [];
  const all = 'january|february|march|april|june|july|august|september|october|november|december|may';
  const noMay = 'january|february|march|april|june|july|august|september|october|november|december';
  const months = { january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12 };
  const year = Number(oscarDateOffset_(0).slice(0, 4));

  function scan(re, build) {
    let m;
    re.lastIndex = 0;
    while ((m = re.exec(q)) !== null) {
      const d = build(m);
      if (d) found.push({ i: m.index, d: d });
      q = q.slice(0, m.index) + new Array(m[0].length + 1).join(' ') + q.slice(m.index + m[0].length);
      re.lastIndex = m.index + m[0].length;
    }
  }

  scan(/\b(20\d{2})-(\d{1,2})-(\d{1,2})\b/g, function(m) { return oscarBuildValidDate_(+m[1], +m[2], +m[3]); });
  scan(/\b(\d{1,2})[\/-](\d{1,2})[\/-](20\d{2})\b/g, function(m) { return oscarBuildValidDate_(+m[3], +m[2], +m[1]); });
  scan(new RegExp('\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(' + all + ')\\s+(20\\d{2})\\b', 'g'), function(m) { return oscarBuildValidDate_(+m[3], months[m[2]], +m[1]); });
  scan(new RegExp('\\b(' + all + ')\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(20\\d{2})\\b', 'g'), function(m) { return oscarBuildValidDate_(+m[3], months[m[1]], +m[2]); });
  scan(new RegExp('\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(' + noMay + ')\\b', 'g'), function(m) { return oscarBuildValidDate_(year, months[m[2]], +m[1]); });
  scan(new RegExp('\\b(' + noMay + ')\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b', 'g'), function(m) { return oscarBuildValidDate_(year, months[m[1]], +m[2]); });
  scan(/\bday before yesterday\b/g, function() { return oscarDateOffset_(-2); });
  scan(/\byesterday\b/g, function() { return oscarDateOffset_(-1); });
  scan(/\blast (monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/g, function(m) { return oscarExtractDateSmart_(m[0]); });
  scan(/\b(today|this morning|right now)\b/g, function() { return oscarDateOffset_(0); });

  found.sort(function(a, b) { return a.i - b.i; });
  const out = [];
  found.forEach(function(f) { if (out.indexOf(f.d) < 0) out.push(f.d); });
  return out;
}

/* All class names mentioned, in the order written. */
function oscarExtractClasses_(question, classNames) {
  if (!classNames || !classNames.length) return [];
  let q = oscarNormalizeQuestion_(question).replace(/\b([a-z]{1,2})\s+(\d{1,2})\b/g, '$1$2');
  const items = [];
  classNames.forEach(function(n) {
    const sp = oscarNormalizeQuestion_(n);
    const key = sp.replace(/\s+/g, '');
    if (key) items.push({ name: n, key: key, sp: sp });
  });
  items.sort(function(a, b) { return b.key.length - a.key.length; });
  const hits = [];
  items.forEach(function(x) {
    [x.key, x.sp].forEach(function(variant) {
      if (!variant) return;
      const re = new RegExp('(^|[^a-z0-9])(' + oscarReEsc_(variant) + ')(?![a-z0-9])');
      const m = re.exec(q);
      if (m) {
        const idx = m.index + m[1].length;
        if (!hits.some(function(h) { return h.name === x.name; })) hits.push({ name: x.name, i: idx });
        q = q.slice(0, idx) + new Array(variant.length + 1).join(' ') + q.slice(idx + variant.length);
      }
    });
  });
  hits.sort(function(a, b) { return a.i - b.i; });
  return hits.map(function(h) { return h.name; });
}

/* Everything Oscar can tell from the wording. Extends oscarDetectIntent_
   with: 'compare_days', 'compare_classes', 'counts', a class for 'gender',
   ranking metric/direction and the period. */
function oscarUnderstand_(question, classNames) {
  const t = oscarNormalizeQuestion_(question);
  const classes = oscarExtractClasses_(question, classNames);
  let dates = oscarExtractAllDates_(question);
  let intent = oscarDetectIntent_(question, classNames);

  const cmp = /\b(compare|comparison|compared|versus|vs|against|difference|differ|differs|between|better than|worse than|than)\b/.test(t);
  const boys = /\b(boys?|males?)\b/.test(t), girls = /\b(girls?|females?)\b/.test(t);
  const today = oscarDateOffset_(0);

  if (classes.length >= 2 && (cmp || /\band\b|\bwith\b/.test(t))) {
    intent = 'compare_classes';
  } else if (dates.length >= 2) {
    intent = 'compare_days';
  } else if (cmp && /\b(days?|dates?|yesterday|last (week|month)|previous day)\b/.test(t) && !(boys && girls)) {
    intent = 'compare_days';
    if (dates.length === 1 && dates[0] !== today) dates = [dates[0], today];
    else if (dates.length === 0) dates = [oscarDateOffset_(-1), today];
    else dates = [oscarDateOffset_(-1), dates[0]];
  } else if (!intent && /\b(how many|number of)\b.*\b(present|absent|students|learners|pupils|boys|girls|children|kids)\b/.test(t)) {
    intent = 'counts';
  } else if (intent === 'gender' && /\b(how many|number of)\b/.test(t)) {
    intent = 'counts';
  }

  if (!intent && classes.length) intent = 'class_summary';
  if (!intent && dates.length && /\battendance\b/.test(t)) intent = 'school_summary';
  if (!intent && /\bhow is\b.*\b(doing|going|attendance)\b/.test(t)) intent = 'school_summary';
  if (!intent && /\b(average|overall) (attendance|percentage|rate)\b/.test(t)) intent = 'school_summary';
  if (intent === 'school_summary' && classes.length) intent = 'class_summary';
  if (intent === 'class_summary' && classes.length >= 2) intent = 'compare_classes';

  let metric = 'pct';
  if (intent === 'rank') {
    if (/\b(absent|absence|absences|absentees|missing)\b/.test(t)) metric = 'absent';
    else if (girls && !boys) metric = 'girls';
    else if (boys && !girls) metric = 'boys';
  }
  const dir = /\b(lowest|worst|bottom|least|poorest|weakest|fewest|lower)\b/.test(t) ? 'low' : 'high';
  const single = intent === 'rank' &&
    /\b(which|what|who)\b/.test(t) && /\bclass\b/.test(t) &&
    /\b(lowest|highest|best|worst|most|least|top|bottom|poorest|weakest|fewest)\b/.test(t) &&
    !/\b(rank|ranking|list|all|every)\b/.test(t);

  return {
    text: t, intent: intent, className: classes[0] || null, classNames: classes,
    date: dates[0] || null, dates: dates, period: oscarExtractPeriod_(question),
    metric: metric, dir: dir, single: single,
    wantsStaff: /\b(teachers?|staff|who)\b/.test(t)
  };
}


/* =========================================================
   ===========  NEW: DATA ANSWER ENGINE  ===================
   Turns attendance data into clear, human answers.

   It needs a `provider` (see oscarSmartReply_ below) that gives it
   your existing data. Expected data shapes (same as your dashboard):
     day(date, className|'ALL')   -> { summary, rows } or rows[]
        rows: { className, boysTotal, boysPresent, girlsTotal, girlsPresent, ... }
     range(start, end, className|'ALL') -> rows[] with { date, staff, className, ... }
     monitoring(date)             -> { summary, classes:[{className,status}], staff:[{username,status,...}] }
     classNames()                 -> string[]
     mine(date, username)         -> rows[]   (optional: a teacher's own submissions)
========================================================= */

function oscarN_(v) { const n = Number(v); return isFinite(n) ? n : 0; }
function oscarRate_(p, t) { return t > 0 ? p / t * 100 : 0; }
function oscarPct_(n) { return (Math.round(oscarN_(n) * 10) / 10) + '%'; }
function oscarPoints_(n) { const a = Math.abs(Math.round(n * 10) / 10); return a + (a === 1 ? ' point' : ' points'); }
function oscarList_(arr, max) {
  max = max || 12;
  if (arr.length <= max) return arr.join(', ');
  return arr.slice(0, max).join(', ') + ' and ' + (arr.length - max) + ' more';
}
function oscarSameClass_(a, b) {
  return oscarNormalizeQuestion_(a).replace(/\s+/g, '') === oscarNormalizeQuestion_(b).replace(/\s+/g, '');
}

function oscarNormRow_(r) {
  r = r || {};
  const bt = oscarN_(r.boysTotal), bp = oscarN_(r.boysPresent), gt = oscarN_(r.girlsTotal), gp = oscarN_(r.girlsPresent);
  const total = (r.total != null && r.total !== '') ? oscarN_(r.total) : bt + gt;
  const present = (r.present != null && r.present !== '') ? oscarN_(r.present) : bp + gp;
  return {
    date: r.date ? String(r.date).slice(0, 10) : '', staff: r.staff ? String(r.staff) : '',
    className: String(r.className || r.class || ''),
    boysTotal: bt, boysPresent: bp, boysAbsent: Math.max(0, bt - bp),
    girlsTotal: gt, girlsPresent: gp, girlsAbsent: Math.max(0, gt - gp),
    total: total, present: present, absent: Math.max(0, total - present),
    boysPct: oscarRate_(bp, bt), girlsPct: oscarRate_(gp, gt), pct: oscarRate_(present, total)
  };
}

function oscarRowsOf_(raw) {
  return (Array.isArray(raw) ? raw : (raw && raw.rows) || []).map(oscarNormRow_);
}

function oscarDedupe_(rows) {   // keep the latest row for each class + date
  const seen = {}, out = [];
  rows.forEach(function(r) { seen[r.className + '|' + r.date] = r; });
  Object.keys(seen).forEach(function(k) { out.push(seen[k]); });
  return out;
}

function oscarSumRows_(rows) {
  const s = { bt: 0, bp: 0, gt: 0, gp: 0, total: 0, present: 0 };
  rows.forEach(function(r) {
    s.bt += r.boysTotal; s.bp += r.boysPresent; s.gt += r.girlsTotal; s.gp += r.girlsPresent;
    s.total += r.total; s.present += r.present;
  });
  s.absent = Math.max(0, s.total - s.present);
  s.ba = Math.max(0, s.bt - s.bp); s.ga = Math.max(0, s.gt - s.gp);
  s.pct = oscarRate_(s.present, s.total); s.boysPct = oscarRate_(s.bp, s.bt); s.girlsPct = oscarRate_(s.gp, s.gt);
  return s;
}

/* One day's rows. Returns null when no data source is available. */
function oscarGetDay_(provider, date, cls) {
  let raw;
  if (provider && typeof provider.day === 'function') raw = provider.day(date, cls || 'ALL');
  else if (provider && typeof provider.range === 'function') raw = provider.range(date, date, cls || 'ALL');
  else return null;
  let rows = oscarRowsOf_(raw);
  if (cls && cls !== 'ALL') rows = rows.filter(function(r) { return oscarSameClass_(r.className, cls); });
  rows = rows.filter(function(r) { return !r.date || r.date === date; });
  return { rows: oscarDedupe_(rows) };
}

/* A range of days. Returns null when no data source is available. */
function oscarGetRange_(provider, start, end, cls) {
  let rows;
  if (provider && typeof provider.range === 'function') {
    rows = oscarRowsOf_(provider.range(start, end, cls || 'ALL'));
  } else if (provider && typeof provider.day === 'function') {
    rows = [];
    let d = end, n = 0;
    while (d >= start && n < 31) {
      const day = oscarGetDay_(provider, d, cls);
      if (day) day.rows.forEach(function(r) { r.date = d; rows.push(r); });
      d = oscarShiftDate_(d, -1); n++;
    }
  } else return null;
  if (cls && cls !== 'ALL') rows = rows.filter(function(r) { return oscarSameClass_(r.className, cls); });
  return rows.filter(function(r) { return r.date && r.date >= start && r.date <= end; });
}

function oscarGetMine_(provider, session, date) {
  const me = String(session && session.username || '').toLowerCase();
  let raw, filter = true;
  if (provider && typeof provider.mine === 'function') { raw = provider.mine(date, session && session.username); filter = false; }
  else if (provider && typeof provider.range === 'function') raw = provider.range(date, date, 'ALL');
  else return null;
  let rows = oscarRowsOf_(raw).filter(function(r) { return !r.date || r.date === date; });
  if (filter) rows = rows.filter(function(r) { return String(r.staff).toLowerCase() === me; });
  return oscarDedupe_(rows);
}

function oscarGetClassNames_(provider, ctx) {
  try {
    if (provider && typeof provider.classNames === 'function') {
      const n = provider.classNames();
      if (n && n.length) return n.map(String);
    }
  } catch (e) {}
  if (ctx && ctx.classNames && ctx.classNames.length) return ctx.classNames.map(String);
  try {
    const day = oscarGetDay_(provider, oscarDateOffset_(0), null);
    if (day && day.rows.length) return day.rows.map(function(r) { return r.className; });
  } catch (e) {}
  return [];
}

function oscarMissingClasses_(provider, date, rows, names) {
  try {
    if (provider && typeof provider.monitoring === 'function') {
      const m = provider.monitoring(date);
      const cl = (m && m.classes) || [];
      if (cl.length) return cl.filter(function(c) { return c.status !== 'SUBMITTED'; }).map(function(c) { return String(c.className); });
    }
  } catch (e) {}
  if (names && names.length) {
    return names.filter(function(n) { return !rows.some(function(r) { return oscarSameClass_(r.className, n); }); });
  }
  return null;
}

function oscarCoverage_(rows, names) {
  if (names && names.length > rows.length && rows.length) {
    return 'Please note: only ' + rows.length + ' of ' + names.length + ' classes have submitted, so these figures cover those classes only.';
  }
  return '';
}

function oscarVerdict_(p) {
  if (p >= 95) return oscarPick_('v95', ['That is excellent attendance!', 'Wonderful, that is excellent attendance.', 'That is a really strong result!']);
  if (p >= 90) return oscarPick_('v90', ['That is very good attendance.', 'Good news, that is healthy attendance.', 'That is a solid result.']);
  if (p >= 75) return oscarPick_('v75', ['That is fair, but there is room to improve.', 'Not bad, though it is worth keeping an eye on.', 'It is acceptable, but could be better.']);
  return oscarPick_('v0', ['That is on the low side and worth a closer look.', 'That is lower than we would like and needs follow-up.', 'That is a concern and deserves attention.']);
}

function oscarGenderLines_(bt, bp, gt, gp) {
  const lines = [];
  const bPct = oscarRate_(bp, bt), gPct = oscarRate_(gp, gt);
  lines.push('- Boys: **' + bp + '** of **' + bt + '** present (' + oscarPct_(bPct) + '), ' + Math.max(0, bt - bp) + ' absent');
  lines.push('- Girls: **' + gp + '** of **' + gt + '** present (' + oscarPct_(gPct) + '), ' + Math.max(0, gt - gp) + ' absent');
  if (bt > 0 && gt > 0) {
    const diff = gPct - bPct;
    if (Math.abs(diff) < 0.5) lines.push('Boys and girls are attending at almost the same rate.');
    else if (diff > 0) lines.push('Girls are ahead of boys by ' + oscarPoints_(diff) + '.');
    else lines.push('Boys are ahead of girls by ' + oscarPoints_(diff) + '.');
  } else if (bt === 0 || gt === 0) {
    lines.push('Only one gender has learners recorded here, so there is nothing to compare.');
  }
  return lines;
}

function oscarSuggest_(intent, role, cls, date) {
  const A = {
    sum: 'Summarise today for the whole school', who: 'Who hasn’t submitted today?', att: 'Which classes need attention?',
    rank: 'Rank classes by attendance', gen: 'Compare boys’ and girls’ attendance', trend: 'Show attendance trends',
    cmp: 'Compare today with yesterday', teach: 'Which teachers have submitted attendance?', one: 'Summarise one class'
  };
  const S = { sum: 'Show me today’s attendance summary', fix: 'How do I correct an attendance mistake?', pct: 'What does attendance percentage mean?', num: 'What do the numbers mean?' };
  const map = {
    school_summary: [A.att, A.gen, A.rank, A.trend],
    class_summary: cls ? ['Compare boys and girls in ' + cls, 'Show attendance trends for ' + cls, A.one, A.att] : [A.sum, A.att],
    gender: [A.rank, A.trend, A.att],
    rank: [A.att, A.gen, A.trend],
    attention: [A.rank, A.who, A.trend],
    not_submitted: [A.teach, A.sum, A.att],
    teachers_submitted: [A.who, A.sum, A.rank],
    trend: [A.att, A.rank, A.cmp],
    compare_days: [A.gen, A.trend, A.sum],
    compare_classes: [A.rank, A.gen, A.one],
    counts: [A.sum, A.gen, A.rank],
    my_submissions: [S.sum, S.fix, S.pct],
    staff_summary: [S.num, S.fix, S.pct]
  };
  return (map[intent] || []).slice(0, 4);
}

function oscarDress_(topic, bodyLines, suggestions, session) {
  const lead = oscarPick_('leadD', OSCAR_LEAD_DATA_);
  const closer = oscarFill_(oscarPick_('closeD_' + topic, OSCAR_CLOSE_DATA_[topic] || OSCAR_CLOSE_KB_.generic_admin), oscarNameOf_(session));
  const out = { reply: lead + '\n' + bodyLines.join('\n') + '\n' + closer };
  if (suggestions && suggestions.length) out.suggestions = suggestions;
  return out;
}

function oscarNoData_(date, what, session, staff) {
  const pool = staff ? OSCAR_NODATA_STAFF_ : OSCAR_NODATA_ADMIN_;
  const txt = oscarFill_(oscarPick_(staff ? 'ndS' : 'ndA', pool), oscarNameOf_(session))
    .replace('{what}', what).replace('{when}', oscarWhen_(date));
  const sug = staff
    ? ['How do I submit attendance?', 'What attendance have I submitted today?']
    : ['Who hasn’t submitted today?', 'What was yesterday’s attendance for the whole school?', 'Show attendance trends'];
  return { reply: txt, suggestions: sug };
}

function oscarNoProvider_(session) {
  return { reply: oscarFill_(oscarPick_('noprov', OSCAR_NOPROVIDER_), oscarNameOf_(session)), suggestions: oscarStarterQuestions_(session) };
}


/* ---------- handlers (administrators) ---------- */

function oscarDoSchool_(u, session, provider) {
  const day = oscarGetDay_(provider, u.date, null);
  if (!day) return oscarNoProvider_(session);
  if (!day.rows.length) return oscarNoData_(u.date, 'for the school', session, false);
  const s = oscarSumRows_(day.rows);
  const sorted = day.rows.slice().sort(function(a, b) { return b.pct - a.pct; });
  const lines = [
    '**School attendance ' + oscarWhen_(u.date) + '**',
    '- Present: **' + s.present + '** of **' + s.total + '** learners (' + oscarPct_(s.pct) + ')',
    '- Absent: **' + s.absent + '**',
    '- Boys: ' + s.bp + ' of ' + s.bt + ' present (' + oscarPct_(s.boysPct) + ')',
    '- Girls: ' + s.gp + ' of ' + s.gt + ' present (' + oscarPct_(s.girlsPct) + ')'
  ];
  if (sorted.length > 1) {
    lines.push('- Highest class: **' + sorted[0].className + '** (' + oscarPct_(sorted[0].pct) + ')');
    lines.push('- Lowest class: **' + sorted[sorted.length - 1].className + '** (' + oscarPct_(sorted[sorted.length - 1].pct) + ')');
  }
  const note = oscarCoverage_(day.rows, u.allClasses); if (note) lines.push(note);
  lines.push(oscarVerdict_(s.pct));
  return oscarDress_('school_summary', lines, oscarSuggest_('school_summary', 'ADMIN'), session);
}

/* One class only, never the whole school. */
function oscarDoClass_(u, session, provider) {
  const cls = u.className;
  const day = oscarGetDay_(provider, u.date, cls);
  if (!day) return oscarNoProvider_(session);
  if (!day.rows.length) return oscarNoData_(u.date, 'for ' + cls, session, false);
  const r = day.rows[day.rows.length - 1];
  const lines = [
    '**' + r.className + ' attendance ' + oscarWhen_(u.date) + '**',
    '- Present: **' + r.present + '** of **' + r.total + '** learners (' + oscarPct_(r.pct) + ')',
    '- Absent: **' + r.absent + '**'
  ].concat(oscarGenderLines_(r.boysTotal, r.boysPresent, r.girlsTotal, r.girlsPresent));
  lines.push(oscarVerdict_(r.pct));
  return oscarDress_('class_summary', lines, oscarSuggest_('class_summary', 'ADMIN', r.className, u.date), session);
}

function oscarAskWhichClass_(u, session, names) {
  const sug = names.slice(0, 4).map(function(n) {
    return u.date && u.date !== oscarDateOffset_(0) ? 'Summarise attendance for ' + n + ' on ' + u.date : 'Summarise today’s attendance for ' + n;
  });
  const reply = names.length
    ? "Of course! Which class would you like me to look at, " + oscarNameOf_(session) + "? Here are the classes I know: " + oscarList_(names, 15) + ". Just tap one below or type its name."
    : "Of course! Which class would you like me to look at? Please type the class name, for example: Summarise today's attendance for P4.";
  return { reply: reply, suggestions: sug };
}

function oscarDoGender_(u, session, provider) {
  const cls = u.className;
  const day = oscarGetDay_(provider, u.date, cls);
  if (!day) return oscarNoProvider_(session);
  if (!day.rows.length) return oscarNoData_(u.date, cls ? 'for ' + cls : 'for the school', session, false);
  const s = oscarSumRows_(day.rows);
  const lines = ['**Boys vs girls ' + (cls ? 'in ' + cls + ' ' : '') + oscarWhen_(u.date) + '**'].concat(oscarGenderLines_(s.bt, s.bp, s.gt, s.gp));
  if (!cls && day.rows.length > 1) {
    const both = day.rows.filter(function(r) { return r.boysTotal > 0 && r.girlsTotal > 0; });
    if (both.length) {
      lines.push('**By class (present %)**');
      both.slice(0, 12).forEach(function(r) { lines.push('- ' + r.className + ': boys ' + oscarPct_(r.boysPct) + ' | girls ' + oscarPct_(r.girlsPct)); });
      if (both.length > 12) lines.push('...and ' + (both.length - 12) + ' more classes.');
      const gap = both.slice().sort(function(a, b) { return Math.abs(b.girlsPct - b.boysPct) - Math.abs(a.girlsPct - a.boysPct); })[0];
      const g = gap.girlsPct - gap.boysPct;
      if (Math.abs(g) >= 1) lines.push('The biggest gap is in **' + gap.className + '**, where ' + (g > 0 ? 'girls' : 'boys') + ' lead by ' + oscarPoints_(g) + '.');
    }
    const note = oscarCoverage_(day.rows, u.allClasses); if (note) lines.push(note);
  }
  return oscarDress_('gender', lines, cls ? ['Summarise today’s attendance for ' + cls, 'Show attendance trends for ' + cls, 'Rank classes by attendance'] : oscarSuggest_('gender', 'ADMIN'), session);
}

function oscarDoRank_(u, session, provider) {
  const day = oscarGetDay_(provider, u.date, null);
  if (!day) return oscarNoProvider_(session);
  let rows = day.rows.slice();
  const metric = u.metric;
  if (metric === 'boys') rows = rows.filter(function(r) { return r.boysTotal > 0; });
  if (metric === 'girls') rows = rows.filter(function(r) { return r.girlsTotal > 0; });
  if (!rows.length) return oscarNoData_(u.date, 'for the school', session, false);
  const val = function(r) { return metric === 'boys' ? r.boysPct : metric === 'girls' ? r.girlsPct : metric === 'absent' ? r.absent : r.pct; };
  const show = function(r) {
    return metric === 'absent' ? r.absent + ' absent of ' + r.total
      : oscarPct_(val(r)) + ' (' + (metric === 'boys' ? r.boysPresent + ' of ' + r.boysTotal : metric === 'girls' ? r.girlsPresent + ' of ' + r.girlsTotal : r.present + ' of ' + r.total) + ' present)';
  };
  rows.sort(function(a, b) { return u.dir === 'low' ? val(a) - val(b) : val(b) - val(a); });
  const what = metric === 'absent' ? (u.dir === 'low' ? 'the fewest absences' : 'the most absences')
    : (u.dir === 'low' ? 'the lowest ' : 'the highest ') + (metric === 'boys' ? 'boys\' ' : metric === 'girls' ? 'girls\' ' : '') + 'attendance';
  const lines = [];
  if (u.single) {
    const top = rows[0];
    const ties = rows.filter(function(r) { return val(r) === val(top); });
    if (ties.length > 1) lines.push('**' + ties.map(function(r) { return r.className; }).join(' and ') + '** share ' + what + ' ' + oscarWhen_(u.date) + ' at ' + (metric === 'absent' ? val(top) + ' absent' : oscarPct_(val(top))) + '.');
    else lines.push('**' + top.className + '** has ' + what + ' ' + oscarWhen_(u.date) + ': ' + show(top) + '.');
    if (rows.length > 1) {
      lines.push('Next in line:');
      rows.slice(1, 3).forEach(function(r) { lines.push('- ' + r.className + ': ' + show(r)); });
    }
  } else {
    lines.push('**Class ranking ' + oscarWhen_(u.date) + (metric === 'boys' ? ' (boys)' : metric === 'girls' ? ' (girls)' : metric === 'absent' ? ' (absences)' : '') + '**');
    rows.slice(0, 15).forEach(function(r, i) { lines.push('- #' + (i + 1) + ' **' + r.className + '**: ' + show(r)); });
    if (rows.length > 15) lines.push('...and ' + (rows.length - 15) + ' more classes.');
  }
  const note = oscarCoverage_(day.rows, u.allClasses); if (note) lines.push(note);
  return oscarDress_('rank', lines, oscarSuggest_('rank', 'ADMIN'), session);
}

function oscarDoAttention_(u, session, provider) {
  const day = oscarGetDay_(provider, u.date, null);
  if (!day) return oscarNoProvider_(session);
  const missing = oscarMissingClasses_(provider, u.date, day.rows, u.allClasses);
  if (!day.rows.length && !(missing && missing.length)) return oscarNoData_(u.date, 'for the school', session, false);
  const s = oscarSumRows_(day.rows);
  const flagged = day.rows.filter(function(r) { return r.pct < 90 || r.pct < s.pct - 5; }).sort(function(a, b) { return a.pct - b.pct; });
  const lines = ['**Classes that need attention ' + oscarWhen_(u.date) + '**'];
  flagged.slice(0, 8).forEach(function(r) {
    const under = s.pct - r.pct;
    lines.push('- **' + r.className + '**: ' + oscarPct_(r.pct) + ' present (' + r.present + ' of ' + r.total + ')' + (under >= 3 ? ', ' + oscarPoints_(under) + ' below the school average' : ''));
  });
  const drops = [];
  try {
    const prev = oscarGetDay_(provider, oscarShiftDate_(u.date, -1), null);
    if (prev && prev.rows.length) {
      day.rows.forEach(function(r) {
        const p = prev.rows.filter(function(x) { return oscarSameClass_(x.className, r.className); })[0];
        if (p && p.pct - r.pct >= 5) drops.push({ r: r, p: p });
      });
    }
  } catch (e) {}
  drops.sort(function(a, b) { return (b.p.pct - b.r.pct) - (a.p.pct - a.r.pct); }).slice(0, 5).forEach(function(d) {
    lines.push('- **' + d.r.className + '** dropped by ' + oscarPoints_(d.p.pct - d.r.pct) + ' compared with the day before (from ' + oscarPct_(d.p.pct) + ' to ' + oscarPct_(d.r.pct) + ')');
  });
  if (missing && missing.length) lines.push('- Not submitted yet: ' + oscarList_(missing, 12));
  if (lines.length === 1) lines.push('Good news! Every class that reported is at 90% or above, with no big drops and nothing missing.');
  return oscarDress_('attention', lines, oscarSuggest_('attention', 'ADMIN'), session);
}

function oscarDoNotSubmitted_(u, session, provider) {
  let mon = null;
  try { if (provider && typeof provider.monitoring === 'function') mon = provider.monitoring(u.date); } catch (e) {}
  const lines = ['**Attendance not yet submitted ' + oscarWhen_(u.date) + '**'];
  let missing, total = 0;
  if (mon && mon.classes && mon.classes.length) {
    total = mon.classes.length;
    missing = mon.classes.filter(function(c) { return c.status !== 'SUBMITTED'; }).map(function(c) { return String(c.className); });
  } else {
    const day = oscarGetDay_(provider, u.date, null);
    if (!day) return oscarNoProvider_(session);
    total = (u.allClasses || []).length;
    missing = oscarMissingClasses_(provider, u.date, day.rows, u.allClasses);
    if (missing === null) return oscarNoData_(u.date, 'for the school', session, false);
  }
  if (!missing.length) lines.push('Great news! Every class' + (total ? ' (' + total + ' of ' + total + ')' : '') + ' has submitted.');
  else {
    lines.push('- Classes missing: **' + missing.length + '**' + (total ? ' of ' + total : '') + ' (' + oscarList_(missing, 15) + ')');
  }
  if (mon && mon.staff && mon.staff.length && (u.wantsStaff || !missing.length)) {
    const pend = mon.staff.filter(function(x) { return x.status !== 'SUBMITTED'; }).map(function(x) { return String(x.username); });
    if (pend.length) lines.push('- Teachers with no submission: **' + pend.length + '** (' + oscarList_(pend, 15) + ')');
    else lines.push('- Every active teacher has submitted.');
  }
  return oscarDress_('not_submitted', lines, oscarSuggest_('not_submitted', 'ADMIN'), session);
}

function oscarDoTeachers_(u, session, provider) {
  let mon = null;
  try { if (provider && typeof provider.monitoring === 'function') mon = provider.monitoring(u.date); } catch (e) {}
  if (!mon || !mon.staff) return oscarNoProvider_(session);
  if (!mon.staff.length) return oscarNoData_(u.date, 'for the teachers', session, false);
  const done = mon.staff.filter(function(x) { return x.status === 'SUBMITTED'; });
  const lines = ['**Teachers who have submitted ' + oscarWhen_(u.date) + '**',
    '- **' + done.length + '** of **' + mon.staff.length + '** active teachers have submitted'];
  done.slice(0, 15).forEach(function(x) {
    const cl = x.classesSubmitted && x.classesSubmitted.length ? ' (' + x.classesSubmitted.join(', ') + ')' : '';
    lines.push('- **' + x.username + '**' + cl);
  });
  if (done.length > 15) lines.push('...and ' + (done.length - 15) + ' more.');
  if (!done.length) lines.push('Nobody has submitted yet.');
  return oscarDress_('teachers_submitted', lines, oscarSuggest_('teachers_submitted', 'ADMIN'), session);
}

function oscarDoTrend_(u, session, provider) {
  const end = u.date || oscarDateOffset_(0);
  const span = u.period === 'month' ? 30 : u.period === 'term' ? 90 : 7;
  const start = oscarShiftDate_(end, -(span - 1));
  const rows = oscarGetRange_(provider, start, end, u.className);
  if (rows === null) return oscarNoProvider_(session);
  const by = {};
  rows.forEach(function(r) {
    const b = by[r.date] || (by[r.date] = { present: 0, total: 0 });
    b.present += r.present; b.total += r.total;
  });
  const dates = Object.keys(by).sort();
  const scope = u.className ? ' for ' + u.className : '';
  const label = span === 7 ? 'past 7 days' : span === 30 ? 'past 30 days' : 'past 90 days';
  if (!dates.length) {
    return { reply: oscarFill_(oscarPick_('ndA', OSCAR_NODATA_ADMIN_), oscarNameOf_(session)).replace('{what}', 'in the ' + label + scope).replace('{when}', '').replace(/\s+\./g, '.'),
             suggestions: ['Who hasn’t submitted today?', 'Summarise today for the whole school'] };
  }
  const pcts = dates.map(function(d) { return oscarRate_(by[d].present, by[d].total); });
  const lines = ['**Attendance trend' + scope + ' (' + label + ')**'];
  dates.slice(-14).forEach(function(d, i) {
    const p = pcts[dates.length - Math.min(14, dates.length) + i];
    lines.push('- ' + oscarShortDate_(d) + ': ' + oscarPct_(p) + ' (' + by[d].present + ' of ' + by[d].total + ')');
  });
  if (dates.length > 14) lines.push('(Showing the latest 14 of ' + dates.length + ' days.)');
  if (dates.length === 1) {
    lines.push('I only found one day of records in this period, so I cannot show a trend yet.');
  } else {
    const avg = pcts.reduce(function(a, b) { return a + b; }, 0) / pcts.length;
    const hi = pcts.indexOf(Math.max.apply(null, pcts)), lo = pcts.indexOf(Math.min.apply(null, pcts));
    const half = Math.floor(pcts.length / 2);
    const a1 = pcts.slice(0, half).reduce(function(a, b) { return a + b; }, 0) / Math.max(1, half);
    const a2 = pcts.slice(half).reduce(function(a, b) { return a + b; }, 0) / Math.max(1, pcts.length - half);
    const ch = a2 - a1;
    lines.push('- Average: **' + oscarPct_(avg) + '** over ' + dates.length + ' days');
    lines.push('- Best day: ' + oscarShortDate_(dates[hi]) + ' (' + oscarPct_(pcts[hi]) + ')');
    lines.push('- Lowest day: ' + oscarShortDate_(dates[lo]) + ' (' + oscarPct_(pcts[lo]) + ')');
    lines.push(ch > 1 ? 'Overall, attendance is **improving** (up about ' + oscarPoints_(ch) + ').'
      : ch < -1 ? 'Overall, attendance is **declining** (down about ' + oscarPoints_(ch) + ').'
      : 'Overall, attendance is **steady**.');
  }
  return oscarDress_('trend', lines, u.className ? ['Summarise today’s attendance for ' + u.className, 'Compare boys and girls in ' + u.className, 'Which classes need attention?'] : oscarSuggest_('trend', 'ADMIN'), session);
}

function oscarDoCompareDays_(u, session, provider) {
  let dates = (u.dates || []).slice();
  if (dates.length < 2) dates = [oscarDateOffset_(-1), oscarDateOffset_(0)];
  dates = dates.filter(function(d, i) { return dates.indexOf(d) === i; }).sort().slice(0, 4);
  const days = [], empty = [];
  for (let i = 0; i < dates.length; i++) {
    const g = oscarGetDay_(provider, dates[i], u.className);
    if (!g) return oscarNoProvider_(session);
    if (g.rows.length) days.push({ date: dates[i], rows: g.rows, s: oscarSumRows_(g.rows) }); else empty.push(dates[i]);
  }
  const scope = u.className ? u.className + ' ' : 'school ';
  if (days.length < 2) {
    const got = days.length ? ' I only found records for ' + oscarDayWord_(days[0].date) + ' (' + oscarPct_(days[0].s.pct) + ').' : '';
    return { reply: "I've looked through the records, " + oscarNameOf_(session) + ", but I couldn't find attendance for " + empty.map(oscarDayWord_).join(' and ') + ', so I cannot compare them yet.' + got + ' Would you like to try different dates?',
             suggestions: ['Compare today with yesterday', 'Show attendance trends', 'Who hasn’t submitted today?'] };
  }
  const lines = ['**' + (u.className ? u.className : 'School') + ' attendance compared**'];
  days.forEach(function(d) {
    lines.push('- **' + oscarDayWord_(d.date) + '**: ' + oscarPct_(d.s.pct) + ' present (' + d.s.present + ' of ' + d.s.total + '), ' + d.s.absent + ' absent');
  });
  const a = days[0], b = days[days.length - 1], diff = b.s.pct - a.s.pct;
  lines.push(Math.abs(diff) < 0.5 ? 'Attendance is almost the same between ' + oscarDayWord_(a.date) + ' and ' + oscarDayWord_(b.date) + '.'
    : 'Attendance went **' + (diff > 0 ? 'up' : 'down') + '** by ' + oscarPoints_(diff) + ' from ' + oscarDayWord_(a.date) + ' to ' + oscarDayWord_(b.date) + '.');
  const bd = b.s.boysPct - a.s.boysPct, gd = b.s.girlsPct - a.s.girlsPct;
  lines.push('- Boys: ' + oscarPct_(a.s.boysPct) + ' to ' + oscarPct_(b.s.boysPct) + (Math.abs(bd) < 0.5 ? ' (no real change)' : bd > 0 ? ' (up ' + oscarPoints_(bd) + ')' : ' (down ' + oscarPoints_(bd) + ')'));
  lines.push('- Girls: ' + oscarPct_(a.s.girlsPct) + ' to ' + oscarPct_(b.s.girlsPct) + (Math.abs(gd) < 0.5 ? ' (no real change)' : gd > 0 ? ' (up ' + oscarPoints_(gd) + ')' : ' (down ' + oscarPoints_(gd) + ')'));
  if (!u.className) {
    const moves = [];
    b.rows.forEach(function(r) {
      const p = a.rows.filter(function(x) { return oscarSameClass_(x.className, r.className); })[0];
      if (p) moves.push({ n: r.className, d: r.pct - p.pct });
    });
    if (moves.length > 1) {
      moves.sort(function(x, y) { return x.d - y.d; });
      const worst = moves[0], best = moves[moves.length - 1];
      if (worst.d <= -1) lines.push('- Biggest drop: **' + worst.n + '** (down ' + oscarPoints_(worst.d) + ')');
      if (best.d >= 1) lines.push('- Biggest rise: **' + best.n + '** (up ' + oscarPoints_(best.d) + ')');
    }
  }
  if (empty.length) lines.push('I found no records for ' + empty.map(oscarDayWord_).join(' and ') + '.');
  return oscarDress_('compare_days', lines, oscarSuggest_('compare_days', 'ADMIN'), session);
}

function oscarDoCompareClasses_(u, session, provider) {
  const date = u.date;
  const names = u.classNames.slice(0, 4);
  const lines = ['**Class comparison ' + oscarWhen_(date) + '**'], got = [], none = [];
  for (let i = 0; i < names.length; i++) {
    const g = oscarGetDay_(provider, date, names[i]);
    if (!g) return oscarNoProvider_(session);
    if (g.rows.length) got.push(g.rows[g.rows.length - 1]); else none.push(names[i]);
  }
  if (!got.length) return oscarNoData_(date, 'for ' + names.join(' and '), session, false);
  got.forEach(function(r) {
    lines.push('- **' + r.className + '**: ' + oscarPct_(r.pct) + ' (' + r.present + ' of ' + r.total + '), boys ' + oscarPct_(r.boysPct) + ', girls ' + oscarPct_(r.girlsPct));
  });
  if (got.length > 1) {
    const s = got.slice().sort(function(a, b) { return b.pct - a.pct; });
    const gap = s[0].pct - s[s.length - 1].pct;
    lines.push(gap < 0.5 ? 'These classes have almost the same attendance.' : '**' + s[0].className + '** is ahead of **' + s[s.length - 1].className + '** by ' + oscarPoints_(gap) + '.');
  }
  if (none.length) lines.push('I found no attendance for ' + none.join(' and ') + ' ' + oscarWhen_(date) + '.');
  return oscarDress_('compare_classes', lines, oscarSuggest_('compare_classes', 'ADMIN'), session);
}

function oscarDoCounts_(u, session, provider) {
  const day = oscarGetDay_(provider, u.date, u.className);
  if (!day) return oscarNoProvider_(session);
  if (!day.rows.length) return oscarNoData_(u.date, u.className ? 'for ' + u.className : 'for the school', session, false);
  const t = u.text, s = oscarSumRows_(day.rows);
  const boys = /\bboys?\b/.test(t), girls = /\bgirls?\b/.test(t);
  const subj = boys && !girls ? 'boys' : girls && !boys ? 'girls' : 'learners';
  const T = subj === 'boys' ? s.bt : subj === 'girls' ? s.gt : s.total;
  const P = subj === 'boys' ? s.bp : subj === 'girls' ? s.gp : s.present;
  const A = Math.max(0, T - P);
  const scope = u.className || 'the school';
  const metric = /\b(absent|absence)\b/.test(t) ? 'absent' : /\b(present|came|attended|attending|here)\b/.test(t) ? 'present' : 'total';
  const lines = [];
  if (metric === 'absent') lines.push('**' + A + '** ' + subj + ' ' + (A === 1 ? 'is' : 'are') + ' absent ' + oscarWhen_(u.date) + ' in ' + scope + ', out of ' + T + '.');
  else if (metric === 'present') lines.push('**' + P + '** of **' + T + '** ' + subj + ' ' + (P === 1 ? 'is' : 'are') + ' present ' + oscarWhen_(u.date) + ' in ' + scope + ' (' + oscarPct_(oscarRate_(P, T)) + ').');
  else lines.push('There are **' + T + '** ' + subj + ' registered in ' + scope + ' ' + oscarWhen_(u.date) + ' (' + P + ' present, ' + A + ' absent).');
  if (subj === 'learners') {
    lines.push('- Boys: ' + s.bp + ' present, ' + s.ba + ' absent (of ' + s.bt + ')');
    lines.push('- Girls: ' + s.gp + ' present, ' + s.ga + ' absent (of ' + s.gt + ')');
  }
  if (!u.className) { const note = oscarCoverage_(day.rows, u.allClasses); if (note) lines.push(note); }
  return oscarDress_('counts', lines, oscarSuggest_('counts', 'ADMIN'), session);
}


/* ---------- handlers (teachers: only their own submissions) ---------- */

function oscarDoStaff_(u, session, provider, listOnly) {
  const rows0 = oscarGetMine_(provider, session, u.date);
  if (rows0 === null) return oscarNoProvider_(session);
  let rows = rows0;
  if (u.className) {
    const f = rows.filter(function(r) { return oscarSameClass_(r.className, u.className); });
    if (f.length) rows = f;
  }
  if (!rows.length) return oscarNoData_(u.date, 'from you', session, true);
  const lines = [];
  if (listOnly) {
    lines.push('**What you submitted ' + oscarWhen_(u.date) + '**');
    rows.forEach(function(r) { lines.push('- **' + r.className + '**: ' + r.present + ' of ' + r.total + ' present (' + oscarPct_(r.pct) + ')'); });
    lines.push('That is ' + rows.length + (rows.length === 1 ? ' class' : ' classes') + ' submitted. Well done!');
    return oscarDress_('my_submissions', lines, oscarSuggest_('my_submissions', 'STAFF'), session);
  }
  const s = oscarSumRows_(rows);
  lines.push('**Your attendance summary ' + oscarWhen_(u.date) + '**');
  lines.push('- Present: **' + s.present + '** of **' + s.total + '** learners (' + oscarPct_(s.pct) + ')');
  lines.push('- Absent: **' + s.absent + '**');
  lines.push('- Boys: ' + s.bp + ' of ' + s.bt + ' present (' + oscarPct_(s.boysPct) + ')');
  lines.push('- Girls: ' + s.gp + ' of ' + s.gt + ' present (' + oscarPct_(s.girlsPct) + ')');
  if (rows.length > 1) rows.forEach(function(r) { lines.push('- ' + r.className + ': ' + oscarPct_(r.pct) + ' (' + r.present + ' of ' + r.total + ')'); });
  lines.push(oscarVerdict_(s.pct));
  return oscarDress_('staff_summary', lines, oscarSuggest_('staff_summary', 'STAFF'), session);
}

function oscarAnswerStaff_(u, session, provider) {
  const own = { my_submissions: 1, school_summary: 1, class_summary: 1, counts: 1, gender: 1 };
  if (!own[u.intent]) {
    return {
      reply: oscarFill_(oscarPick_('sdecl', OSCAR_STAFF_DECLINE_), oscarNameOf_(session)),
      suggestions: ['What attendance have I submitted today?', 'Show me today’s attendance summary', 'How do I correct an attendance mistake?']
    };
  }
  return oscarDoStaff_(u, session, provider, u.intent === 'my_submissions');
}


/* ---------- dispatcher ---------- */

function oscarAnswerData_(u, session, provider) {
  const role = oscarRoleOf_(session);
  const staff = !!role && role !== 'ADMIN';
  u.date = u.date || oscarDateOffset_(0);
  if (staff) return oscarAnswerStaff_(u, session, provider);

  switch (u.intent) {
    case 'school_summary': return u.className ? oscarDoClass_(u, session, provider) : oscarDoSchool_(u, session, provider);
    case 'class_summary':
      if (!u.className) return oscarAskWhichClass_(u, session, u.allClasses || []);
      return oscarDoClass_(u, session, provider);
    case 'gender': return oscarDoGender_(u, session, provider);
    case 'rank': return oscarDoRank_(u, session, provider);
    case 'attention': return oscarDoAttention_(u, session, provider);
    case 'not_submitted': return oscarDoNotSubmitted_(u, session, provider);
    case 'teachers_submitted': return oscarDoTeachers_(u, session, provider);
    case 'trend': return oscarDoTrend_(u, session, provider);
    case 'compare_days': return oscarDoCompareDays_(u, session, provider);
    case 'compare_classes': return oscarDoCompareClasses_(u, session, provider);
    case 'counts': return oscarDoCounts_(u, session, provider);
    case 'my_submissions':
      return {
        reply: "As an administrator you don't submit class attendance yourself, " + oscarNameOf_(session) + ". I can show you which teachers have submitted, or who is still pending. Which would you like?",
        suggestions: ['Which teachers have submitted attendance?', 'Who hasn’t submitted today?']
      };
  }
  return null;
}


/* =========================================================
   ===========  NEW: ONE-CALL ENTRY POINT  =================

   oscarSmartReply_(question, session, ctx, provider) -> { reply, suggestions? }

   Does everything in order:
     1. small talk + knowledge answers (human lead-in and closing question)
     2. attendance-data answers (school, class, boys vs girls, ranking,
        trends, compare days/classes, not submitted, teachers...)
     3. a polite "I'm not sure" answer with "Did you mean...?" suggestions

   `ctx`      = the { date, className, section } the frontend already sends.
   `provider` = functions that return your existing data (optional pieces):
     {
       classNames: function () { return [...]; },
       day:        function (date, cls) { return {summary, rows}; },
       range:      function (start, end, cls) { return rows; },
       monitoring: function (date) { return {summary, classes, staff}; },
       mine:       function (date, username) { return rows; }   // optional
     }
========================================================= */

function oscarSmartReply_(question, session, ctx, provider) {
  try {
    ctx = ctx || {};
    const raw = String(question || '');
    const q = oscarNormalizeQuestion_(raw);
    if (!q) return oscarUnknownReply_(raw, session);

    // "hello, summarise today" -> answer the real question
    const core = q.replace(/^((hi|hello|hey|oscar|please|good (morning|afternoon|evening))\b[ ,]*)+/, '').trim() || q;

    const conv = oscarConversationalReply_(core, session);
    if (conv) return conv;

    const names = oscarGetClassNames_(provider, ctx);
    const u = oscarUnderstand_(raw, names);
    u.allClasses = names;

    if (!u.className && ctx.className && ctx.className !== 'ALL' && /\b(this|selected|current|chosen) class\b/.test(u.text)) {
      u.className = ctx.className; u.classNames = [ctx.className];
      if (!u.intent || u.intent === 'school_summary') u.intent = 'class_summary';
    }
    if (!u.date && ctx.date && /\b(selected|dashboard|chosen|current) date\b/.test(u.text)) u.date = ctx.date;

    // A class-looking word that is not in the class list
    if (names.length && !u.classNames.length && /\b(class|summar\w+|attendance for)\b/.test(u.text)) {
      const m = /\b([a-z]{1,2}\s?\d{1,2}[a-z]?)\b/.exec(u.text);
      const skip = { of: 1, in: 1, on: 1, at: 1, to: 1, is: 1, as: 1, by: 1, or: 1, an: 1, up: 1, if: 1, no: 1 };
      if (m && !skip[m[1].split(/\s|\d/)[0]]) {
        return {
          reply: "I've looked through the class list, " + oscarNameOf_(session) + ", but I couldn't find a class called \"" + m[1].toUpperCase() + "\". These are the classes I know: " + oscarList_(names, 15) + ". Which one would you like?",
          suggestions: names.slice(0, 4).map(function(n) { return 'Summarise today’s attendance for ' + n; })
        };
      }
    }

    if (u.intent) {
      const r = oscarAnswerData_(u, session, provider);
      if (r) return r;
    }
    return oscarUnknownReply_(raw, session);
  } catch (e) {
    return { reply: oscarPick_('err', OSCAR_ERROR_) };
  }
}