# Khel Pragati: presentation script for the judges

About 4 min 40 s, roughly half of it live demo. **Say** is what you speak; **Do** is what you click.

| Time | Section | Length |
| --- | --- | --- |
| 0:00 | Opening | 20 s |
| 0:20 | Problem | 30 s |
| 0:50 | Our answer | 20 s |
| 1:10 | Demo: coach | 45 s |
| 1:55 | Demo: test day and profile | 45 s |
| 2:40 | Demo: alert to action | 30 s |
| 3:10 | Demo: district and family | 40 s |
| 3:50 | How it is built | 30 s |
| 4:20 | Close | 20 s |

---

## 0:00 · Opening (20 s)

**Say**

> Uttar Pradesh spends ₹1,44,625 a year on every place in its sports hostels. Ask which of those young
> athletes are actually getting better, and today nobody can answer. We built Khel Pragati to answer it.

**Do**
1. Title slide on screen.
2. Pause after "nobody can answer".

## 0:20 · Problem (30 s)

**Say**

> That is our problem statement. A 2025 CAG audit found that the Sports Directorate keeps no database of the
> athletes it trains. Attendance, fitness tests and results sit in paper registers across 84 stadiums and
> 44 hostels in 73 districts.
>
> So nobody can see who is improving, who has stalled, or which coaching works, and selection rests on
> medals and memory. The state's own 2023 Sports Policy promises an athlete database and a performance
> system.

**Do**
1. Slide: a paper register beside the three numbers: 84, 44, 73.

## 0:50 · Our answer (20 s)

**Say**

> Khel Pragati is one loop: record, assess, analyse, act. An app for coaches that works offline in Hindi or
> English, a web console for every level from a sports hostel up to the state, and one analytics engine
> both share. Let me show you a coach's day.

**Do**
1. Switch to the browser, already on the sign-in page with the demo personas listed.

## 1:10 · Demo: coach (45 s)

**Say**

> This is a coach at a district stadium. Attendance is one tap per athlete. Three are absent today, and the
> coach rates how hard the session was.
>
> Now the network drops, which happens in many of our stadiums. The second session still saves. It waits on
> the device and syncs the moment the connection is back. Nothing is lost and nothing is typed twice.

**Do**
1. Sign in as **Coach**.
2. Training: new session, mark three absent, set the effort, save.
3. DevTools (F12) → Network → **Offline**. Log a second session: it shows as waiting.
4. Switch back to **Online**: it syncs.

## 1:55 · Demo: test day and profile (45 s)

**Say**

> On a test day, each result is checked as it is typed. The station shows whether the time is plausible and
> where it puts the athlete among children of the same age and sex.
>
> Here is the athlete's profile: four performance scores, each with "How is this calculated?", so a coach
> can explain it to a parent. The status is in plain words, on track, stalled or declining, and it already
> allows for the fact that children grow.

**Do**
1. Assessments: open a test day, find an athlete by ID, enter a 30 m sprint. Point at the range and
   percentile.
2. Open that athlete. Click **How is this calculated?** on one score.

## 2:40 · Demo: alert to action (30 s)

**Say**

> When an athlete stalls, we don't just show a red dot. The person who can help gets a case with the
> reasons and a deadline. They plan an intervention, mark it done and record what happened. Over time, the
> "What works" page shows which kinds of help were followed by improvement.

**Do**
1. Alerts: open a case. Acknowledge, add an intervention, mark it done, resolve it with an outcome.

## 3:10 · Demo: district and family (40 s)

**Say**

> The district officer sees every institution and drills down to one. The talent watchlist shows honest
> uncertainty ranges, not a single magic score. Coaches are compared with coaches whose athletes and
> facilities are similar, never ranked in a league table.
>
> And the family sees the same progress, in Hindi, and stays in control of their consent.

**Do**
1. Profile menu → **Switch persona** → **District officer**. Drill into one institution, then the talent
   watchlist.
2. Switch persona → **Guardian**. Switch the language to हिन्दी.

## 3:50 · How it is built (30 s)

**Say**

> Under the hood: one TypeScript code base. One API serves the web console and the phone app. All the
> scoring maths sits in one shared package, so the phone offline and the server always agree. Every
> threshold, weight and alert rule is data an administrator edits, not code.
>
> AI does the slow work: pose detection measures a jump from a phone video, and Claude reads photographed
> score sheets and writes plain-language summaries from verified numbers. A person confirms every result.

**Do**
1. Architecture slide: phone and web → one API → one shared analytics engine → PostgreSQL.

## 4:20 · Close (20 s)

**Say**

> It runs end to end today, with 814 automated tests passing on 1,188 synthetic athletes. What is left is
> the real world: a pilot district, low-cost phones, and the state's experts signing off the norms.
>
> Khel Pragati turns paper registers into progress every athlete can see. Thank you.

**Do**
1. Back to the title slide.
2. Stop talking after "Thank you".

---

## Before you go on stage

**15 minutes before**
- Open the API health page (`/api/v1/health`) so the free Render server wakes up; the first load can take a
  minute.
- Open the site, sign in once as Coach and sign out, so everything is cached.
- Close other tabs, silence notifications, zoom the browser to 125% for the projector.

**Have ready**
- The slides (title, problem, architecture) in a second window.
- The athlete ID you will search for on the test day, written down.
- A phone hotspot in case the venue Wi-Fi is weak.

**If the demo breaks**
- Don't debug on stage. Say: "Let me show you this from the recording."
- Keep a 2-minute screen recording of the same clicks, made the night before.
- If the site won't load at all, run it on your laptop: `pnpm dev`, then `localhost:5173`.

**If you have only 3 minutes**
- Keep Opening, Problem, Coach, Test and profile, and Close.
- Say the "How it is built" lines over the profile screen instead of a slide.

---

## If the judges ask

**Why not just a spreadsheet?**
A spreadsheet doesn't work offline on a coach's phone, can't compare a child with others of the same age
and sex, and can't prove who changed what. We kept its speed: a session's attendance is a few taps.

**Does the AI judge children or coaches?**
No. AI measures and writes summaries. The scores come from transparent statistics you can explain to a
parent, and a person confirms each result. Coaches are never ranked.

**What about poor connectivity?**
The app records everything offline and syncs when it finds a network. The scoring runs on the device too,
so the coach sees the same number the server will.

**How do you protect children's data?**
Guardian consent for every minor, access limited by role and district, sensitive fields masked, and every
change written to a tamper-evident audit log.

**What isn't done yet?**
It hasn't been piloted on real phones in a district, the SMS and WhatsApp templates need government
registration, and government single sign-on needs the department's details.

**How would it scale to the whole state?**
The database is PostgreSQL, and the rules are data, so adding districts is configuration. The PRD plans a
pilot in three divisions, then the state in four waves.

---

*Figures come from `docs/PRD.md` (budget, hostel cost, CAG audit, stadium and district counts) and the code
base (tests, demo data). All people in the demo are synthetic. Nothing here claims the Directorate has
adopted or piloted the product.*
