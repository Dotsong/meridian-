"""Fictional sample data for the online showcase. Every person, address, phone
number and email here is made up (555 numbers, example.com addresses).
Dates are offsets in days from the day the demo is opened (negative = past)."""

PRACTICE = {"practice_name": "Willow & Pine Acupuncture (demo)", "practitioner": "Dr. Lin Avery"}

CLIENTS = [
    # name, kind, email, phone, dob, address, emergency, notes
    ("Maya Thornton", "patient", "maya.t@example.com", "(555) 201-4417", "1986-03-12", "18 Cedar Lane, Springfield",
     "Owen Thornton (555) 201-4420", "Prefers afternoon appointments. Needle-sensitive at first visit."),
    ("Ben Okafor", "patient", "ben.okafor@example.com", "(555) 310-2290", "1979-11-02", "402 Harbor Rd, Springfield",
     "Ada Okafor (555) 310-2291", "Runner; training for a half marathon."),
    ("Elena Rossi", "patient", "elena.rossi@example.com", "(555) 488-1023", "1991-07-21", "77 Orchard St, Lakeside",
     "Marco Rossi (555) 488-1029", "Referred by Dr. Patel (OB/GYN)."),
    ("Walter Kim", "patient", "w.kim@example.com", "(555) 642-7781", "1955-01-30", "9 Birch Court, Springfield",
     "June Kim (555) 642-7782", "Retired machinist. Hard of hearing in left ear."),
    ("Grace Liu", "patient", "grace.liu@example.com", "(555) 733-0912", "1968-09-14", "230 Maple Ave, Lakeside",
     "Henry Liu (555) 733-0915", ""),
    ("Northside Yoga Collective", "client", "hello@northside-yoga.example.com", "(555) 920-1100", "",
     "55 River St, Springfield", "", "Wants a quarterly wellness workshop series."),
    ("Bright Path Tech", "client", "people@brightpath.example.com", "(555) 914-3300", "",
     "1 Innovation Way, Springfield", "", "Corporate wellness day, about 40 staff."),
    ("Harbor Physio (partner)", "partner", "frontdesk@harborphysio.example.com", "(555) 300-4545", "",
     "12 Dock St, Springfield", "", "Cross-referral partner for sports injuries."),
]

# title, kind, status, priority, client name, start offset, due offset, budget, description, goals, pattern names
PROJECTS = [
    ("Maya Thornton - tension headaches and sleep", "patient_case", "active", "normal", "Maya Thornton", -49, 14, "",
     "Recurring tension-type headaches at the temples, worse with stress and screen time. Light, unrefreshing sleep.",
     "Fewer than 2 headaches a week; fall asleep within 30 minutes.", ["Liver qi stagnation", "Heart and Spleen deficiency"]),
    ("Ben Okafor - right knee pain (running)", "patient_case", "active", "high", "Ben Okafor", -28, 21, "",
     "Lateral right knee pain after long runs. Stiff in the morning, better with movement and warmth.",
     "Pain-free 15 km run before race day.", ["Wind-damp painful obstruction (Bi syndrome)", "Blood stasis (general)"]),
    ("Elena Rossi - fertility support", "patient_case", "active", "normal", "Elena Rossi", -42, 60, "",
     "Trying to conceive for 14 months. Cycles 32-35 days, cold hands and feet, low back ache before menses.",
     "Regular cycle; support alongside OB/GYN care.", ["Kidney yang deficiency", "Liver blood deficiency"]),
    ("Walter Kim - peripheral neuropathy", "patient_case", "planned", "high", "Walter Kim", -3, 30, "",
     "Numbness and burning in both feet for 3 years. Type 2 diabetes. On warfarin: gentle needling only, no deep needling.",
     "Better sleep; reduce burning at night.", ["Qi and yin deficiency", "Blood stasis (general)"]),
    ("Grace Liu - menopause hot flushes", "patient_case", "on_hold", "normal", "Grace Liu", -70, 10, "",
     "Hot flushes 6-8 times a day, night sweats, irritability. Travelling for 3 weeks.",
     "Halve the number of hot flushes.", ["Kidney yin deficiency", "Heart and Kidney not harmonized"]),
    ("Northside Yoga - quarterly wellness workshops", "client_project", "active", "normal", "Northside Yoga Collective",
     -20, 25, "$1,800", "Four 90-minute workshops: seasonal eating, acupressure for stress, sleep, and qi gong basics.",
     "Run all four workshops this year.", []),
    ("Bright Path Tech - corporate wellness day", "client_project", "planned", "urgent", "Bright Path Tech", -5, 9, "$3,200",
     "On-site day with chair acupressure, ear seeds and a 30-minute talk on desk posture and eye strain.",
     "40 staff seen; collect feedback.", []),
    ("Launch online booking", "practice", "active", "high", None, -15, 5, "$40/month",
     "Move booking from phone calls to an online calendar with intake forms attached.",
     "80% of new patients book online.", []),
    ("Herbal dispensary reorganisation", "practice", "planned", "low", None, 0, 45, "",
     "Relabel granule jars, move to alphabetical-by-category, and set reorder levels.", "", []),
    ("Harbor Physio cross-referral pilot", "client_project", "done", "normal", "Harbor Physio (partner)", -90, -30, "",
     "Three-month pilot exchanging referrals for sports injuries.", "10 referrals each way.", []),
]

# project index -> [(title, status, due offset)]
TASKS = {
    0: [("Review intake and health history", "done", -49), ("Initial consultation & assessment", "done", -47),
        ("Set treatment plan and frequency", "done", -47), ("Re-assess after 6 sessions", "todo", 3),
        ("Send sleep-hygiene handout", "doing", 1)],
    1: [("Initial assessment", "done", -28), ("Coordinate with Harbor Physio", "done", -20),
        ("Teach self-massage for IT band", "doing", 2), ("Re-assess before race", "todo", 18)],
    2: [("Review OB/GYN notes", "done", -40), ("Plan cycle-phase treatments", "done", -38),
        ("BBT chart review", "todo", 4), ("Herbal formula adjustment", "todo", 9)],
    3: [("Review referral letter", "done", -3), ("Confirm warfarin / INR with GP", "todo", -1),
        ("Initial consultation", "todo", 2), ("Set treatment plan", "todo", 6)],
    4: [("Resume treatments after travel", "todo", 10), ("Email herbal refill reminder", "todo", 7)],
    5: [("Agree dates with studio", "done", -18), ("Workshop 1: seasonal eating", "done", -6),
        ("Workshop 2: acupressure for stress", "todo", 8), ("Print handouts", "doing", 6)],
    6: [("Confirm headcount and rooms", "doing", 2), ("Order ear seeds and alcohol swabs", "todo", 4),
        ("Prepare 30-minute talk", "todo", 7), ("Send invoice", "todo", 10)],
    7: [("Choose booking provider", "done", -12), ("Set appointment types and prices", "done", -8),
        ("Attach intake form to bookings", "doing", 0), ("Announce to patients", "todo", 5)],
    8: [("Inventory current stock", "todo", 14), ("Print new labels", "todo", 30)],
    9: [("Pilot review meeting", "done", -32), ("Write up results", "done", -30)],
}

# project index -> [(day offset, summary, complaint, tongue, pulse, diagnosis, points, herbs, techniques, response, next)]
ENTRIES = {
    0: [
        (-47, "Initial treatment", "Temple headaches 3-4x/week, poor sleep", "Slightly pale, red sides, thin white coat",
         "Wiry, slightly thin", "Liver qi stagnation with Heart-Spleen deficiency", "LI-4, LR-3, GB-20, EX-HN-3, HT-7, SP-6",
         "Xiao Yao San", "Gentle needling, 25 min", "Relaxed; mild headache eased by end", "Weekly for 6 weeks"),
        (-40, "Treatment 2", "2 headaches this week", "Red sides less marked", "Wiry", "As before",
         "LI-4, LR-3, GB-20, GB-8, HT-7, ST-36", "Xiao Yao San", "Needling, cupping upper trapezius", "Slept better 3 nights", "Continue"),
        (-33, "Treatment 3", "1 headache, triggered by deadline", "Thin white coat", "Slightly wiry", "Improving",
         "LI-4, LR-3, GB-20, EX-HN-1, HT-7, SP-6", "Xiao Yao San", "Needling, ear seeds Shenmen", "Good", "Continue"),
        (-19, "Treatment 4", "No headaches for 9 days", "Normal colour", "Even", "Liver qi moving freely",
         "LR-3, GB-20, HT-7, ST-36, SP-6", "Gui Pi Tang", "Needling", "Sleep 6.5 h average", "Every 2 weeks"),
        (-5, "Treatment 5", "One mild headache after flight", "Normal", "Slightly thin", "Residual Heart-Spleen deficiency",
         "GB-20, HT-7, ST-36, SP-6, EX-HN-3", "Gui Pi Tang", "Needling, moxa ST-36", "Felt calm", "Re-assess next visit"),
    ],
    1: [
        (-28, "Initial treatment", "Lateral right knee pain after 10 km", "Pale, thin white coat", "Wiry", "Wind-damp Bi with local stasis",
         "GB-34, ST-35, EX-LE-4, SP-9, BL-40", "Du Huo Ji Sheng Tang", "Needling, moxa on ST-35", "Pain 6/10 -> 3/10", "Twice weekly for 2 weeks"),
        (-24, "Treatment 2", "Pain 4/10 on stairs", "Same", "Wiry", "As before", "GB-34, ST-35, EX-LE-4, GB-33, ST-36",
         "Du Huo Ji Sheng Tang", "Needling, gua sha IT band", "Easier stairs", "Continue"),
        (-14, "Treatment 3", "Ran 12 km with mild ache", "Normal", "Slightly wiry", "Improving", "GB-34, ST-35, GB-31, SP-10",
         "", "Needling, cupping lateral thigh", "Good", "Weekly"),
        (-2, "Treatment 4", "Ran 14 km pain-free", "Normal", "Even", "Resolved mostly", "GB-34, ST-35, ST-36",
         "", "Needling", "Pain 1/10", "Pre-race check in 2 weeks"),
    ],
    2: [
        (-42, "Initial treatment", "TTC 14 months, cold extremities", "Pale, wet, thin white coat", "Deep, weak in chi position",
         "Kidney yang deficiency with Liver blood deficiency", "CV-4, KI-3, SP-6, ST-36, LR-3, BL-23",
         "You Gui Wan", "Needling, moxa CV-4", "Warm through lower abdomen", "Weekly, timed to cycle"),
        (-35, "Treatment 2 (follicular)", "Day 8 of cycle", "Pale", "Deep, thin", "As before", "CV-4, KI-3, SP-6, ST-36, EX-CA-1",
         "Ba Zhen Tang", "Needling", "Good", "Continue"),
        (-21, "Treatment 3 (luteal)", "Day 22, mild back ache", "Slightly pale", "Deep", "As before", "CV-4, KI-7, BL-23, SP-6, ST-36",
         "You Gui Wan", "Needling, moxa BL-23", "Back ache eased", "Continue"),
        (-7, "Treatment 4 (menses)", "Cycle 31 days this time", "Pink, thin coat", "Smoother", "Improving",
         "SP-8, SP-10, LI-4, LR-3, CV-4", "Si Wu Tang", "Needling", "Less cramping", "Continue"),
    ],
    4: [
        (-70, "Initial treatment", "Hot flushes 8x/day, night sweats", "Red, little coat", "Thin, rapid",
         "Kidney yin deficiency, Heart-Kidney not harmonized", "KI-3, KI-6, SP-6, HT-6, LU-7, CV-4",
         "Zhi Bai Di Huang Wan", "Needling", "Calm", "Weekly"),
        (-56, "Treatment 2", "6 flushes/day", "Red", "Thin, rapid", "As before", "KI-3, KI-6, HT-6, SP-6, PC-6",
         "Zhi Bai Di Huang Wan", "Needling", "Night sweats less", "Continue"),
        (-42, "Treatment 3", "5 flushes/day", "Less red", "Thin", "Improving", "KI-3, KI-6, HT-6, SP-6",
         "Tian Wang Bu Xin Dan", "Needling", "Sleeping better", "Pause during travel"),
    ],
    5: [(-6, "Workshop 1 delivered", "", "", "", "", "", "", "", "18 attendees, good feedback", "Workshop 2 in 2 weeks")],
    7: [(-12, "Chose provider", "", "", "", "", "", "", "", "", "Set up appointment types")],
    9: [(-30, "Pilot complete", "", "", "", "", "", "", "", "12 referrals in, 9 out", "Continue informally")],
}
ENTRY_KIND = {5: "meeting", 7: "note", 9: "milestone"}
