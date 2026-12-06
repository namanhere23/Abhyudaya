# PRD — AI Athlete & Coach Performance Monitoring Platform for Uttar Pradesh

Dec 6, 2026 · @Nidhi Dinesh Jajda

## Document control

Version 1.0 is a review draft. It is ready for review by the department, the delivery team and evaluators, but not yet approved for procurement.

| Item | Detail |
| --- | --- |
| Product | **Khel Pragati**: AI athlete and coach performance platform for Uttar Pradesh (working name) |
| Document | Product Requirements Document, version 1.0 (review draft) |
| Proposed product owner | Directorate of Sports, Uttar Pradesh \[C\] |
| Readers | Department officials, product managers, designers, engineers, ML engineers, DevOps, evaluators |
| Scope | Athletes and coaches in state-run stadiums, sports hostels, sports colleges and Centres of Excellence |
| Not in this version | Private academies, school PE programmes, federation selection decisions (integration only) |

**Evidence tags.** Every external claim carries one of three tags:

| Tag | Meaning | How to treat it |
| --- | --- | --- |
| **\[V\] Verified** | Confirmed on an official or credible page, linked beside the claim | Safe to design on |
| **\[A\] Assumption** | Reasoned estimate made by the product team | Validate in Phase 0 discovery |
| **\[C\] To confirm** | Fact the department or a partner must confirm | Blocks build or procurement until answered |

**Requirement conventions.** IDs follow `FR-<module>-<nn>` (functional) and `NFR-<area>-<nn>` (non-functional). Priority uses MoSCoW: **Must** = MVP, **Should** = Release 2, **Could** = later, **Won't** = deliberately excluded.

**Reading guide by role**

| Reader | Start with | Then |
| --- | --- | --- |
| Department leadership | 1, 5, 28, 31 | 24, 27, 32 |
| Product manager | 1 to 11 | 29, 30 |
| UX/UI designer | 6, 7, 10, 13 | 11 |
| Frontend developer | 13, 19 | 11, 12 |
| Backend developer | 11, 16, 18, 19, 20 | 12, 25 |
| AI/ML engineer | 14, 15 | 16, 26 |
| DevOps engineer | 18, 23, 25 | 21, 26 |
| Evaluators | 1, 8, 9, 15 | 28 to 31 |

## 1. Executive Summary

**The problem.** Uttar Pradesh budgets ₹1,028.85 crore for sport in 2026-27 and spends ₹1,44,625 a year on each of its 890 sports hostel places **\[V\]**. Yet a 2025 CAG audit found that the Directorate keeps no database of the athletes it trains **\[V\]**. Training, fitness tests and competition results sit in paper registers spread across 84 stadiums, 44 hostels, the sports colleges and Khelo India Centres in 73 districts. Officials cannot see who is improving, who has stalled or which coaching works. Selection and retention rest mostly on medals and memory. The state's 2023 Sports Policy already commits it to an athlete repository and a performance management system **\[V\]**.

**The product.** Khel Pragati (working name) is a coach-first platform with three parts: an offline Android app for coaches, a web console for officials and an analytics engine. They share one loop: record, assess, analyse, act, review.

- **Capture without paper.** Attendance, sessions, tests and results are recorded offline in under 2 minutes a day, in Hindi or English. The registers and monthly reports they replace are retired.
- **Measure from video.** Jump height is measured from phone video on the device, at 120 frames a second or more, with the coach confirming each result. Video never has to leave the phone.
- **Compare fairly.** Every result is set against age- and sex-specific state norms. Progress is measured in a way that removes the effects of growing older and of regression to the mean, and real change is separated from measurement error.
- **Warn early.** Alerts for stalled progress, decline, absences, overdue tests, welfare and injury reach the person who can act, each with its reasons.
- **Evaluate coaches in context.** Each coach's athletes are judged on their progress, adjusted for their starting ability, age, training time and facilities, and shown with uncertainty. The results support coach development; no model ever decides an appraisal.
- **Dashboards that can be trusted.** Views run from institution to district to state, and every figure traces back to the raw entries behind it.

**Why this approach.** It works where connectivity fails, because the app needs no network to do its job. It uses transparent statistics that officials can explain to a parent, rather than black-box scores. And it is built for children's data: verifiable guardian consent, video processed on the phone, and hosting in India under the DPDP Act (Section 21).

**Plan and cost.**

| Stage | When | Gate |
| --- | --- | --- |
| Discovery and spikes | Months 1 to 2 (8 weeks) | G0 |
| MVP: the 72 Must requirements | Months 3 to 6 | G1 |
| Pilot: 12 to 15 institutions in 3 divisions | Months 7 to 9 | G2 |
| Statewide in four waves, with Release 2 | Months 10 to 18 | G3 |
| Release 3: national integration and advanced analytics | Months 16 to 24 | Annual review |

The two years cost about ₹9.9 crore in all. After that the platform costs about ₹2.7 crore a year to run, or 0.26% of the department's budget **\[A\]** (Section 31).

**How success is measured.** The north-star metric is the share of athletes with a current, trustworthy status who are on track or actively supported; the target is at least 85% statewide. The pilot passes only if at least 80% of coaches use the app every week, sync succeeds at least 99% of the time, coaches rate usability at 75 or more, and the Directorate signs off (Section 30).

**The risks that matter most.**

| Risk | Response |
| --- | --- |
| The DPDP Act bars behavioural monitoring of children unless an exemption applies, and it is untested whether training records count | Legal opinion before G0; guardian consent for all minors; a design that avoids tracking (Section 21.3) |
| Coaches may not adopt the app | Under 2 minutes a day, real retirement of paper, training by local master trainers, recognition rather than targets (Section 24) |
| Video on low-cost phones may miss the accuracy target | Validation on at least 100 jumps and 3 phone models before use, with manual entry as the fallback (Section 14) |
| The system promised in the 2023 policy may already be under way | The first question to answer before Phase 0 (Section 32) |

**Decisions requested now** (Section 32.4):

1. Approve Phase 0 and name a product owner.
2. Commission the legal opinion on children's data.
3. Confirm the hosting route.
4. Nominate three pilot divisions.
5. Approach a university partner.

Throughout the document, **\[V\]** marks a fact verified from a cited source, **\[A\]** a reasonable assumption, and **\[C\]** something the department must confirm.

## 2. Problem Definition and Background

Uttar Pradesh invests in athletes through hostels, sports colleges, stadium coaching and Centres of Excellence. It cannot yet see whether those athletes are improving, why some stall, or which coaching works. The root cause is not missing software. Records are kept for compliance rather than for coaching decisions, with no shared athlete identity, no common measurement standard and no fair way to compare progress.

The state's own records confirm the gap. A CAG audit tabled in August 2025 found that the Directorate kept no database of trainees. Only 2 of 13 sampled districts kept one, and the auditor recommended that the state build one ([CAG Report No. 5 of 2025, para 2.2](https://cag.gov.in/uploads/download_audit_report/2025/4_Chapter-II_2.2-%2828.03.2025%29-0689b314c69ccb4.95564737.pdf)) **\[V\]**. The UP Sports Policy 2023 already commits the state to building that system (section 5.3 of the [notified policy](https://khelsathi.in/pdf/Khel-Niti.pdf)) **\[V\]**. It promises:

- a linked repository of athletes, coaches, support staff and academies;
- an athlete performance management system;
- automated dashboards;
- training for coaches in data entry.

This PRD specifies that system. Section 3 sets out the verified facts.

### 2.1 How the system works today

Parts of the current-state picture below are verified and parts are hypothesis. Official sources confirm the selection pipeline and the missing trainee database (Section 3) **\[V\]**. Day-to-day practice is the product team's working hypothesis **\[A\]**, which Phase 0 field research at six institutions must confirm or correct.

1. An athlete is selected through district and division trials and then a state selection. For hostel places, this ends with a 15-day camp and a final trial **\[V\]**. The athlete then joins a hostel, a sports college or a stadium coaching group.
2. The coach keeps a paper attendance register, partly because diet allowance, kit and stipends depend on it.
3. Fitness tests happen irregularly. Coaches choose their own protocols and record results in notebooks or personal spreadsheets.
4. Competition results live in certificates, federation result sheets and newspaper clippings.
5. Monthly reports send aggregate counts upward: trainees, competitions attended, medals won.
6. Annual reviews decide retention, mostly on medals. When an athlete transfers, their history rarely travels with them.

### 2.2 Root causes

| # | Root cause | What it causes | Design response |
| --- | --- | --- | --- |
| 1 | No persistent athlete identity or trainee database **\[V\]** (CAG 2025; Section 3) | Progress is invisible over time; records are lost at transfer; duplicates inflate counts | State Athlete ID with a full enrolment history (Section 16) |
| 2 | Records serve compliance, not coaching **\[A\]** | Coaches treat data entry as clerical work and get nothing back, so quality decays | Coach-first workflows; auto-generated reports replace paper formats (Sections 9, 22) |
| 3 | No standard test protocols **\[A\]** | Results cannot be compared across coaches, centres or years | State test battery with protocols, a recorded measurement method and video verification (Sections 11, 14) |
| 4 | Raw numbers without context **\[V\]** (relative age and maturation effects are well documented; see Section 4) | Early maturers are over-selected; late developers are missed; comparisons are unfair | Percentiles adjusted for age, sex and maturity; progress measured against expected growth (Section 15) |
| 5 | Coaching judged by medals **\[A\]** | Ignores intake ability, age and facilities; penalises coaches in weaker districts; gives no development feedback | Context-adjusted Coach Development Index shown with uncertainty, never as a league table (Section 15) |
| 6 | Detection is retrospective **\[A\]** | Stalls, dropouts, injuries and welfare problems surface months late | Continuous monitoring; every alert becomes a case with an owner and a deadline (Section 11) |
| 7 | Capacity limits: only 360 of 861 sanctioned department posts filled, and most coaches part-time **\[V\]**; few sports scientists, patchy connectivity, low comfort typing in English **\[A\]** | Generic MIS tools fail in the field and data quality collapses | Offline-first Hindi app, under two minutes of daily entry, low-cost equipment kits (Sections 12, 23) |

### 2.3 Who is affected

| Group | Main pain | Consequence |
| --- | --- | --- |
| Athletes, most of them minors | No clear feedback on progress; selection feels opaque | Lost potential and avoidable dropouts |
| Parents and guardians | Little visibility of a child's progress or welfare in a residential hostel | Distrust and early withdrawals |
| Coaches | Track progress from memory; judged on medals they only partly control | Demotivation and uneven coaching quality |
| Institution heads (wardens, principals, CoE heads) | Retention and admission decisions without evidence | The wrong athletes are retained or released |
| District and Regional Sports Officers | Depend on monthly paper reports | Support arrives late and is not targeted |
| Directorate of Sports | No state-wide view of development | Coaches, budget and equipment are allocated by anecdote |
| Selection committees | Shortlists built from medal lists | Talent in weaker districts and late developers is missed |

### 2.4 Why existing approaches fail

- **Paper and spreadsheets** hold numbers but no identity, protocol or context, so nothing can be compared over time.
- **Reporting MIS portals** are designed top-down for counts. Coaches gain nothing from them, so entries become late, partial or invented.
- **Commercial athlete management systems** suit elite teams with sports scientists. Pricing is either quote-only or set for elite teams; one vendor lists its coaching module at US$100,000 a year. Few vendors advertise Hindi, offline capture or hosting in India (Section 4).
- **National platforms** handle registration, talent entry and athletes at SAI centres. These are NSRS (the national sports repository), KIRTI (the national talent-identification programme) and the Khelo India Athlete Management System. They do not yet reach the daily coaching loop inside state institutions, and the Athlete Management System still lists coach logins as upcoming (Section 4).
- **Video tools** are priced per coach or per team and built for feedback and game film. Validated phone apps measure single tests such as jump height, but they do not save the result to the athlete's record (Section 4).

### 2.5 The problem, reframed

How might we give every coach in a state institution a two-minute daily tool that improves their own coaching? If it does, trustworthy data on every athlete builds up as a by-product. Officials can then see, fairly, who is progressing, who is stalling and where coaching support is needed.

The product succeeds only if the coach benefits first. A system built mainly to report upward will collect poor data, and no model can repair poor data.

## 3. The Uttar Pradesh Sports Ecosystem

This section records what official sources say about the system the product must serve, as checked in December 2026. Most figures come from three sources: the Sports Department's [2026-27 performance budget](https://khelsathi.in/uploads/notices/180801_%E0%A4%95%E0%A4%BE%E0%A4%B0%E0%A5%8D%E0%A4%AF%E0%A4%AA%E0%A5%82%E0%A4%B0%E0%A5%8D%E0%A4%A4%E0%A4%BF%20%E0%A4%A6%E0%A4%BF%E0%A4%97%E0%A5%8D%E0%A4%A6%E0%A4%B0%E0%A5%8D%E0%A4%B6%E0%A4%BF%E0%A4%95%E0%A4%BE%202026-27.pdf), the notified [UP Sports Policy 2023](https://khelsathi.in/pdf/Khel-Niti.pdf) and a [2025 CAG audit](https://cag.gov.in/uploads/download_audit_report/2025/4_Chapter-II_2.2-%2828.03.2025%29-0689b314c69ccb4.95564737.pdf). Where sources disagree, both figures are shown and the conflict is listed in 3.11.

### 3.1 Governance and administration

- **Department.** The Department of Sports was created in 1974, when the state took over the UP Krida Parishad. At the secretariat it is styled Khel evam Yuva Kalyan Vibhag (Sports and Youth Welfare), and it is funded through Budget Grant No. 22 ([performance budget](https://khelsathi.in/uploads/notices/180801_%E0%A4%95%E0%A4%BE%E0%A4%B0%E0%A5%8D%E0%A4%AF%E0%A4%AA%E0%A5%82%E0%A4%B0%E0%A5%8D%E0%A4%A4%E0%A4%BF%20%E0%A4%A6%E0%A4%BF%E0%A4%97%E0%A5%8D%E0%A4%A6%E0%A4%B0%E0%A5%8D%E0%A4%B6%E0%A4%BF%E0%A4%95%E0%A4%BE%202026-27.pdf), [Khel Sathi](https://khelsathi.in/)) **\[V\]**.
- **Directorate of Sports, Lucknow.** It runs the field structure. Eighteen Regional Sports Officers, one per division, oversee district sports officers (Kreeda Adhikari), deputy sports officers (Up Kreeda Adhikari) and coaches **\[V\]**.
- **UP Sports Colleges Society** (1975) runs the sports colleges **\[V\]**.
- **Sports promotion committees** at tehsil, district and division level were set up under the Khel Vikas evam Protsahan Niyamavali 2020 **\[V\]**.
- **Youth Welfare and PRD Department.** It runs the Rural Stadium and Open Gym scheme, which provides one of each per development block. The cabinet approved the scheme on 10 March 2023 ([Amar Ujala](https://www.amarujala.com/lucknow/up-cabinet-meeting-one-rural-stadium-and-open-gym-will-be-built-in-each-block-of-up-2023-03-10)) **\[V\]**. About 30 were under construction in March 2026 ([Free Press Journal](https://www.freepressjournal.in/uttar-pradesh/uttar-pradesh-news-yogi-adityanath-govt-building-rural-stadiums-in-all-development-blocks-to-boost-village-sports-talent)) **\[C\]**.
- **Major Dhyan Chand Sports University, Meerut.** It is a state teaching and affiliating university ([UP Act 8 of 2021](https://prsindia.org/files/bills_acts/acts_states/uttar-pradesh/2021/Act8of2021UP.pdf)). Its 2026-27 intake includes a Bachelor of Physical Education and Sports and PG diplomas in coaching for seven sports ([university site](https://sportsuniup.com/)) **\[V\]**. It is the natural academic partner for coach education, norm validation and research ethics.
- **Sport governing bodies.** Under the 2023 policy, the UP Olympic Association and the state associations run competitions and camps. By March 2022, 34 associations had accepted the department's recognition guidelines (CAG 2025) **\[V\]**.

Field posts in 2025-26 ([performance budget](https://khelsathi.in/uploads/notices/180801_%E0%A4%95%E0%A4%BE%E0%A4%B0%E0%A5%8D%E0%A4%AF%E0%A4%AA%E0%A5%82%E0%A4%B0%E0%A5%8D%E0%A4%A4%E0%A4%BF%20%E0%A4%A6%E0%A4%BF%E0%A4%97%E0%A5%8D%E0%A4%A6%E0%A4%B0%E0%A5%8D%E0%A4%B6%E0%A4%BF%E0%A4%95%E0%A4%BE%202026-27.pdf)) **\[V\]**:

| Post | Sanctioned | Filled |
| --- | --- | --- |
| Regional Sports Officer | 18 | 8 |
| District sports officer (Kreeda Adhikari) | 75 | 45 |
| Deputy sports officer (Up Kreeda Adhikari) | 186 | 47 |
| Assistant coach | 48 | 9 |
| Whole department | 861 | 360 |

Only about 100 officers hold the district and regional posts that would review escalated alerts. The alert design (Section 11, ALR) must respect that capacity.

### 3.2 Institutions and facilities

| Institution | What exists | Source |
| --- | --- | --- |
| Department stadiums | 84 in 71 districts; 5 more under construction | [Performance budget](https://khelsathi.in/uploads/notices/180801_%E0%A4%95%E0%A4%BE%E0%A4%B0%E0%A5%8D%E0%A4%AF%E0%A4%AA%E0%A5%82%E0%A4%B0%E0%A5%8D%E0%A4%A4%E0%A4%BF%20%E0%A4%A6%E0%A4%BF%E0%A4%97%E0%A5%8D%E0%A4%A6%E0%A4%B0%E0%A5%8D%E0%A4%B6%E0%A4%BF%E0%A4%95%E0%A4%BE%202026-27.pdf) **\[V\]** |
| Residential sports hostels | 44 hostels in 16 sports across 21 districts, with 890 seats (670 boys, 220 girls). Board, schooling, medical care and kit are free. Cost is ₹1,44,625 per athlete a year, including a diet allowance of ₹375 a day | Performance budget; [CAG](https://cag.gov.in/uploads/download_audit_report/2025/4_Chapter-II_2.2-%2828.03.2025%29-0689b314c69ccb4.95564737.pdf) **\[V\]** |
| Sports colleges (UP Board, classes 6 to 12) | Lucknow (1975, 315 seats), Gorakhpur (1988-89, 390 seats) and Saifai (2014-15, 490 sanctioned). Saharanpur and Fatehpur opened in 2026-27; Ballia is under construction | Performance budget; [Free Press Journal](https://www.freepressjournal.in/uttar-pradesh/transparent-selection-process-under-yogi-govt-becomes-a-model-admissions-to-sports-colleges-in-final-stage) **\[V\]** |
| Khelo India State Centre of Excellence | One, at Guru Gobind Singh Sports College, Lucknow (hockey, athletics). It is listed as "Approved, Non-operational", with 13 posts sanctioned and none filled | [KISCE list](https://dashboard.kheloindia.gov.in/public/front/assets/List_of_KISCEs.pdf) **\[V\]** |
| State Centres of Excellence | Policy target: 14 centres and 5 high-performance centres within five years. None found operational | [Sports Policy 2023](https://khelsathi.in/pdf/Khel-Niti.pdf) **\[V\]**; status **\[C\]** |
| Sports Authority of India (SAI) | A regional centre and a National Centre of Excellence in Lucknow (hockey, weightlifting, girls' wrestling); training centres at Raebareli, Etawah, Varanasi and Bareilly | Performance budget; [Khelo India academies list](https://dashboard.kheloindia.gov.in/public/front/assets/Khelo_India_Academies_State_wise.pdf) **\[V\]** |
| Khelo India Centres | Listed in all 75 districts; running in 73, with coach re-hiring pending in Hapur, Rampur and Sultanpur | Performance budget **\[V\]** |
| Facilities | 67 multipurpose halls, 38 swimming pools, 52 gyms, 17 astroturfs, 8 shooting ranges and 6 synthetic tracks, with 9 more tracks under construction | Performance budget **\[V\]** |

The problem statement names Centres of Excellence, but in UP these are mostly approved or planned rather than running. The product therefore treats hostels, sports colleges and stadium coaching as its core. Sports science for Centres of Excellence arrives in Release 3, once the centres are running.

### 3.3 Coaches

- **Numbers.** CAG found 209 permanent and 450 part-time coach posts sanctioned, with 130 and 179 coaches working in 2021-22. In July 2023 the government reported 115 permanent and 402 part-time coaches deployed ([CAG](https://cag.gov.in/uploads/download_audit_report/2025/4_Chapter-II_2.2-%2828.03.2025%29-0689b314c69ccb4.95564737.pdf)) **\[V\]**.
- **Part-time honorarium coaches** (anshkalik prashikshak) are posted where there is no departmental coach, across 31 sports. They are paid ₹20,000 to ₹30,000 a month, depending on playing level and coaching qualification ([performance budget](https://khelsathi.in/uploads/notices/180801_%E0%A4%95%E0%A4%BE%E0%A4%B0%E0%A5%8D%E0%A4%AF%E0%A4%AA%E0%A5%82%E0%A4%B0%E0%A5%8D%E0%A4%A4%E0%A4%BF%20%E0%A4%A6%E0%A4%BF%E0%A4%97%E0%A5%8D%E0%A4%A6%E0%A4%B0%E0%A5%8D%E0%A4%B6%E0%A4%BF%E0%A4%95%E0%A4%BE%202026-27.pdf)) **\[V\]**. Coaches at Khelo India "One District One Sport" centres are paid ₹25,000 a month **\[V\]**.
- **Hiring.** Regular posts are filled through UPSSSC, the state subordinate services commission. An October 2026 advertisement lists 50 deputy sports officer posts and 37 assistant coach posts ([Adda247](https://www.adda247.com/exams/up/upsssc-sports-directorate-recruitment-2026/)) **\[C\]**. In March 2026 the Chief Minister directed that rural-stadium coaches be hired through outsourcing agencies ([Free Press Journal](https://www.freepressjournal.in/uttar-pradesh/uttar-pradesh-news-yogi-adityanath-govt-building-rural-stadiums-in-all-development-blocks-to-boost-village-sports-talent)) **\[C\]**.

**Implications.** More than three in four coaches are part-time, on modest pay. The product must:

- take them under two minutes a day;
- run on their own phones;
- give them something back, such as progress evidence for their trainees and a record of their own development.

Turnover is likely, so onboarding must be self-serve in Hindi. During the pilot, the Coach Development Index must not become a contract-renewal score (Section 21).

### 3.4 Athlete pathways and selection

- **Hostel admission.** A Directorate letter of 12 March 2026 sets the rules ([admission letter](https://khelsathi.in/application/public/hostelapplicant/Pravesh_Hostel.pdf)) **\[V\]**:
  - Age limits: under 12 for gymnastics and swimming, and under 15 for other sports, on 1 April.
  - Fitness battery (50 marks): 6 × 10 m shuttle, 100 m, medicine-ball throw, 800 m and standing broad jump. Candidates need at least 40% to go on.
  - Skill and game test (50 marks): candidates need at least 50%.
  - Minimum heights for volleyball and basketball.
- **Hostel selection pipeline:** district and division trials, a state selection competition, a 15-day central camp, then a final trial and merit list **\[V\]**.
- **Sports college admission:**
  - The steps are a pre-trial in April, sport-wise physical and skill tests, merit and waiting lists, a biological-age check at the Chief Medical Officer's office, then counselling.
  - The 2026-27 round drew about 2,600 applicants for 518 seats in 14 sports. Of these, 391 were selected and 167 wait-listed ([Free Press Journal](https://www.freepressjournal.in/uttar-pradesh/transparent-selection-process-under-yogi-govt-becomes-a-model-admissions-to-sports-colleges-in-final-stage)) **\[V\]**.
- **Selection safeguards in the 2023 policy** ([Sports Policy 2023](https://khelsathi.in/pdf/Khel-Niti.pdf)) **\[V\]**:
  - Hostel and college staff are excluded from selection panels.
  - Candidates are anonymised.
  - Ages are checked medically.
  - No coach may have more than 20 trainees.
  - Hostel places are reviewed every year.
- **District talent identification:** each district committee picks five players a year, using fitness-assessment scores and scouting at competitions **\[V\]**.
- **Competitions:** the department ran 814 competitions with 95,052 participants in 2025-26 ([performance budget](https://khelsathi.in/uploads/notices/180801_%E0%A4%95%E0%A4%BE%E0%A4%B0%E0%A5%8D%E0%A4%AF%E0%A4%AA%E0%A5%82%E0%A4%B0%E0%A5%8D%E0%A4%A4%E0%A4%BF%20%E0%A4%A6%E0%A4%BF%E0%A4%97%E0%A5%8D%E0%A4%A6%E0%A4%B0%E0%A5%8D%E0%A4%B6%E0%A4%BF%E0%A4%95%E0%A4%BE%202026-27.pdf)) **\[V\]**.

**Implications.** Each selection cycle already produces thousands of scored test results, which nobody keeps in a usable form.

- Digitising the trial score sheets (ASM, CMP) gives every new hostel or college entrant a baseline from the first day.
- The annual review of hostel places is the natural point to use the progress evidence pack.
- The platform records the outcome of the medical age check but never estimates age itself.

### 3.5 Test batteries already in use

| Battery | Tests | Use | Source |
| --- | --- | --- | --- |
| UP hostel trials | 6 × 10 m shuttle, 100 m, medicine-ball throw, 800 m, standing broad jump | Admission to sports hostels | [Admission letter](https://khelsathi.in/application/public/hostelapplicant/Pravesh_Hostel.pdf) **\[V\]** |
| Fit India, ages 5 to 8 | BMI, plate tapping, flamingo balance | Schools, through the Khelo India assessor app | [Fit India protocol](https://hudco.org.in/writereaddata/Fitness_Protocols.pdf) **\[V\]** |
| Fit India, ages 9 to 18 | BMI, partial curl-up, push-ups (modified for girls), sit and reach, 600 m run or walk, 50 m dash | Schools. Results fall into seven bands, from L1 "Work Harder" to L7 "Sports Fit" | [Fit India protocol](https://hudco.org.in/writereaddata/Fitness_Protocols.pdf) **\[V\]** |
| KIRTI | A "battery of 10 tests" of physical attributes, then sport-specific tests. The tests are not published | National talent assessment for ages 9 to 18 | [Sentinel Assam](https://sentinelassam.com/north-east-india-news/assam-news/600-students-across-kokrajhar-district-participate-in-khelo-india-rising-talent-identification-kirti-selection-programme) **\[C\]** |

**Recommendation \[A\].** Build State General Battery v1 only from tests that coaches already run. Trial results then become baseline data, and the national Fit India bands can sit beside state percentiles. The battery covers:

- height, weight and sitting height;
- the 50 m dash and the 6 × 10 m shuttle;
- the standing broad jump and the medicine-ball throw;
- push-ups and partial curl-ups;
- sit and reach;
- one endurance run per age band (600 m or 800 m).

Sites with the video kit add the countermovement jump. The state technical committee signs off the list and the protocols at gate G0. The draft is in Appendix B.

### 3.6 The policy mandate: UP Sports Policy 2023

The cabinet approved the policy on 10 March 2023, and it was notified on 23 March 2023 ([Sports Policy 2023](https://khelsathi.in/pdf/Khel-Niti.pdf)) **\[V\]**. In effect, the product delivers the policy's digital governance clause.

| Policy commitment | Product response |
| --- | --- |
| A linked repository of athletes, coaches, support staff and academies (5.3) | State Athlete ID, registry and institution inventory (REG) |
| An athlete performance management system feeding that repository (5.3) | Training, assessment, competition and analytics modules (TRN, ASM, CMP, ANL) |
| Systems for infrastructure and for hostels and academies (5.3) | Facility inventory and Facility Index (REG, Section 15) |
| Automated dashboards (5.3) | State, division, district and institution dashboards (DSH) |
| Training coaches to enter data (5.3) | Master-trainer cascade and in-app guidance (Section 24) |
| District talent identification from fitness scores and scouting | Talent watchlist, nominations and evidence packs (TAL) |
| Anonymised selection; hostel and college staff off panels; at most 20 trainees per coach; annual review of hostel places | Masked comparisons and panel checks (FR-TAL-04); a trainees-per-coach indicator; an annual review pack |
| Support tiers: grassroots (₹75,000 a year for juniors, ₹50,000 for sub-juniors), developmental (₹2 lakh) and elite (₹3 lakh plus performance analysts) | Tier recorded on the athlete profile, with progress evidence for tier reviews **\[A\]** |
| Sports medicine and data and video analytics at Centres of Excellence | Centre of Excellence module in Release 3 |
| A physiotherapist, trainer and dietitian for each division and sports college | Support-staff roles in access control (Section 20) |
| Coach development partnerships and funding for certification | Coach development plans and a training log (COA) |

### 3.7 Digital systems already in place

- **Khel Sathi** ([khelsathi.in](https://khelsathi.in/)) is the department's official portal **\[V\]**:
  - It handles player registration, hostel and college applications, facility booking and a sports calendar, with status tracking.
  - "Athlete Registration for Training" is live; coach registration is marked "Coming Soon".
  - The platform imports Khel Sathi registrations and admissions instead of duplicating its public-facing forms. Khel Sathi's data model, APIs and technical owner are still to be confirmed **\[C\]**.
- **Khelo India App.** Only 171 coaches and 4,260 players from UP are registered, and a project management unit has been proposed ([performance budget](https://khelsathi.in/uploads/notices/180801_%E0%A4%95%E0%A4%BE%E0%A4%B0%E0%A5%8D%E0%A4%AF%E0%A4%AA%E0%A5%82%E0%A4%B0%E0%A5%8D%E0%A4%A4%E0%A4%BF%20%E0%A4%A6%E0%A4%BF%E0%A4%97%E0%A5%8D%E0%A4%A6%E0%A4%B0%E0%A5%8D%E0%A4%B6%E0%A4%BF%E0%A4%95%E0%A4%BE%202026-27.pdf)) **\[V\]**. Even a free national app has low uptake, so getting people to use the platform matters more than adding features.
- **No state athlete database exists.** CAG found none at the Directorate (Section 2) **\[V\]**. No status has been published for the repository and performance management system that the 2023 policy promised **\[C\]**.

### 3.8 Budget and scale

| Sports Department budget (Grant 22) | ₹ crore |
| --- | --- |
| 2024-25 actual | 679.06 |
| 2025-26 budget estimate | 931.93 |
| 2025-26 revised estimate | 804.74 |
| 2026-27 budget estimate | 1,028.85 (414.32 revenue, 614.52 capital) |

Source: [budget book 2026-27](https://khelsathi.in/uploads/notices/153604_Budget%202026-27.pdf) **\[V\]**. The hostel programme alone costs about ₹12.9 crore a year (890 seats × ₹1,44,625; derived). Section 31 compares the platform's running cost with these figures.

| Population the platform serves | Estimate | Basis |
| --- | --- | --- |
| Residential athletes | About 2,100 | 890 hostel seats plus about 1,200 sports college seats **\[V\]** |
| Athletes coached regularly at stadiums and Khelo India Centres | 8,000 to 12,000 | About 520 departmental coaches, each with up to 20 trainees (the policy limit) **\[A\]** |
| Competition participants each year | About 95,000 | 814 department competitions in 2025-26 **\[V\]** |
| Coaches | About 520 departmental coaches, plus Khelo India Centre and college coaches | 2023 deployment figures **\[V\]** |
| District and regional officers | About 100 | Filled posts in 2025-26 **\[V\]** |
| Institutions | About 230 now; about 1,000 once block stadiums open | Stadiums, hostels, colleges and Khelo India Centres **\[V\]**; block stadiums **\[A\]** |

The design ceiling in the non-functional requirements (Section 12) is 200,000 athletes, 5,000 coaches and 1,000 institutions. That covers this population, with room for block stadiums and athletes who only appear at competitions.

### 3.9 Programme context: AI Kaushal Hackathon 2026

- **Organisers and partners.** InMobi runs the hackathon with UP's Department of IT and Electronics. IIIT Lucknow is the academic partner and OpenAI the technology partner. This problem statement is one of three Youth Affairs and Sports use cases among 17 ([InMobi](https://www.inmobi.com/ai-kaushal), [Tribune](https://www.tribuneindia.com/news/business/inmobi-uttar-pradesh-government-launch-ai-kaushal-hackathon-2026-registrations-open-until-november-20/)) **\[V\]**.
- **Format.** Shortlisted teams build for 24 hours at IIIT Lucknow on 8 and 9 December 2026. Each team submits a working MVP, a 3 to 5 minute video and slides. Prizes include possible deployment in a UP department **\[V\]**.
- **Judging.** The final criteria are working completeness, architecture, differentiation, outcome against the use case, path to production and responsible AI **\[V\]**. The table shows where this PRD answers each one.

| Criterion | Where this PRD answers it |
| --- | --- |
| Working completeness | 24-hour demo slice and demo script (Appendix C); MVP scope (Section 29) |
| Architecture | Sections 16, 18 and 19 |
| Differentiation | Context-adjusted analytics (Section 15); on-device video measurement (Section 14); options analysis (Section 8) |
| Outcome against the use case | Requirements traced to the problem statement (Section 11); success metrics (Section 30) |
| Path to production | Deployment, rollout, roadmap and cost (Sections 23, 24, 28 and 31) |
| Responsible AI | Model governance (Section 14); privacy, safeguarding and compliance (Section 21) |

### 3.10 What this means for the product

1. **Serve the institutions that exist.** Build for hostels, sports colleges and stadium coaching first. Most Centres of Excellence are still planned.
2. **Design for part-time coaches.** Use their own phones and keep daily entry under two minutes. Give them evidence that helps their trainees and their own development.
3. **Size alerts to the officer cadre.** Alerts go first to coaches and institution heads. The roughly 100 district and regional officers see escalations and summaries, not raw alerts.
4. **Reuse the tests already run.** Trial and school tests become the state battery, and trial score sheets become baselines.
5. **Put the policy's selection safeguards into software.** Masked comparisons, panel conflict rules and audit trails make selection fairer and easier to defend.
6. **Integrate, don't duplicate.** Khel Sathi handles registrations and applications, and results flow on to the national systems, so coaches enter data only once.
7. **Partner with the sports university** for coach training, norm validation and research ethics.
8. **Present the platform as the delivery of section 5.3.** It fulfils a policy commitment the state has already made; it is not a new demand on the budget.

### 3.11 Conflicts and items to confirm

- Sports college capacity: 1,195 seats in the performance budget, against 1,225 sanctioned seats in the CAG report **\[C\]**.
- Khelo India accredited academies in UP: 13 or 14 entries, depending on the list **\[C\]**.
- Sports Development Fund corpus: ₹10 crore in the notified policy, against ₹100 crore in the [Invest UP summary](https://invest.up.gov.in/sports-policy-2023/) **\[C\]**.
- The current number of part-time coaches; the latest official figure is from 2023 **\[C\]**.
- Whether the State Sports Authority has been set up, and whether the policy's repository and performance management system have been tendered or built **\[C\]**.
- Seats in the two new colleges, and how many block stadiums are complete **\[C\]**.
- Khel Sathi's data model, APIs and technical owner **\[C\]**.

## 4. National Context, Regulation and Existing Solutions

The state platform sits inside a fast-moving national programme. In July 2026 the Union Cabinet approved a revamped Khelo India scheme that includes a "unified digital sports platform". Separately, the Khelo India Mission plans Khel Setu to connect the national systems. This section maps four things:

- those national programmes;
- the rules that govern athlete data;
- the products already on the market;
- the research that the analytics must respect.

### 4.1 National programmes and systems

| Programme or system | What it is | What it means for UP's platform |
| --- | --- | --- |
| Khelo India scheme, 2021-22 to 2025-26 | Five components, including competitions and talent development, and centres and academies. Khelo India Athletes received a ₹10,000 monthly out-of-pocket allowance. The outlay is given as ₹3,165.50 crore ([PIB 2022](https://www.pib.gov.in/PressReleasePage.aspx?PRID=1794863)) or ₹3,790.50 crore ([PIB 2026](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2293849)) **\[V\]** | Funds centres and coaches in UP |
| Revamped Khelo India (approved 31 July 2026) | ₹36,441 crore for 2026-27 to 2030-31, combined with enhanced assistance to national federations. It adds feeder schools and an "Emerging Khelo India Athlete" tier about ten times larger than the current one. It also creates a talent-identification framework with scouts and high-performance directors, a National Coach Accreditation Board, and a "unified digital sports platform" covering athlete databases, competitions, talent assessments and funding ([PIB](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2292439)) **\[V\]** | The national platform's data standards will shape ours. The state platform should feed it, not compete with it |
| Khelo India Mission (Budget 2026-27) | Five pillars: tiered training centres, coach development, sports science and technology, leagues, and infrastructure ([PIB](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2221706)) **\[V\]** | Coach development and sports technology are national priorities, which strengthens the case for funding |
| KIRTI (national talent identification) | Talent assessment for ages 9 to 18, launched on 12 March 2024. By August 2026 there were 174 Talent Assessment Centres and 1,87,921 completed assessments. The government says AI-based analytics "predict the sporting acumen", but has published no technical detail or outcomes ([PIB launch](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2013801), [PIB 2026](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2293849)) **\[V\]** | Import KIRTI IDs and results where agreements allow, but do not treat its predictions as validated |
| NSRS (National Sports Repository System) | Issues a Khelo India ID through DigiLocker with Aadhaar consent. Requires parental consent for minors, and allows sharing with NADA, SGFI, AIU, host states and state sports departments ([NSRS policy](https://nsrs.kheloindia.gov.in/policy/policy.html)) **\[V\]** | Map NSRS IDs onto the State Athlete ID (Section 16). NSRS terms already allow sharing with state sports departments |
| Khelo India Athlete Management System | For NSRS athletes mapped to an SAI centre. Records daily wellness, training plans and intensity, session RPE (rating of perceived exertion), meal plans and lab reports. Coach and sports-science logins are "upcoming" ([AMS support](https://ams.kheloindia.gov.in/ams-support)) **\[V\]** | It records the same measures as our TRN module, so align definitions such as session RPE and wellness items. UP athletes at SAI centres stay in this system; the state platform covers state institutions |
| Khel Setu | A planned platform connecting NSRS, the Athlete Management System, a Game Management System and federation systems. It will be governed by the Ministry and SAI and will start as a pilot in selected states ([Khelo India](https://www.kheloindia.gov.in/about/khelo-india-mission/sports-technology)) **\[V\]** | UP could volunteer as a pilot state **\[A\]**. Building on open standards keeps the integration cheap |
| TOPS and Mission Olympic Cell | Elite support: ₹50,000 a month for core athletes and ₹25,000 for development athletes. The cell sets targets, monitors performance and approves budgets ([PIB 2026](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2293849), [PIB 2025](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2090986)) **\[V\]** | Out of scope. Elite UP athletes are flagged for referral |
| National Sports Policy 2025 | Approved on 1 July 2025. It calls for using "AI and data analytics for performance tracking, research, and program implementation", a national monitoring framework with KPIs, and a model policy for states ([PM India](https://www.pmindia.gov.in/en/news_updates/cabinet-approves-national-sports-policy-2025/)) **\[V\]** | National policy backing for exactly this kind of platform |
| National Sports Governance Act 2025 | Sports bodies must protect vulnerable athletes from abuse by people in positions of trust. The Act requires a Safe Sports Policy for women and minor athletes, grievance mechanisms and athlete committees ([Bill as passed](https://prsindia.org/files/bills_acts/bills_parliament/2025/Bill_as_passed_by_LS_National_Sports_Governance_Bill.pdf)) **\[V\]** | Safeguarding features: a reporting channel, restricted welfare notes and an audit trail (Section 21) |
| Coach education | NSNIS Patiala runs a Diploma and an M.Sc. in Sports Coaching, PG diplomas in sports science and a Diploma in Sports Performance Analysis. There is no national coach licence yet; the new Accreditation Board is to standardise qualifications ([NSNIS](https://nsnis.org/academic-courses/?time=week), [PIB](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2292439)) **\[V\]** | Record qualifications so they can be mapped to the future accreditation levels |

**Integration stance.** For state institutions, the state platform is where daily coaching records are kept; the national systems hold the national record. The platform exchanges identities and results with them (FR-INT-04) and aligns its definitions with theirs. A coach never enters the same data twice.

### 4.2 Regulation and public digital infrastructure

This table summarises the rules that shape the design. Section 21 sets out how the product complies.

| Instrument | Key obligations | Product response |
| --- | --- | --- |
| Digital Personal Data Protection Act 2023 and Rules 2025 | Rules notified 13 to 14 November 2025. Consent-manager rules apply from about November 2026 and most obligations from about 13 May 2027. Under-18s need verifiable parental consent (s.9(1)). Tracking or behavioural monitoring of children is barred (s.9(3)) unless an exemption applies. Notices must be itemised. Security safeguards must keep logs for one year. Breaches must be reported to the Data Protection Board within 72 hours, and grievances answered within 90 days ([Rules](https://www.meity.gov.in/static/uploads/2025/11/53450e6e5dc0bfa85ebd78686cadad39.pdf), [Act](https://www.meity.gov.in/static/uploads/2024/06/2bf1f0e9f04e6fb4f8fef35e82c42aa5.pdf)) **\[V\]** | Consent design, legal basis, retention and a breach process. Whether hostels count as "educational institutions" under the Fourth Schedule needs a legal opinion **\[C\]** (Section 21) |
| CERT-In Directions (28 April 2022) | Report cyber incidents within 6 hours, keep logs for 180 days within India, sync clocks to NIC or NPL time servers, and name a point of contact ([CERT-In](https://www.cert-in.org.in/PDF/CERT-In_Directions_70B_28.04.2022.pdf)) **\[V\]** | Logging, time sync and an incident runbook (Sections 21, 23) |
| MeitY cloud empanelment | Empanelled public, virtual-private and government community clouds, audited by STQC. Hosting, processing and backups stay in India. Procurement is through GeM or a bid ([MeitY](https://www.meity.gov.in/static/uploads/2026/07/c3cbbbbe793deb83de3b3d7151aa94c3.pdf)) **\[V\]** | Hosting options (Section 23) |
| GIGW 3.0 and IS 17802 | Central and state government websites and apps "must comply", with accessibility based on WCAG 2.1 and certification by STQC ([GIGW](https://guidelines.india.gov.in/scope-and-objective/)) **\[V\]**. The RPwD Amendment Rules 2023 require IS 17802 for ICT ([SCC Online](https://www.scconline.com/blog/post/2023/05/12/ministry-of-social-justice-and-empowerment-notified-rights-of-persons-with-disabilities-amendment-rules-2023-legal-news/)) **\[V\]** | Accessibility targets (Sections 12, 13) |
| India AI Governance Guidelines (November 2025) | Seven principles ("sutras"), including People First (meaningful human oversight), Fairness and Equity, and Understandable by Design. Children are named as a vulnerable group, and AI incident reporting and grievance redress are recommended ([PIB](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2186639), [guidelines](https://static.pib.gov.in/WriteReadData/specificdocs/documents/2026/feb/doc2026215790801.pdf)) **\[V\]** | A person signs off every consequential output, with model cards and an AI incident log (Sections 14, 21) |
| Aadhaar Act, section 7, and UIDAI guidance | States may require Aadhaar only for notified benefits paid from the state's Consolidated Fund. No child may be denied a benefit for lack of Aadhaar authentication ([UIDAI circular](https://uidai.gov.in/images/UIDAI_Circular_Guidelines_on_use_of_Aadhaar_section_7_of_the_Aadhaar_Act_2016_by_the_State_Governments_25Nov_19.pdf)) **\[V\]** | Aadhaar is never required to register or sign in. Offline verification is used only where a notified benefit needs it (Sections 20, 21) |

### 4.3 Existing solutions

No single product does the whole job:

- Commercial athlete management systems are strong on elite workflows.
- Video tools are strong on coaching feedback.
- Validated phone apps are strong on single measurements.
- Indian deployments are strong on registration and welfare.

None publishes outcomes for a state-wide youth system. The only offline, bilingual precedent is the 2019 Khelo India app, which covered school fitness tests rather than daily coaching. Every product below was checked on its own site or in its published evaluation in December 2026.

**Athlete management systems**

| Product | What it does | Pricing and hosting | Fit for UP |
| --- | --- | --- | --- |
| [Teamworks AMS](https://www.teamworks.com/ams) (formerly Smartabase) | No-code forms, workflows, dashboards and alerts; 100+ wearable integrations; an API. Used across Australia's high-performance network: [45 organisations and 32,000+ athletes](https://www.ausport.gov.au/ais/ams). Used by JSW's [Inspire Institute of Sport](https://teamworks.com/blog/powering-olympic-dreams-inspire-institute-of-sport-partners-with-teamworks/) since June 2025 **\[V\]** | Quote only; hosting region not stated | Strongest government precedent. Cost, Indian hosting, Hindi and offline use are not stated **\[C\]** |
| Kitman Labs iP | Medical records, training planning, and coaching and pathway management **\[V\]** | The "Coaching & Development" package lists at [US$100,000 for 12 months](https://aws.amazon.com/marketplace/pp/prodview-jq4kseixao3ci) on AWS Marketplace | Elite pricing; prohibitive per module at state scale |
| [Edge10 ARMS](https://www.edge10group.com/) | Medical records, physical testing and benchmarking, performance analytics **\[V\]** | Quote only | Closest functional match for testing; cost unknown |
| TeamBuildr | Strength programming, plus an add-on for wellness, readiness and load **\[V\]** | [US$900 to 2,800 a year](https://www.teambuildr.com/pricing) for 50 to 1,000 athletes; the add-on is US$500 a year | Cheap and transparent, but built for US college strength coaching, with no talent or coach analytics |
| AthleteMonitoring | Testing, load, readiness and health; multilingual interface **\[V\]** | Quote only; [servers in Canada, the EU and India](https://athletemonitoring.com/pricing/) | The only vendor found advertising Indian servers |
| [Catapult](https://www.catapult.com/) | GPS wearables and video; its athlete management system is no longer listed on its homepage **\[V\]** | Enterprise pricing on request | Hardware cost per athlete; built for team sports |

**Video and markerless capture**

| Product | What it does | Pricing | Fit for UP |
| --- | --- | --- | --- |
| Hudl | Game film and streaming **\[V\]** | [US$400 to 1,600 per team a year](https://www.hudl.com/pricing/club/basketball) (US club basketball) | Built for team-sport game film |
| OnForm | Capture at up to 240 fps, drawing tools, 2D skeleton tracking **\[V\]** | [US$199.99 to 599.99 per coach a year](https://www.onform.com/pricing) | Low-cost feedback tool, but held by each coach rather than by the institution |
| Dartfish | Tagging, live capture and motion analysis, with offline work and sync **\[V\]** | [€7 to 180 a month](https://www.dartfish.com/plans) | The only video tool found that advertises offline work |
| [Kinovea](https://www.kinovea.org/) | Free, open source (GPL-2.0) Windows software. Offers manual measurement, tracking and side-by-side comparison **\[V\]** | Free | Suits analysts at district centres and Centres of Excellence; all analysis is manual |
| OpenCap (Stanford) | Markerless 3D from two or more iPhones. Joint-angle error was 4.5° in [validation](https://pmc.ncbi.nlm.nih.gov/articles/PMC10586693). A [meta-analysis of 12 studies](https://www.termedia.pl/Can-OpenCap-deliver-valid-and-reliable-kinematic-data-for-motion-analysis-A-systematic-review-and-three-level-meta-analysis,78,56930,1,1.html) found a pooled error of 5.9°; none of the studies included children **\[V\]** | Free for academic research; code under Apache-2.0 | iOS only, cloud processing and academic-use terms. Suits biomechanics at Centres of Excellence in Release 3 |
| [Theia3D](https://www.theiamarkerless.com/) | Multi-camera markerless capture. Joint-centre error under 2.5 cm in a [30-adult study](https://europepmc.org/article/MED/34380101) **\[V\]** | Price not public | Lab-grade, with costly multi-camera hardware |

**Validated smartphone measurement**

| Tool or method | Evidence | Consequence for this PRD |
| --- | --- | --- |
| My Jump (jump height from flight time) | Agreement with a force plate: ICC 0.997, bias 1.1 ± 0.5 cm, in 20 adult men; the first author co-designed the app ([study](https://research.stmarys.ac.uk/id/eprint/1715/1/iPhone%20paper.pdf)). A [meta-analysis of 21 studies](https://pmc.ncbi.nlm.nih.gov/articles/PMC10656545) (839 people) found pooled reliability of 0.986; only one study involved children **\[V\]** | The flight-time method is the validated basis for FR-VID-02, but it must be re-validated in Indian children during the Phase 0 spike |
| MySprint | Split times agree with photocells at r = 0.989 to 0.999, but only in [12 elite sprinters](https://europepmc.org/article/MED/27806673) **\[V\]** | Not relied on; sprints are timed manually or with timing gates |
| Pose-based repetition counting | Only about 61% of repetitions detected, with an error of about 1.1 reps ([Oliosi 2026](https://europepmc.org/article/MED/41813421), 44 people). A diagonal view at 0.9 to 2 m worked best; push-ups filmed from the front at 3.6 m detected 20% **\[V\]** | A standard camera placement and coach confirmation are mandatory. The ≥ 95% target in FR-VID is a validation gate to pass, not an assumption |

**Indian examples**

| Example | What it does | Lesson |
| --- | --- | --- |
| Gujarat Khel Mahakumbh and district sports schools | [76 lakh registrations in 2026](https://www.newkerala.com/news/a/over-76-lakh-players-349-lakh-teams-register-461.htm). Top-8 finishers aged under 9 and under 11 in the 30 m, 50 m and standing broad jump go on to [district and state battery tests](https://anand.nic.in/?p=27504), then to sports-school admission. No conversion data is published **\[V\]** | A competition → battery → admission pipeline that UP can copy and measure |
| Haryana | An online cash-award portal that has paid 16,305 athletes ₹599.43 crore since 2014; unique athlete IDs proposed ([Tribune](https://www.tribuneindia.com/news/haryana/saini-rolls-out-scholarship-portal-for-sportspersons-reviews-infra-push)) **\[V\]** | Digitises welfare, not performance |
| Khelo India app (2019) | Eight child fitness tests entered by PE teachers, in Hindi and English, and it [works offline](https://www.orissapost.com/khelo-india-app-launched-by-pm-modi/) **\[V\]** | Precedent for offline, bilingual data entry |
| KhiladiPro | A phone-based "ability index" that runs offline on low-end Android; 20,000+ assessments reported, with no independent validation ([YourStory](https://yourstory.com/2025/10/khiladipro-bridging-india-youth-sports-gap-fitness-accessible-school-children)) | Pilot only after independent validation |
| Stupa Sports Analytics; SportVot | AI match analysis for table tennis ([used at an Indian team camp](https://www.mykhel.com/more-sports/paris-2024-stupa-s-tech-facilitates-indian-table-tennis-team-preparations-ahead-olympics-290021.html)); grassroots [streaming](https://inc42.com/startups/how-sportvot-is-taking-live-sports-streaming-to-grassroots/) **\[V\]** | Possible sport-specific or video-capture partners, not platforms |
| Gujarat sports genomics (August 2026) | Whole-genome sequencing, with plans for "genotype-based performance prediction" ([Tribune](https://www.tribuneindia.com/news/sports/reading-dna-finding-champions-gujarat-begins-genomic-talent-hunt/)) | Out of scope: ethically fraught for minors and not supported by predictive evidence |

### 4.4 Evidence the analytics must respect

| Topic | What the research shows | Design rule in this PRD |
| --- | --- | --- |
| Training load from session RPE | Session RPE tracks heart-rate-based load ([Foster 2001](https://europepmc.org/article/MED/11708692)). In youth football it correlated at r = 0.50 to 0.85 with heart-rate measures ([Impellizzeri 2004](https://europepmc.org/article/MED/15179175)). A review of 36 studies supports it ([Haddad 2017](https://europepmc.org/article/MED/29163016)) **\[V\]** | Load = session RPE × minutes (TRN, Section 15) |
| Wellness questionnaires | Across 56 studies, subjective wellness responded to load more sensitively than objective markers ([Saw 2016](https://europepmc.org/article/MED/26423706)) **\[V\]** | Five-item wellness check-ins at Centres of Excellence, compared only with the athlete's own baseline |
| Acute:chronic workload ratio (ACWR) | Nothing supports its use in load management ([Impellizzeri 2020](https://europepmc.org/article/MED/32502973)). Its correlations come from mathematical coupling ([Lolli 2019](https://bjsm.bmj.com/content/53/15/921); [Impellizzeri 2021](https://europepmc.org/article/MED/33332011)). An association with injury does not make it a predictor ([Bahr 2016](https://europepmc.org/article/MED/27095747)) **\[V\]** | No ACWR and no injury-risk scores. A large change against the athlete's own baseline prompts a check-in, nothing more |
| Relative age | Effects are consistent but small, and largest in boys aged 15 to 18 at representative level ([Cobley 2009](https://europepmc.org/article/MED/19290678)). No peer-reviewed Indian study was found **\[V\]** | The relative-age quarter appears on every talent view, and shortlist make-up is checked (FR-TAL-05) |
| Estimating maturity | The Mirwald offset has an error of about ±0.5 years, and its authors advise using categories ([Mirwald 2002](https://europepmc.org/article/MED/11932580)). It is biased in early and late maturers and works mainly for average-maturing boys aged 12 to 16 ([Malina & Kozieł 2014](https://europepmc.org/article/MED/24016098); [Kozieł & Malina 2018](https://europepmc.org/article/MED/28608181)). Bio-banding reduces maturity effects but does not remove them ([Malina 2019](https://europepmc.org/article/MED/31429034)) **\[V\]**. No validation in Indian children was found | Three categories with a caution note, only within the validated range (Section 15). Validate against measured growth in a pilot cohort before relying on it **\[C\]** |
| Predicting talent | No consistent predictors across 20 studies ([Johnston 2018](https://europepmc.org/article/MED/29082463)). 89.2% of international juniors did not reach senior international level, and 82.0% of international seniors had not been international juniors ([Güllich 2023](https://europepmc.org/article/MED/37022588)). Junior and senior performance correlate at r = 0.148 ([Barth 2024](https://europepmc.org/article/MED/37676619)) **\[V\]** | Talent signals are prompts for a person to review. They are shown with uncertainty, recalculated every test cycle and never used to drop an athlete |
| Judging coaches by outcomes | Value-added models "typically measure correlation, not causation", and teachers explain about 1 to 14% of score variance ([ASA 2014](https://www.amstat.org/asa/files/pdfs/POL-ASAVAM-Statement.pdf)). Year-to-year correlations are only 0.2 to 0.7 ([McCaffrey 2009](https://ideas.repec.org/a/tpr/edfpol/v4y2009i4p572-606.html)), and non-random assignment biases the estimates ([Rothstein 2010](https://www.nber.org/papers/w14442)). For high-performance coaches, structured athlete feedback is recommended over win–loss records ([Mallett & Côté 2006](https://portal.fis.tum.de/en/publications/beyond-winning-and-losing-guidelines-for-evaluating-high-performa/)) **\[V\]** | The Coach Development Index is descriptive in Release 1. It is private, shrunk towards the average, shown with uncertainty and never ranked (Section 15). Athlete feedback arrives in Release 2 (FR-COA-08) |
| Reference percentiles | LMS ([Cole & Green 1992](https://europepmc.org/article/MED/1518992)) and GAMLSS ([Rigby & Stasinopoulos 2005](https://ideas.repec.org/a/bla/jorssc/v54y2005i3p507-554.html)) are the standard methods. Eurofit norms used LMS on 2.78 million results ([Tomkinson 2018](https://europepmc.org/article/MED/29191931)). India's IAP 2015 growth charts used LMS on 33,148 upper- and middle-income children ([IAP](https://europepmc.org/article/MED/25638185)). The Fit India bands were set by an expert committee, and the method is not stated **\[V\]** | State norms are built with LMS or GAMLSS from state data (Section 15). Fit India bands sit alongside as the national reference. IAP charts give height and BMI context only, with their income skew noted |
| Comparing across events | World Athletics scoring tables need [written permission](https://worldathletics.org/terms-and-conditions), and its terms bar building databases or training AI on its material. [World Aquatics points](https://www.worldaquatics.com/swimming/points) are public: P = 1000 × (B/T)³. Weightlifting has a published cross-sex GAMLSS scale ([Huebner & Cole 2024](https://europepmc.org/article/MED/39497237)). [Glicko-2](http://www.glicko.net/glicko/glicko2.pdf) ratings carry a deviation and work best with 10 to 15 bouts per rating period **\[V\]** | Scoring tables are used only where licensed **\[C\]**; otherwise results are shown as percentiles within age and sex. Glicko-2 ratings show their interval when bouts are sparse (FR-CMP) |

### 4.5 What the PRD takes from this

1. **Build the core; borrow at the edges.** No product delivers the state-wide coaching loop in Hindi and offline, so the core is built (Section 8, option E). Kinovea and OpenCap can serve Centre of Excellence analysts later, and commercial products serve as design references.
2. **Measure only what is validated.** Video measurement is limited to jump height from flight time and repetition counting. Each must pass a validation gate in Indian children before use (Section 14).
3. **Respect the evidence.** No injury-risk scores, no talent verdicts and no coach rankings. Every number carries its uncertainty and context.
4. **Fit the national systems.** Use NSRS IDs, Khelo India definitions and Khel Setu standards.
5. **Treat compliance as a design input.** Parental consent, child-safe defaults, hosting in India, accessibility and human oversight are built in from Release 1 (Section 21).

## 5. Product Vision, Principles and Strategic Objectives

**Vision:** every athlete in a Uttar Pradesh state institution has a visible, fair and continuous development record, and coaches and officials act on it within days, not seasons.

**Tagline:** *हर खिलाड़ी की प्रगति दिखे, हर कोच को सहारा मिले* (Every athlete's progress visible, every coach supported).

**Positioning:** Khel Pragati is a coach-first development tool with a state-level intelligence layer on top. Coaches use it to run their squads. Officials use what that work produces to find talent, catch stalled progress early and target support.

### 5.1 Design principles

| # | Principle | What it means in practice |
| --- | --- | --- |
| 1 | **Coach first** | Daily entry takes under two minutes. Every entry gives something back at once, such as an athlete's new percentile or trend. |
| 2 | **Measure fairly** | Athletes and coaches are compared only after adjusting for age, sex, maturity, starting level, training time and facilities. Uncertainty is always shown. |
| 3 | **People decide** | Models flag and explain; people decide. Selection, retention and appraisal are never automated. |
| 4 | **Every number is traceable** | Each metric links to its raw entries, the protocol used, who entered it and the model version. |
| 5 | **Offline and Hindi by default** | Every coach workflow works without a connection. Hindi is the default language and English is one tap away. |
| 6 | **Privacy by design for minors** | Collect the minimum. Process video on the phone where possible. Record guardian consent before any data is collected. |
| 7 | **Close the loop** | An alert is finished only when someone has acted and the outcome is recorded. |
| 8 | **Replace, don't add** | Each new digital step retires a paper step, such as an attendance register or a monthly report format. |
| 9 | **Government-owned and open** | Open-source components, open standards, and code and data owned by the state, with no vendor lock-in. |
| 10 | **Build for the weakest institution** | Works with a low-cost Android phone, a tape measure and a stopwatch. Better equipment adds precision but is never required. |

### 5.2 Strategic objectives and key results

Targets marked *pilot* are measured at the end of the pilot (Month 9). Those marked *state* are measured after statewide rollout (Month 18). Baselines are captured in Phase 0 and the first pilot month.

| Objective | Key result | Target | When |
| --- | --- | --- | --- |
| O1. Make every athlete's development visible | Athletes in onboarded institutions with a State Athlete ID and a baseline assessment within 60 days | ≥ 95% | pilot |
|  | Athletes assessed at least once every 100 days | ≥ 90% | state |
| O2. Detect and act on stalled progress early | Median days from a stall alert to the first documented action | ≤ 7 days | pilot |
|  | Stalled athletes back on track within two assessment cycles | ≥ 60% (baseline set in pilot) | state |
| O3. Make talent identification fair and evidence-based | Hostel and CoE selection shortlists with a system evidence pack | 100% | state |
|  | Relative-age ratio among selected athletes (Q1 births ÷ Q4 births) | Falls each year towards 1.0 | state |
| O4. Target coaching support where it is needed | Coaches who receive a development review twice a year | 100% | state |
|  | Coaches assessed as needing support who receive a support action within 60 days | ≥ 80% | state |
|  | Coach usability score (SUS) | ≥ 75 | pilot |
| O5. Cut administrative burden | Time to produce an institution's monthly report | < 15 minutes | pilot |
|  | Paper registers retired at each pilot institution | ≥ 3 | pilot |
| O6. Run a trustworthy, secure platform | Critical or high security findings open at go-live | 0 | pilot |
|  | Monthly availability of web and API | ≥ 99.5% | state |

### 5.3 Non-goals

- **Not an automated selector or appraisal system.** It produces evidence for committees and reviewers.
- **Not an injury-prediction tool.** Current evidence does not support reliable prediction (Section 4). Load and wellness data only prompt a human check-in.
- **Not a surveillance tool.** No face recognition, no location tracking and no covert monitoring of athletes.
- **Not a replacement for SAI, Khelo India or federation systems.** It exchanges data with them where agreements allow.
- **Not an elite sports-science lab in Release 1.** Wearables, force plates and 3D motion capture come later, at Centres of Excellence only.

## 6. Stakeholders, Personas and User Analysis

Eight user groups use the platform directly. Coaches are the group whose adoption decides whether it works: they create almost all the data, but they have the least formal power over the programme.

### 6.1 Stakeholder map

&#91;embedded content: Placement is the product team's judgement from the roles below \[A\]\]

Read it by quadrant: the four groups at top right shape daily use and get co-design and monthly contact; the Secretariat and state IT can block approval without ever using the product, so they get briefings and an early architecture review; athletes and guardians are kept informed through Hindi notices and consent.

| Stakeholder | Role in the product | Engagement approach |
| --- | --- | --- |
| Directorate of Sports, Uttar Pradesh | Proposed product owner and data fiduciary **\[C\]**; sets policy, budgets and benchmarks | Steering committee every month; owns the release go/no-go |
| Sports Department (Secretariat) | Approves funding, government orders and procurement | Quarterly briefing; formal order mandating use |
| Regional and District Sports Officers | Supervise institutions; first escalation point for alerts | Co-design dashboards; district champions |
| Institution heads (hostel in-charges, sports college principals, CoE heads) | Run institutions; make retention and admission decisions | Pilot partners; monthly feedback sessions |
| Coaches (regular, contractual, part-time) | Create most of the data; main beneficiaries of the coaching tools | Co-design from week one; champion coaches in every district |
| Athletes and guardians | Data principals; receive feedback; give consent | Consent and notice in Hindi; athlete and parent view in Release 2 |
| State IT and hosting authorities **\[C\]** | Hosting, security audit and cloud approvals | Early architecture review in Phase 0 |
| SAI, Khelo India, federations and state associations | Partners for data exchange, benchmarks and selection | Data-sharing agreements from Release 3 |

### 6.2 Personas

The personas are composites built from the problem statement and the institutional structure **\[A\]**. Phase 0 interviews will validate and rename them.

**P1. Sunita, athletics coach at a residential sports hostel (contractual)**

- *Context:* coaches 24 sprinters and jumpers aged 14 to 18. Uses a mid-range Android phone, WhatsApp and YouTube daily. Types Hindi by voice. Never uses spreadsheets.
- *Goals:* show that her athletes improve, get them to state and national meets, keep her contract renewed.
- *Frustrations:* attendance registers and monthly reports; no timing gates; judged on medals; no sports scientist to ask.
- *Needs from the product:* attendance in seconds, a test-day tool, each athlete's trend at a glance, and a fair record of the progress her athletes make.

**P2. Ramesh, part-time wrestling coach at a district stadium (honorarium)**

- *Context:* 40 trainees of mixed ages with irregular attendance. Basic smartphone, weak network at the training hall, little English.
- *Goals:* keep trainees coming; send promising ones to hostel trials.
- *Frustrations:* no equipment, no recognition, no way to show a talented child to the district office.
- *Needs:* a very simple offline Hindi app, voice notes, and a one-tap way to nominate talent.

**P3. Imran, District Sports Officer**

- *Context:* oversees the district stadium, about ten coaches, events and schemes. Uses a laptop and a phone.
- *Goals:* smooth operations, good district results, reports on time.
- *Frustrations:* chasing coaches for reports; no view of daily coaching.
- *Needs:* a district dashboard, an alert queue with deadlines, automatic reports and a data-quality view.

**P4. Dr Anjali, Deputy Director at the Directorate**

- *Context:* responsible for hostel and Centre of Excellence performance and for selection policy.
- *Goals:* find talent for CoEs and state teams; show what hostels deliver; justify budgets.
- *Frustrations:* inconsistent data and anecdotal reporting.
- *Needs:* state dashboards, a talent pipeline, a coaching-development overview and exports for meetings and official replies.

**P5. Vivek, principal of a sports college**

- *Context:* residential school for student-athletes from Class 6 upward **\[C\]**; balances academics and sport; answers parents.
- *Goals:* fair annual retention reviews; better outcomes; fewer parent complaints.
- *Needs:* a review-board workflow with evidence, squad progress and monthly parent summaries.

**P6. Kavita, sports physiologist at a Centre of Excellence**

- *Context:* supports 60 elite juniors; collects wellness and load data; has a laptop and a tablet.
- *Needs:* detailed test, load and wellness analytics, raw exports, and medical notes kept separate from coach views.

**P7. Priya, 16, weightlifter in a sports hostel, and her father Shyam Lal, a farmer**

- *Context:* Priya shares a phone and wants to know how far she is from national standards. Her father uses WhatsApp and reads Hindi.
- *Needs:* Priya wants clear feedback on progress and next targets (Release 2). Her father wants a monthly Hindi summary and a clear consent process.

**P8. Selection committee member**

- *Context:* convened for a specific selection (hostel admission, CoE intake, state camp).
- *Needs:* time-limited access to a shortlist, side-by-side comparisons and evidence packs; decisions recorded with reasons.

### 6.3 User segments and expected scale

Numbers are planning assumptions **\[A\]** and will be replaced by the Directorate's records **\[C\]**.

| Segment | Planning estimate (statewide) | Primary device | Frequency | Primary surface |
| --- | --- | --- | --- | --- |
| Coaches | 600 to 1,000 | Android phone | Daily | Mobile app |
| Institution heads | 150 to 300 | Laptop and phone | Weekly | Web and mobile |
| District and Regional Sports Officers | About 75 districts and 18 divisions **\[C\]** | Laptop | Weekly | Web |
| Directorate officials | 20 to 40 | Desktop | Weekly to monthly | Web |
| Sports science and medical staff | 20 to 50 | Laptop and tablet | Daily at CoEs | Web and tablet |
| Athletes | About 5,000 in Phase 1, 25,000+ statewide | Own or shared phone | Weekly | Athlete view (Release 2) |
| Guardians | Same as athletes | Basic phone or WhatsApp | Monthly | SMS or WhatsApp summary |
| Selection committee members | Per selection | Laptop | Episodic | Web, time-limited access |

### 6.4 Inclusion constraints that shape the design

- **Literacy and language:** Hindi first, icons always paired with text, numeric keypads for results, voice notes in Release 2.
- **Gender and safeguarding:** many athletes are girls living away from home. Video capture follows a safeguarding policy, and access to video is restricted **\[C\]**.
- **Para-athletes:** classification fields from Release 1; adapted tests and norms in Release 2.
- **Older users:** large text, short flows and no hidden gestures.
- **Shared devices:** institution tablets support per-user PINs and fast user switching.

## 7. User Needs and Jobs-to-Be-Done

Sixteen jobs define the product. Five of them, all coach jobs plus the stall alert, must work well before any official-facing feature is worth building, because they produce the data everything else depends on.

### 7.1 Jobs, workarounds and success measures

Module codes refer to Section 9. Success measures become acceptance criteria in Sections 11 and 30.

| # | Who | Job: when… I want… so I can… | Today's workaround **\[A\]** | Success measure | Module |
| --- | --- | --- | --- | --- | --- |
| J1 | Coach | When a session starts, I want to mark attendance and log what we did in under a minute, so I can get back to coaching | Paper register | ≤ 60 s for a squad of 30 | TRN |
| J2 | Coach | When I run a test day, I want a standard protocol and fast entry with instant feedback, so I can see who improved without paperwork afterwards | Notebook, manual comparison | ≤ 10 s per result; results visible the same day | ASM |
| J3 | Coach | When an athlete plateaus, I want to know early and see what to work on, so I can change training before the season | Memory and intuition | Alert within 24 h of the assessment sync; focus areas listed | ANL, ALR |
| J4 | Coach | When my work is reviewed, I want my athletes' progress judged against fair expectations, so I am not penalised for beginners or poor facilities | Medal counts | ≥ 70% of coaches rate their review as fair | COA |
| J5 | Coach | When I spot a talented child, I want to nominate them with evidence, so the district considers them for trials | Phone call to the district office | Nomination in under 2 minutes; acknowledged within 14 days | TAL |
| J6 | Institution head | When the annual review comes, I want each athlete's progress, attendance and welfare history, so I can make and defend fair retention decisions | Medal list and coach opinion | Every review decision has an evidence pack and a recorded reason | TAL, DSH |
| J7 | Institution head | When the month ends, I want the monthly report generated for me, so it takes minutes, not days | Manual compilation | < 15 minutes including review | DSH |
| J8 | District officer | When I review my district each week, I want to see which institutions and athletes need attention, so I can prioritise visits and support | Phone calls, paper reports | Ranked attention list; overdue alerts visible | DSH, ALR |
| J9 | District officer | When data looks wrong, I want it flagged with evidence, so I can verify it before it reaches the state | None | Anomalies queued within 24 h; resolved within 7 days | ADM |
| J10 | Directorate | When planning budgets and coach postings, I want institutions compared fairly on outcomes against inputs, so resources go where they help most | Anecdote, medal tallies | Context-adjusted comparison available for every institution | DSH, COA |
| J11 | Directorate | When selecting for CoEs or state camps, I want a shortlist with evidence and uncertainty, adjusted for age and maturity, so we stop missing late developers and weaker districts | Medal lists, trials on the day | 100% of shortlists carry evidence packs | TAL |
| J12 | Directorate | When the government asks about outcomes, I want reliable statewide figures in minutes | Ad hoc compilation from districts | Standard figures available on demand with definitions | DSH |
| J13 | Sports scientist | When monitoring elite juniors, I want load, wellness and test data together, so I can adjust training and refer athletes early | Separate spreadsheets | One athlete view; weekly load summary | TRN, ANL |
| J14 | Athlete | When I train, I want to see my progress and my next target, so I stay motivated and know what to work on | Coach's verbal feedback | Athlete view used monthly by ≥ 60% of athletes (Release 2) | ATH |
| J15 | Guardian | When my child lives at a hostel, I want a simple monthly update on progress and attendance, so I know they are doing well | Phone calls to the child | Monthly Hindi summary delivered to ≥ 90% of consenting guardians | NAR, INT |
| J16 | Selection panel | When I sit on a panel, I want comparable evidence for every candidate, so our decision is fair and documented | Paper files | Side-by-side comparison; decision and reason logged | TAL |

### 7.2 Pains that cut across roles

- **Double entry.** The same attendance or result is written in a register, a report and a WhatsApp message. Requirement: enter once, reuse everywhere.
- **No feedback loop.** Data goes up and nothing comes back down. Requirement: every role gets something back from what it enters.
- **Unfair comparison.** Raw medals and raw times reward intake and facilities, not development. Requirement: compare after adjusting for context, and show uncertainty.
- **Late discovery.** Problems surface at the annual review. Requirement: detection within days, with an owner for every alert.
- **Fragile connectivity.** Requirement: no coach workflow may depend on a live connection.

### 7.3 Validating the jobs

Phase 0 confirms these jobs with three methods:

1. Contextual interviews and shadowing at six institutions: two hostels, one sports college, one Centre of Excellence and two district stadiums.
2. An importance and satisfaction survey of at least 100 coaches and 30 officials. Each job is scored 1 to 10, and opportunity = importance + max(importance − satisfaction, 0).
3. Collection of every register, form and report format in use, to drive the "replace, don't add" inventory in Section 24.

Jobs that score low on opportunity move out of the MVP.

## 8. Product Discovery and Capability Evaluation

Twenty-nine candidate capabilities were tested against the jobs in Section 7. Twelve make the MVP, twelve are staged into later releases, and five are rejected. Most of the AI value sits in fair comparison and early detection, which are statistical problems. Generative AI is useful but secondary.

### 8.1 Where the value is

1. **Earlier intervention.** Every athlete who stalls or drops out of a hostel or college is a sunk investment in diet, coaching and housing. Catching stalls within weeks protects that investment.
2. **Fairer selection.** Adjusting for age and maturity surfaces late developers and athletes from weaker districts, whom medal lists overlook.
3. **Targeted coaching support.** Context-adjusted outcomes show which coaches need help and which practices to spread.
4. **Less administration.** Automated registers and reports return hours each month to every institution.

### 8.2 Solution approaches considered

| Approach | Strengths | Weaknesses | Decision |
| --- | --- | --- | --- |
| A. Licence a commercial athlete management system | Mature features; fast start | Quote-only or elite pricing (one coaching module lists at US$100,000 a year); few vendors advertise Hindi, offline capture or hosting in India; lock-in | Rejected as the core; used as a design reference |
| B. Extend the department's Khel Sathi portal with performance forms | Cheap; familiar procurement | Built for citizen applications and bookings; the offline coach app, analytics and test workflows would still have to be built; a forms-first design risks repeating the failure of reporting portals | Rejected as the core; integrated as the source of registrations and admissions |
| C. Rely on national systems (NSRS, KIRTI and the Khelo India Athlete Management System) | No build cost | NSRS and KIRTI serve registration and talent entry; the Athlete Management System covers athletes mapped to SAI centres and lists coach logins as upcoming; roadmap outside state control | Integrate, don't depend: exchange IDs and results, and adopt Khel Setu standards as they are published |
| D. Offline survey tools (ODK or KoboToolbox) plus BI dashboards | Proven offline collection in Indian government programmes; very cheap | Poor longitudinal athlete experience; no computer vision; analytics bolted on | **Phase 0 stopgap** to collect baselines while the product is built |
| E. **Coach-first, open-source platform with a state analytics layer** | Fits the workflow; state owns code and data; low running cost; extensible | Larger initial effort; needs a disciplined product team | **Chosen** |

### 8.3 Capability evaluation

"AI needed" names the technique. Feasibility covers data availability, technical risk and operating burden. Verdicts: **MVP**, **R2** (Release 2), **R3** (Release 3) or **Rejected**.

| # | Capability | Problem solved and decision enabled | AI needed | Feasibility | Verdict |
| --- | --- | --- | --- | --- | --- |
| 1 | State Athlete ID and enrolment history | Longitudinal view; records survive transfers | No (fuzzy matching for duplicates) | High | MVP |
| 2 | Offline attendance and session log | J1; produces training exposure and load data | No | High | MVP |
| 3 | Standard test battery with guided protocols | Comparable results across coaches and years | No | High | MVP |
| 4 | Age-, sex- and maturity-adjusted percentiles and progress scores | Fair comparison; whether an athlete is on track | Statistical modelling | Medium to high (norms improve as data grows) | MVP |
| 5 | Stall, decline and absence detection, raised as cases | Early action with a named owner | Statistics and rules | High | MVP |
| 6 | Gap analysis against sport benchmarks, with focus areas | What to work on next | Rules and an expert knowledge base | Medium (experts must curate benchmarks) | MVP for priority sports |
| 7 | Data-quality and anomaly checks | Trustworthy data; catches entry errors and fabrication | Robust statistics | High | MVP |
| 8 | Auto-generated monthly reports in Hindi and English | J7, J12; retires paper formats | No | High | MVP |
| 9 | Role-based dashboards, institution to state | Visibility and prioritisation | No | High | MVP |
| 10 | Video-verified tests (jump height, repetition counts) | Objective measurement; verifies exceptional results | Computer vision (pose estimation) | Medium | MVP at pilot sites, two tests |
| 11 | Coach Development Index | Fair coach review; targets support | Hierarchical Bayesian model | Medium (needs two or more assessment cycles) | MVP descriptive v1; full model R2 |
| 12 | Talent signals and watchlist | Finds talent, including late developers | Statistical composite | Medium | MVP watchlist |
| 13 | Talent shortlists and evidence packs | J11, J16; documented selection | No | High | R2 |
| 14 | Competition results with cross-event normalisation | Uses results fairly across events and levels | Rating models | Medium | Manual entry MVP; ratings R2 |
| 15 | Digitising result sheets and registers | Removes bulk data entry | Vision-language model with human review | Medium | R2 |
| 16 | Hindi voice notes turned into logs | Adoption by coaches who rarely type | Speech recognition and LLM extraction | Medium | R2 pilot |
| 17 | Plain-language progress summaries | Readable insight for officials and guardians | LLM, grounded and checked | Medium (data residency) | R2 |
| 18 | Athlete and guardian view | J14, J15; consent management | No | High | R2 |
| 19 | Trials and admissions module | Baselines from day one; transparent merit lists | No | Medium | R2 |
| 20 | Video timing for sprints and shuttles | Removes hand-timing error | Computer vision | Medium | R2 |
| 21 | Natural-language questions over metrics | Ad hoc questions without an analyst | LLM over a governed metrics layer | Low to medium (accuracy risk) | R3 |
| 22 | Technique analysis for priority sports | Technical feedback on movement | Computer vision and biomechanics | Low to medium (needs sport scientists and validation) | R3, CoEs only |
| 23 | Wearables at Centres of Excellence | Elite load monitoring | No | Low (cost, upkeep) | R3, CoEs only |
| 24 | Integration with SAI, NSRS, KIRTI and DigiLocker | Portability; no duplicate entry | No | Depends on agreements | R3 |
| 25 | Injury-risk prediction | Promised early warning | ML | Low: evidence weak, false alarms likely | **Rejected**; CoE wellness check-ins prompt human review instead |
| 26 | Face-recognition attendance | Proxy attendance | Face recognition | Feasible, but high privacy risk for minors | **Rejected**; a 30-second roster tap is enough |
| 27 | Automated selection or retention decisions | Speed | ML | Legally and ethically unacceptable | **Rejected**; evidence packs support human panels |
| 28 | Coach league tables | Accountability | No | Noisy, unfair, invites gaming | **Rejected**; funnel plots with intervals instead |
| 29 | General chatbot for athletes | Engagement | LLM | Low value, safeguarding risk | **Rejected** |

### 8.4 Value and feasibility at a glance

&#91;embedded content: Feasibility from Section 8.3; value ratings are the product team's \[A\]\]

Read it from the shaded corner: eleven of the thirteen MVP capabilities sit in the high-value row, and every one of them has medium feasibility or better. Release 2 fills the medium-value band once data and review capacity exist; only Release 3 items and a rejected idea sit at low feasibility.

### 8.5 Discovery decisions that shape everything else

- **Measurement before modelling.** Standard protocols (capability 3) come before any model (capabilities 4, 11, 12). A model on inconsistent tests only automates noise.
- **Video measures; it does not judge.** Release 1 video answers "how high, how many, how fast". It does not score technique.
- **The coach index starts descriptive and private.** During the pilot it is visible to the coach and their district officer only. It is not used for appraisal until a governance committee approves the method (Section 21).
- **Generative AI waits for Release 2.** It depends on clean structured data and a cleared data-residency path. Neither exists on day one.

## 9. Proposed Solution

Khel Pragati is one platform with three surfaces: an offline Android app for coaches, a web console for officials, and an analytics engine. They share one loop: record, assess, analyse, act, review. Each turn of the loop leaves a trustworthy, comparable record of every athlete.

### 9.1 Product surfaces

| Surface | Main users | Purpose | Connectivity |
| --- | --- | --- | --- |
| Coach app (Android) | Coaches, test administrators, institution heads | Daily logs, test days, video-verified tests, athlete views, alerts | Works offline; syncs when a connection is available |
| Web console (responsive) | Institution heads, district and regional officers, the Directorate, sports scientists, selection panels, administrators | Dashboards, alerts and cases, talent, coach development, reports, administration | Online; light pages built for 4G |
| Analytics engine | None directly | Norms, progress scores, gaps, stall detection, talent signals, coach index, data-quality checks | Server side; runs after each sync and every night |
| Messaging | Coaches, officials, guardians | Alert notices, reminders, monthly summaries | Push notifications, SMS, WhatsApp (Release 2) |
| Athlete and guardian view (Release 2) | Athletes, guardians | Progress, next targets, consent | Mobile web |

### 9.2 The core loop

&#91;embedded content: Module codes as in Section 9.3\]

Read it clockwise from Record: what the coach records once flows through assessment and analysis into owned cases, and each case's outcome returns to the next turn as evidence of which interventions work.

### 9.3 Modules

| Code | Module | What it does | Release |
| --- | --- | --- | --- |
| REG | Registry and identity | Athletes, coaches, institutions, facilities, enrolments, guardian consent | MVP |
| TRN | Training log | Attendance, sessions, session load (session RPE × minutes), wellness at CoEs | MVP |
| ASM | Assessments | Test library, protocols, test-day mode, validation | MVP |
| VID | Video measurement | Guided capture, on-device pose estimation, jump height and repetition counts, coach review | MVP at pilot sites; more tests in R2 |
| CMP | Competitions | Calendar, results, verification, cross-event normalisation | Manual entry MVP; extraction and ratings R2 |
| ANL | Analytics engine | Norms, progress, gaps, stalls, talent signals, coach index, data quality | MVP; full models R2 |
| ALR | Alerts and cases | Rules, routing, deadlines, interventions, outcomes | MVP |
| TAL | Talent pipeline | Watchlist, nominations, shortlists, evidence packs, panel decisions | Watchlist MVP; shortlists R2 |
| COA | Coach development | Coach profile, development index, context, self-review, support plans | Descriptive v1 MVP; full model R2 |
| DSH | Dashboards and reports | Role home screens, drill-down, scheduled reports, exports | MVP |
| NAR | Narratives and assistant | Progress summaries (R2), questions in plain language (R3) | R2 and R3 |
| ATH | Athlete and guardian view | Progress, targets, consent, notices | R2 |
| ADM | Administration and governance | Users and roles, master data, configuration, audit, data quality, consent registry, grievances | MVP |
| INT | Integrations | SMS, push, WhatsApp, single sign-on, SAI and Khelo India systems, DigiLocker | SMS and push MVP; others R2 and R3 |

### 9.4 How the parts work together: one athlete's year

Asha is 15, a sprinter at a residential hostel. Her story shows every module in use; it is also the core of the demo script in Appendix C.

1. **Onboarding (REG).** The hostel's admission list is bulk-imported. Her guardian's consent is recorded on a Hindi form and confirmed by OTP. Asha receives a State Athlete ID and a QR card.
2. **Baseline (ASM, VID).** Week 1 is a test day. Her coach, Sunita, runs the standard battery, including a video-verified countermovement jump. The app shows Asha's age- and sex-adjusted percentiles straight away, offline, from cached norm tables.
3. **Daily work (TRN).** Attendance and session logs take Sunita about a minute a day.
4. **Detection (ANL, ALR).** At week 12, the second test day shows Asha's jump and sprint progress well below what is expected for her age and baseline. Her attendance is 92%, so the cause is not absence. A stall alert opens a case for Sunita, due in 7 days, escalating to the hostel in-charge if untouched.
5. **Diagnosis and action (ALR, ANL).** The case shows her power dropping while endurance rises. Her height rose 4 cm in 12 weeks, which suggests a growth spurt; temporary coordination dips are common then. The sprint knowledge base suggests focus areas. Sunita logs a change of training emphasis and books a re-test in 6 weeks.
6. **Outcome (ALR).** The re-test shows recovery. The case closes as "recovered", and the outcome feeds the record of which interventions work.
7. **Oversight (DSH).** The district officer sees that most open stall cases in the district were actioned on time. The monthly report generates itself.
8. **Talent (TAL).** At the quarterly review, Asha appears on the talent watchlist. She matures late, and her maturity-adjusted sprint percentile is high, even though she has no medals yet.
9. **Coach development (COA).** Sunita's squad progresses faster than expected for its age, baseline and facilities. Her development review records this, with its uncertainty range, as evidence of effective coaching.

### 9.5 Why this beats the alternatives

- **Coaches gain first.** Data is a by-product of tools that save coaches time, so it stays complete and honest.
- **Comparisons are fair.** Every comparison adjusts for age, sex, maturity, baseline, training time and facilities, and shows its uncertainty.
- **Measurement is affordable and objective.** A phone camera replaces equipment costing lakhs for key tests and verifies exceptional results.
- **The loop closes.** Alerts become owned cases, and their outcomes are measured.
- **Identity is portable.** One ID follows the athlete from district stadium to Centre of Excellence.
- **Minors' privacy is protected.** Video is analysed on the device, the minimum data is collected, and guardian consent is recorded.
- **The state owns it.** Open-source components and state-owned code keep the cost of ownership low and avoid lock-in.

## 10. User Journeys and Workflows

Nine workflows carry the product. Each lists its steps, time budget and edge cases. The alert workflow branches, so it is drawn; the others run in a straight line.

### 10.1 Coach daily loop (mobile, offline)

*Actor:* coach. *Time budget:* 60 seconds for a squad of 30.

1. Open the app. **Today** lists each squad's scheduled sessions, with a sync badge.
2. Tap a squad. The roster opens with everyone marked present (configurable per institution). Tap to mark someone absent; long-press to add a reason: sick, injured, competition, leave or unexplained.
3. Log the session: pick a template (for example "Speed: acceleration"), adjust the minutes, and set the squad's effort on the 0 to 10 scale with Hindi anchor words. Alternatively, pass the phone round so each athlete taps their own rating.
4. Save. The record is stored on the device and queued for sync. The screen shows weekly attendance and the load trend at once.
5. Optionally add a text note, or a voice note in Release 2.

*Edge cases:* no network (queued and synced later); duplicate session (warning before save); entries older than 7 days (need institution-head approval); athlete not on the roster (added as a guest and flagged); shared device (switch user with a PIN).

### 10.2 Test day (tablet or phone)

*Actors:* coach or test administrator, institution head. *Time budget:* at most 10 seconds of data entry per result.

1. **Plan.** Schedule the test day. The battery is chosen automatically from each athlete's age and sport. The app downloads protocols and the athlete list, and printable score sheets are available as a fallback.
2. **Set up.** A checklist covers equipment, surface, temperature and the standard warm-up.
3. **Run stations.** At each station, choose the test, scan the athlete's QR card or pick from the list, and enter the value on a numeric keypad, with the built-in stopwatch or by video. Every value is range-checked against plausibility limits and the athlete's own history. All attempts are stored and the protocol decides which counts.
4. **Review.** A summary grid highlights missing tests and values to confirm or retest.
5. **Submit.** The event locks. The coach sees percentiles and progress straight away, offline, from cached norms. Exceptional results are queued for district verification.

*Edge cases:* athlete absent or injured (reason recorded); retest allowed within 7 days; timing method recorded (hand or electronic) so it can be adjusted for; surface type recorded; paper mode, where results are transcribed later and a photo of the sheet is attached as evidence.

### 10.3 Video-verified jump test

1. Choose **Countermovement jump (video)**. The app checks that the camera can record at 120 frames per second or faster and shows a framing guide: phone on a tripod, side-on, feet in view.
2. The athlete performs three jumps. Each is recorded as a clip of about 4 seconds.
3. On the phone, the model finds the take-off and landing frames from foot keypoints and motion. Jump height is calculated from flight time *t* as *g* × *t*² ÷ 8.
4. The coach checks the two proposed frames, nudges them by single frames if needed, and confirms.
5. The result is saved with its method, frame rate and confidence. The clip stays on the device. It is uploaded only if the result is flagged for verification or sampled for quality checks, and it is deleted from the device 30 days after sync.

### 10.4 Competition results

1. **MVP:** after a competition, the institution head or coach selects it from the calendar (or creates it), then enters each athlete's event, performance, rank and medal.
2. A photo or PDF of the official result sheet is attached as evidence.
3. The district officer verifies the results; until then they show as "unverified" and carry less weight in analytics.
4. **Release 2:** the result sheet is uploaded, a vision-language model proposes rows, and each row is matched to an athlete by name, date of birth and institution. A reviewer confirms or corrects every row before it is accepted.

### 10.5 Alert to intervention

*Actors:* coach (owner of athlete alerts), institution head, district officer. *Time budget:* a new alert reaches its owner's inbox within 5 minutes of the analytics run.

&#91;embedded content: Rules from Section 11 (FR-ALR-02 to FR-ALR-06)\]

Read it from the analytics run: a repeat of a case that is already open is suppressed; anything else becomes a new case in its owner's inbox and moves through acknowledgement, a planned intervention and a follow-up test to a coded outcome. A case can be dismissed at any open stage, but only with a reason, and one that misses its deadline climbs one level within the hour.

*Edge cases:* a case cannot close as "recovered" without a follow-up result; snoozing needs a reason and lasts at most 30 days; escalation SMS are held during quiet hours (21:00 to 07:00), while in-app and push notices still arrive; owners rate each alert useful or not, and precision per alert type is reported monthly so noisy rules can be retuned.

### 10.6 Talent nomination and selection

1. **Signals.** A weekly run adds athletes to the watchlist, each with evidence and an uncertainty range. Coach nominations join the same list.
2. **District review.** Each month the district officer marks each entry *monitor*, *invite to trials* or *not now*, with a reason.
3. **Selection event (Release 2).** The Directorate defines a selection (for example CoE intake, sport and age band). The system builds the candidate pool from the criteria.
4. **Panel review.** Panel members get time-limited access. They compare candidates side by side and read evidence packs that show relative age and maturity alongside results.
5. **Decision.** Trial results are added, and the panel records each decision with a reason. Candidates are notified, and the full trail is kept for audit and appeal.

### 10.7 Coach development review (twice a year)

1. The engine computes each coach's development summary per sport: descriptive in the MVP, the full index from Release 2. Each summary has an uncertainty range and its context.
2. The coach sees their review first and has 7 days to add context, such as injuries, facility closures or squad changes.
3. The coach and district officer meet and agree a development plan: courses, mentoring, equipment or an assistant coach.
4. Support actions are tracked, and the next review compares against them.

*Rules:* summaries appear only above minimum data thresholds (Section 15); coaches never see each other's summaries; summaries are not used for appraisal during the pilot.

### 10.8 Onboarding a new institution

1. The Directorate's MIS cell creates the institution: location code, type, sports and facility inventory.
2. The institution head uploads rosters from Excel templates (athletes, guardians, squads, coaches) and receives a validation report listing duplicates and missing dates of birth. They fix the errors and import.
3. A consent drive sends guardians a Hindi notice. Consent is recorded on paper and confirmed by OTP.
4. The app is installed, coaches sign in by OTP, and squads are assigned.
5. Coaches attend a two-hour hands-on session, and a champion coach is named for the institution.
6. A baseline test day runs within 30 days.
7. The district officer signs the go-live checklist.

### 10.9 Annual retention review (Release 2)

1. Sixty days before the review, the institution head sees every athlete due, with progress, attendance, competition results, welfare flags and intervention history.
2. An athlete with an unresolved stall must have a support plan before the review, so no release comes as a surprise.
3. The review board records each decision (retain, probation or release) with a reason.
4. The board sees the decision mix by sex, age band and relative-age quarter before confirming, so skewed outcomes are visible.
5. Guardians are notified in Hindi, with the appeal route.

## 11. Functional Requirements

The specification holds 104 requirements across 14 modules: 72 Must (the MVP), 25 Should, 5 Could and 1 Won't, plus one privacy safeguard that becomes mandatory when narratives are switched on. Each requirement has an ID, a priority and a testable acceptance criterion. Roles and scopes are defined in Section 20, analytics methods in Section 15, and quality targets in Section 12.

### 11.0 Conventions

- "The system" means the coach app, web console and backend together, unless a surface is named.
- Every create, edit and delete is audited (FR-ADM-03) and works offline on the coach app unless marked *online only*.
- All user-facing text exists in Hindi and English. All dates are shown as DD-MM-YYYY in Indian Standard Time.
- "Within scope" means the records a user's role and assignment allow (Section 20).

### 11.1 REG: Registry and identity

| ID | Requirement | Priority | Acceptance criteria |
| --- | --- | --- | --- |
| FR-REG-01 | Maintain athlete records: name in Devanagari and Latin script, date of birth, sex, optional photo, contact, guardians (relationship, phone), home district (LGD code), para classification (optional), school and class (optional), external IDs (Khelo India, KIRTI, NSRS, APAAR; optional) | Must | A record cannot be saved without name, date of birth, sex, institution, consent status and, for minors, a guardian. Both scripts are searchable. |
| FR-REG-02 | Issue a unique, never-reused State Athlete ID with a check digit, and a printable bilingual QR card | Must | No duplicate IDs statewide. Scanning a QR card opens the athlete in under 1 s offline when the athlete is in the device's scope. |
| FR-REG-03 | Detect duplicates on create and import using transliteration-aware name matching, date of birth, guardian phone and district; require merge or override with a reason | Must | On 1,000 synthetic records with 5% seeded duplicates: recall ≥ 95%, precision ≥ 90%. |
| FR-REG-04 | Record enrolments linking athlete, institution, sport, squad and coach, with dates, residential flag and status (active, on leave, transferred, exited with reason). Transfers keep the full history | Must | At most one active primary enrolment per sport. History shows in date order. Exit needs a reason code. |
| FR-REG-05 | Maintain institutions: type (stadium, sports hostel, sports college, CoE, Khelo India Centre, other), LGD district and block codes, address, coordinates, sports, capacity and a facility inventory (type, count, condition, last inspected) | Must | The Facility Index (Section 15) is computed from the inventory and shown on the institution page. |
| FR-REG-06 | Maintain coaches: qualifications (for example an NIS diploma), certifications with dates, employment type (regular, contractual, part-time), sports, and dated assignments | Must | A coach can hold several squads. Assignment history is kept. |
| FR-REG-07 | Maintain squads: institution, sport, discipline group, age band, coaches, weekly timetable and athletes | Must | The timetable drives the coach's Today screen. Changes are effective-dated. |
| FR-REG-08 | Capture consent per athlete: notice version, purposes (development monitoring, video, sharing with SAI or federations, guardian messages), method (paper form plus guardian OTP, or digital OTP), timestamps and withdrawal | Must | Only registration data is collected until core consent, or another legal basis set by the Directorate **\[C\]**, is recorded. A withdrawal reaches devices at their next sync and blocks the affected capture. |
| FR-REG-09 | Bulk import athletes, guardians, coaches, squads, enrolments and historical results from Excel or CSV templates, or from Khel Sathi exports once the department confirms access, with a dry run and a row-level validation report | Must | 2,000 rows import in under 2 minutes. Errors give row, column and message in Hindi and English. No partial import without explicit confirmation. |
| FR-REG-10 | Let athletes and guardians request profile corrections, approved by the institution head | Should | Request, approval and change are all audited. |

### 11.2 TRN: Training log

| ID | Requirement | Priority | Acceptance criteria |
| --- | --- | --- | --- |
| FR-TRN-01 | Show each squad's scheduled sessions on a Today screen, with one-tap start; allow unscheduled sessions | Must | Today loads in under 1 s offline. |
| FR-TRN-02 | Take attendance from a default-present roster with statuses: present, absent, leave, sick, injured, competition, unexplained; support bulk actions | Must | Median time to record 3 absences in a 30-athlete squad ≤ 20 s in usability testing. |
| FR-TRN-03 | Log sessions: template from a sport library, type tags (technical, tactical, speed, strength, endurance, recovery, competition), planned and actual minutes, squad effort on the 0 to 10 scale, optional per-athlete effort in pass-around mode, notes. Session load = effort × minutes | Must | Load is computed and shown in a weekly chart. The scale shows Hindi anchor words. |
| FR-TRN-04 | Allow entries up to 7 days late; older entries need institution-head approval; every edit keeps before and after values | Must | An 8-day-old entry is blocked without approval. The edit history is visible. |
| FR-TRN-05 | Summarise attendance per athlete (4 weeks, season), squad and institution; detect absence streaks | Must | Streaks feed absence alerts (FR-ALR-01). |
| FR-TRN-06 | Record injuries and illness: date, body area, type, training impact (full, modified, none) and expected return. Detailed medical notes are visible to medical roles only | Must | Coaches see impact and return date but not medical notes. Injured periods are excluded from stall detection. |
| FR-TRN-07 | Collect wellness check-ins at CoEs: sleep, fatigue, soreness, stress and mood on 1 to 5 scales, entered by athletes. Red flags prompt a human check-in | Should | Check-in takes ≤ 30 s. The prompt text says "check in", never a diagnosis. |
| FR-TRN-08 | Turn Hindi or Hinglish voice notes into draft session logs (attendance count, content, injuries) for the coach to confirm | Should (R2) | ≥ 85% of fields correct on the validation set. Nothing is saved without confirmation. |
| FR-TRN-09 | Provide periodisation templates and compare planned with actual training | Could (R3) | Weekly planned and actual load shown side by side. |

### 11.3 ASM: Assessments

| ID | Requirement | Priority | Acceptance criteria |
| --- | --- | --- | --- |
| FR-ASM-01 | Maintain a versioned test library: code, Hindi and English names, quality measured, unit, direction (higher or lower is better), protocol text and demonstration media, equipment, attempts and scoring rule, plausibility range by age and sex, typical error, applicable ages and sports, allowed methods | Must | Editing a test creates a new version. Past results keep their version. |
| FR-ASM-02 | Define batteries: a state general battery built from the Directorate's hostel-trial tests and the Fit India school protocol (Section 3) **\[C\]** plus sport-specific batteries; select automatically by age and sport | Must | A U14 girl in hockey resolves to the configured battery. |
| FR-ASM-03 | Provide test-day mode: stations, QR scan, numeric keypad, built-in stopwatch with laps, all attempts, validation, absence and injury reasons, offline | Must | Median entry ≤ 10 s per result. Invalid values are blocked with a reason. A change of more than 3 typical errors from the last result needs a confirmation tap. |
| FR-ASM-04 | Record conditions per event: date and time, surface, indoor or outdoor, temperature (optional), administrator and timing method | Must | Analytics apply the configured hand-timing adjustment. |
| FR-ASM-05 | Provide printable bilingual score sheets with athlete QR codes; attach a photo of each completed sheet as evidence | Must | A sheet prints for any squad. Transcribed results link to the photo. |
| FR-ASM-06 | Give instant feedback after each entry: percentile for age and sex, change since the last test, and status against expected progress, computed on the device | Must | Feedback appears in under 1 s offline. |
| FR-ASM-07 | Hold exceptional results (above the 99th percentile, or past a configured record threshold) for evidence and district verification | Must | Unverified exceptional results are flagged and excluded from talent signals. |
| FR-ASM-08 | Schedule the core battery every 8 to 12 weeks (configurable); show due and overdue lists; remind coaches and institution heads | Must | Overdue athletes appear on the institution dashboard and raise an alert after 100 days. |
| FR-ASM-09 | Run trials: register prospects with minimal data and consent, test them, publish merit lists. Keep non-selected prospects' data for at most 12 months unless the guardian opts into a talent pool | Should (R2) | Prospect records are purged automatically when their retention ends. |

### 11.4 VID: Video measurement

| ID | Requirement | Priority | Acceptance criteria |
| --- | --- | --- | --- |
| FR-VID-01 | Guide capture: framing overlay per test, tripod guidance, frame-rate check (≥ 120 fps for jumps), exposure warning, maximum clip length | Must (pilot sites) | Unsupported cameras are refused with a plain explanation. |
| FR-VID-02 | Measure countermovement jump height on the device from flight time; show the proposed take-off and landing frames for confirmation; store method, frame rate, model version and confidence | Must (pilot sites) | Against a jump mat or force plate, on ≥ 100 jumps and ≥ 3 phone models: mean absolute error ≤ 2.0 cm, bias within ±1.0 cm, ICC ≥ 0.95. Targets are confirmed in the Phase 0 spike. |
| FR-VID-03 | Count repetitions for rep-based tests (push-ups and partial curl-ups in the Fit India protocol) **\[C\]** with a pose-based counter and form thresholds; the coach confirms the count | Must (pilot sites) | Exact count on ≥ 95% of ≥ 200 validation sets filmed with the standard camera placement (Section 14). Invalid reps are marked on the timeline. |
| FR-VID-04 | Protect video: analyse on the device; keep clips encrypted in the app's storage, never the gallery; upload only clips flagged for verification or sampled for quality checks, and only with video consent; delete from the device 30 days after sync; keep on the server for 12 months unless attached to a verified exceptional result or a dispute; log every access | Must | Withdrawing video consent blocks capture and deletes stored clips within 30 days. |
| FR-VID-05 | Time sprints and shuttles from video, with start and finish lines calibrated | Should (R2) | Mean absolute error ≤ 0.05 s against timing gates on the validation set. |
| FR-VID-06 | Review video on the web: skeleton overlay, frame stepping, two attempts or athletes side by side, drawn and written annotations, sharing within scope | Should (R2) | Frame stepping works on 240 fps clips without dropped frames. |
| FR-VID-07 | Compute technique metrics for priority sports (for example joint angles at a sprint start or javelin release), defined and validated by sport scientists | Could (R3) | Each metric is shipped only with a published validation result. |

### 11.5 CMP: Competitions

| ID | Requirement | Priority | Acceptance criteria |
| --- | --- | --- | --- |
| FR-CMP-01 | Keep a competition calendar: name, organiser, level (district, division, state, national, international), stream (school games, university, open), sport, age categories, dates and venue. Coaches may propose entries for approval | Must | Each result links to exactly one competition. |
| FR-CMP-02 | Enter results per athlete: event, round, performance with unit, rank, medal, field size, wind reading where relevant, evidence file, verification status | Must | A result without evidence is stored as unverified. |
| FR-CMP-03 | Verify results at the district office (state level and above at the Directorate), singly or in bulk from one result sheet | Must | Unverified results carry reduced weight in analytics (Section 15). |
| FR-CMP-04 | Record head-to-head bouts and matches for combat and racket sports: opponent (linked or free text), score, outcome | Must | Bout history shows on the athlete profile. |
| FR-CMP-05 | Extract results from uploaded sheets with a vision-language model; match rows to athletes; a reviewer confirms every row | Should (R2) | ≥ 95% field accuracy on printed sheets in the validation set. 100% of rows confirmed by a person before acceptance. |
| FR-CMP-06 | Normalise results across events: licensed scoring tables where available **\[C\]**, otherwise percentile within age category and sex; Glicko-2 ratings for head-to-head sports | Should (R2) | Every normalised value links to its method and table version. |
| FR-CMP-07 | Import results from federation, KIRTI or SAI feeds where agreements exist | Could (R3) | Imported results are tagged with source and verified status. |

### 11.6 ANL: Analytics engine

Methods are specified in Section 15. These requirements fix the behaviour.

| ID | Requirement | Priority | Acceptance criteria |
| --- | --- | --- | --- |
| FR-ANL-01 | Maintain versioned norm tables (LMS parameters by age and sex for each test); ship them to devices; compute a percentile and z-score for every result | Must | Device and server agree to within 0.1 percentile point on 10,000 test cases. |
| FR-ANL-02 | Compute a conditional progress score per athlete and test between consecutive assessments, and a weighted composite across the sport's goal tests; classify status as On track, Watch, Stalled, Declining or Insufficient data | Must | Classification follows the rules in Section 15.4 exactly (unit-tested). |
| FR-ANL-03 | Analyse gaps to benchmarks: current value against the next-level benchmark for age category and sex, projected time to reach it, and focus areas from the knowledge base | Must | Every focus area names the gap metrics that triggered it. |
| FR-ANL-04 | Estimate maturity (maturity offset) when height, sitting height and weight exist; compute maturity-adjusted percentiles and the relative-age quarter against the selection cut-off | Must | Estimates show their error range and a caution note. Hidden for athletes outside the equations' validated age range. |
| FR-ANL-05 | Run data-quality checks on every sync and nightly: plausibility, outliers against personal history, digit preference, duplicates, identical-value patterns, late entries; compute an Institution Data Quality Score | Must | Issues appear within 24 h. The score is visible on dashboards. |
| FR-ANL-06 | Compute talent signals weekly from maturity-adjusted percentiles, progress rate and verified competition performance, with an uncertainty range and component breakdown | Must | Unverified exceptional results never contribute. |
| FR-ANL-07 | Compute a descriptive coach development summary quarterly: mean conditional progress of the coach's athletes with an 80% interval, retention, attendance and context (baseline mix, Facility Index) | Must | Shown only when minimum data thresholds (Section 15.6) are met. |
| FR-ANL-08 | Aggregate for institution, district, division and state: coverage, status mix, attendance, alert deadline performance, talent pipeline, relative-age distribution, data quality | Must | Aggregates reconcile with athlete-level data on every nightly run. |
| FR-ANL-09 | Store inputs, method and model version for every derived value; show "How was this calculated?" in plain language with the data points used | Must | Available on every score, status and index in the interface. |
| FR-ANL-10 | Recompute dependent values and alerts when a raw value is corrected; close alerts raised on wrong data with the reason "data corrected" | Must | Recompute completes within 15 minutes of the correction syncing. |
| FR-ANL-11 | Fit the hierarchical Coach Development Index and the growth-curve expected bands | Should (R2) | Passes the validation plan in Section 26. |
| FR-ANL-12 | Summarise intervention outcomes by type, sport and age ("what works"), descriptively and without causal claims | Should (R2) | Each table shows sample sizes and a caution note. |

### 11.7 ALR: Alerts and cases

| ID | Requirement | Priority | Acceptance criteria |
| --- | --- | --- | --- |
| FR-ALR-01 | Raise these alert types: stalled progress, declining performance, absence streak or attendance drop, assessment overdue, exceptional result awaiting verification, data-quality issue, emerging talent, weight or BMI-for-age concern, injury past its expected return. Each alert stores severity, rule or model version and an evidence snapshot | Must | Each type has a unit-tested trigger and a written definition visible to users. |
| FR-ALR-02 | Route alerts by type and scope: athlete alerts to the coach, with the institution head watching; institution alerts to the institution head; data and talent alerts to the district officer. Default deadlines: stall 7 days, absence 3, verification 7, data quality 7, talent 30 (configurable) | Must | A new alert reaches its owner's inbox within 5 minutes of the analytics run. |
| FR-ALR-03 | Run cases through New, Acknowledged, Action planned, Follow-up due, then Resolved (with an outcome code) or Dismissed (with a reason code). Escalate on a missed deadline: coach, institution head, district officer, then division or Directorate | Must | A missed deadline escalates within 1 hour and notifies both levels. |
| FR-ALR-04 | Record interventions: type (training change, technique work, load or recovery change, medical referral, counselling or welfare, nutrition referral, equipment, extra coaching, competition plan change, other), owner, due date, notes, and a scheduled follow-up assessment | Must | A case cannot be resolved as "recovered" without a follow-up result. |
| FR-ALR-05 | Keep one open case per athlete per alert type; suppress repeats while it is open; allow snoozing with a reason for up to 30 days | Must | No duplicate open cases in the nightly integrity check. |
| FR-ALR-06 | Notify in the app and by push; send SMS for escalations; offer a daily digest; observe quiet hours with no SMS between 21:00 and 07:00 | Must | Notification settings are per user. Quiet hours are enforced server-side. |
| FR-ALR-07 | Let owners rate each alert useful or not useful, with a reason; track precision per alert type | Must | Precision per type appears on the admin dashboard monthly. |
| FR-ALR-08 | Let Directorate administrators change thresholds, with a change log and a simulation of how many alerts the change would have produced last quarter | Should | The simulation runs in under 2 minutes for the state. |

### 11.8 TAL: Talent pipeline

| ID | Requirement | Priority | Acceptance criteria |
| --- | --- | --- | --- |
| FR-TAL-01 | Show a watchlist of athletes with talent signals, filterable by sport, age, sex, district, institution and signal strength; each entry shows components, uncertainty, relative-age quarter, maturity status and verification state | Must | Every entry opens an evidence view with the underlying results. |
| FR-TAL-02 | Let coaches nominate athletes in their scope, with a reason and evidence; the district officer acknowledges within 14 days | Must | Unacknowledged nominations escalate after 14 days. |
| FR-TAL-03 | Record review actions: monitor, invite to trials or not now, each with a reason | Must | The full action history is kept per athlete. |
| FR-TAL-04 | Run selection events: criteria, candidate pool, panel members with time-limited access, side-by-side comparison of 2 to 6 athletes with names masked by default, a panel check that excludes hostel and college staff (both required by the 2023 Sports Policy), bilingual evidence-pack PDFs, trial results, decisions with reasons, notifications | Should (R2) | Panel access expires automatically. Every decision has a reason and an audit entry. |
| FR-TAL-05 | Show the make-up of watchlists and shortlists by sex, district, relative-age quarter and maturity status against the eligible pool | Should (R2) | Shown on every shortlist before decisions are confirmed. |

### 11.9 COA: Coach development

| ID | Requirement | Priority | Acceptance criteria |
| --- | --- | --- | --- |
| FR-COA-01 | Show a coach profile: qualifications, sports, squads, athlete count, session and attendance logging rates, test coverage | Must | Visible to the coach and to users above them in scope. |
| FR-COA-02 | Show the descriptive development summary (FR-ANL-07) with its uncertainty, context panel and methodology note, to the coach and to district, division and Directorate users | Must | Never visible to other coaches. Hidden below minimum data thresholds, with an explanation. |
| FR-COA-03 | Let coaches add context notes at any time, with a 7-day window before each review is shared upward | Must | Notes appear beside the summary in every view. |
| FR-COA-04 | Record development plans: agreed actions (course, mentoring, equipment, assistant coach), owners and due dates | Must | Overdue actions appear on the district dashboard. |
| FR-COA-05 | Show the Coach Development Index with funnel plots to district users and above; a coach sees their own position against an anonymous distribution | Should (R2) | Names of other coaches are never shown to a coach. |
| FR-COA-06 | Let coaches request equipment, an assistant or training, with justification, routed to the district officer | Should (R2) | Each request has a status and a decision with a reason. |
| FR-COA-07 | Publish public or peer-visible coach rankings | Won't | Not built. |
| FR-COA-08 | Run a short anonymous athlete feedback survey on coaching each term: fixed items, in Hindi or English, for athletes aged 12 and over. It has no free text; the app points instead to the safeguarding and grievance channel (Section 21) | Should (R2) | Results are shown to the coach and district users only as aggregates of at least 5 responses. No response can be traced to an athlete. |

### 11.10 DSH: Dashboards and reports

| ID | Requirement | Priority | Acceptance criteria |
| --- | --- | --- | --- |
| FR-DSH-01 | Provide role home screens for coach, institution head, district officer, division officer, Directorate and sports scientist, with content as specified in Section 13 | Must | Each role lands on its own home screen after sign-in. |
| FR-DSH-02 | Switch scope and drill down: state, division, district, institution, squad, athlete; breadcrumbs; every view has a shareable link | Must | A copied link opens the same view and filters for any user with that scope. |
| FR-DSH-03 | Show KPI tiles with a definition, period, comparison with the previous period and a data-freshness time | Must | Every tile's definition opens in one tap. |
| FR-DSH-04 | Generate standard reports: institution monthly report in the current format **\[C\]**, district monthly summary, state quarterly summary, athlete progress report (bilingual PDF) and coach review pack; schedule them and deliver by email or download | Must | An institution monthly report generates in under 60 s. |
| FR-DSH-05 | Export tables within scope to CSV or Excel and reports to PDF, watermarked with user and time; audit every export | Must | Exports never include records outside the user's scope (tested). |
| FR-DSH-06 | Provide a table view for every chart | Must | Every chart has a working "View as table" control. |
| FR-DSH-07 | Save views and filters per user | Should | Saved views survive sign-out. |
| FR-DSH-08 | Show district choropleth maps for coverage and status metrics, using official boundaries **\[C\]** | Should | Each map has a table equivalent and a legend with class breaks. |

### 11.11 NAR: Narratives and assistant

| ID | Requirement | Priority | Acceptance criteria |
| --- | --- | --- | --- |
| FR-NAR-01 | Generate an athlete progress summary of at most 120 words, in Hindi or English, from structured metrics only; label it as AI-drafted; the coach edits and approves before guardians see it | Should (R2) | An automated check confirms every number in the text matches its source value. Unmatched drafts are discarded. |
| FR-NAR-02 | Draft the narrative sections of institution and district monthly reports, with the same grounding check | Should (R2) | Same check as FR-NAR-01, and the reviewer approves before publishing. |
| FR-NAR-03 | Answer plain-language questions over the governed metrics layer, returning a chart or table with the definitions and filters used; refuse questions outside the user's scope | Could (R3) | ≥ 90% correct on a 200-question evaluation set. Every out-of-scope question is refused. |
| FR-NAR-04 | Send no direct identifiers to an external model endpoint unless the Directorate has approved its data-residency path; pseudonymise all inputs | Must (whenever NAR is enabled) | Payload inspection in testing finds no names, phone numbers or IDs. |

### 11.12 ATH: Athlete and guardian view

| ID | Requirement | Priority | Acceptance criteria |
| --- | --- | --- | --- |
| FR-ATH-01 | Show athletes their own progress, percentiles, next targets, upcoming tests and competitions and coach feedback, with no named comparisons with peers | Should (R2) | No other athlete's name appears anywhere in the view. |
| FR-ATH-02 | Give guardians a monthly summary by WhatsApp or SMS (with consent), a consent view with withdrawal, institution contact and grievance submission | Should (R2) | Withdrawal takes effect within 24 h and is confirmed by message. |
| FR-ATH-03 | Let CoE athletes submit wellness check-ins from their own devices | Should (R2) | Same 30-second target as FR-TRN-07. |

### 11.13 ADM: Administration and governance

| ID | Requirement | Priority | Acceptance criteria |
| --- | --- | --- | --- |
| FR-ADM-01 | Manage users, roles and scopes with position-based accounts (for example "District Sports Officer, Barabanki") so a transfer hands the position over cleanly; deactivate on exit | Must | Reassigning a position moves its open cases and scope in one action. |
| FR-ADM-02 | Manage versioned master data: sports, disciplines, events, age-category cut-off rules, tests, batteries, benchmarks, norm versions, session templates, intervention types, reason codes | Must | Every analytic result records the master-data versions it used. |
| FR-ADM-03 | Keep a tamper-evident (hash-chained) audit log of every create, edit, delete and export, and every view of sensitive records (medical notes, contacts, video), with actor, time and device | Must | A daily integrity check verifies the chain. Retention follows Section 21. |
| FR-ADM-04 | Provide a data-quality workbench: issue queue, verification tasks, institution scores and trends | Must | District officers can clear their queue without leaving the workbench. |
| FR-ADM-05 | Keep a consent registry and handle data-principal requests (access, correction, erasure, nomination) within statutory timelines **\[C\]** | Must | Each request is tracked to closure with a deadline countdown. |
| FR-ADM-06 | Configure alert thresholds, deadlines, assessment intervals, per-institution feature flags (for example video) and language defaults | Must | Every configuration change is logged with its author and reason. |
| FR-ADM-07 | Run grievance redressal for athletes, guardians and coaches (data errors, unfair decisions, privacy), with assignment, deadline and resolution | Must | Each grievance gets an acknowledgement number within 1 minute and a named handler. |
| FR-ADM-08 | Provide a demo and training environment with a synthetic data generator and one-click reset, visibly watermarked "DEMO" | Must | Reset restores the scripted demo state in under 5 minutes. |

### 11.14 INT: Integrations

| ID | Requirement | Priority | Acceptance criteria |
| --- | --- | --- | --- |
| FR-INT-01 | Send push notifications and DLT-registered SMS for alerts and sign-in OTPs | Must | ≥ 98% of OTPs delivered within 30 s in pilot districts. |
| FR-INT-02 | Send opt-in WhatsApp utility messages to guardians and coaches | Should (R2) | Only approved templates are sent. Opt-outs are honoured immediately. |
| FR-INT-03 | Support single sign-on for officials through a government identity provider **\[C\]** | Should (R2) | Officials sign in with existing government credentials. |
| FR-INT-04 | Exchange athlete IDs and results with SAI, Khelo India or KIRTI under agreement, and issue verified records through DigiLocker **\[C\]** | Could (R3) | Each exchange is consent-checked and logged. |
| FR-INT-05 | Expose every function the apps use through a documented REST API (OpenAPI 3.1) | Must | Published specification matches the running API in contract tests. |
| FR-INT-06 | Export all state data in open formats on demand, for portability and exit | Must | A full export completes within 24 h and restores into a clean instance. |

### 11.15 Module dependencies

Requirements must ship in dependency order:

1. **REG** comes first. Every other module needs identity, scope and consent.
2. **TRN and ASM** come next. They are the only sources of training exposure and measurements.
3. **ANL** needs ASM data plus the master data in ADM (norms, benchmarks).
4. **ALR, TAL and COA** consume ANL outputs, so their quality cannot exceed the data's.
5. **DSH** reads from everything above. **NAR** reads only from ANL and DSH outputs, never from raw records.
6. **VID** feeds ASM. It is optional per institution, so a site without it still runs the full loop.

## 12. Non-Functional Requirements

The binding constraints are offline operation on low-end Android phones, Hindi-first accessibility, and security fit for minors' data under Indian law. Each target below is measurable and has a named verification method. Regulatory detail is in Section 21.

**Reference test conditions.** *Low-end phone:* Android 9, 2 GB RAM, quad-core 1.8 GHz, 32 GB storage. *4G:* 10 Mbps, 50 ms round trip. *Poor link:* 100 kbps, 400 ms round trip, 2% packet loss.

| ID | Requirement | Target | Verification |
| --- | --- | --- | --- |
| NFR-PERF-01 | Web dashboard load time, district scope | p95 ≤ 2.5 s on 4G (state scope ≤ 4 s) | Synthetic load tests and Lighthouse in CI |
| NFR-PERF-02 | API latency at 1,000 concurrent users | p95 ≤ 400 ms reads, ≤ 800 ms writes | k6 load test before each release |
| NFR-PERF-03 | Coach app responsiveness on the low-end phone | Cold start ≤ 4 s; screen change ≤ 300 ms; local save ≤ 200 ms | Device lab tests |
| NFR-PERF-04 | Download size | Web first load ≤ 250 KB gzipped JS; app ≤ 40 MB, with the video model pack (≤ 15 MB) downloaded on demand | Build gate in CI |
| NFR-OFF-01 | Offline operation | Every coach workflow works offline for 30 days for up to 500 athletes and 1 year of history | Field test in airplane mode |
| NFR-OFF-02 | Sync on a poor link | A typical day's data (≤ 50 KB) syncs in ≤ 10 s; sync resumes after interruption; no loss on app kill or reboot | Chaos tests with network shaping |
| NFR-OFF-03 | Conflict safety | Measurements are append-only; edits create versions; no silent overwrites | Conflict test suite |
| NFR-AVL-01 | Availability of web and API | ≥ 99.5% a month, excluding announced maintenance (48 h notice, Sunday night window) | Uptime monitoring |
| NFR-AVL-02 | Recovery objectives | RPO ≤ 15 min; RTO ≤ 4 h; daily full backups plus continuous log archiving | Quarterly restore drill |
| NFR-AVL-03 | Disaster recovery | Copy in a second Indian region or data centre | DR drill twice a year |
| NFR-SCL-01 | Capacity without redesign | 200,000 athletes, 5,000 coaches, 1,000 institutions, 1,000 concurrent users, 50 million attendance rows; nightly analytics ≤ 2 h at that scale | Load test with synthetic data at 2× target |
| NFR-SEC-01 | Application security baseline | OWASP ASVS Level 2; no open critical or high findings at go-live | Audit by a CERT-In empanelled auditor **\[C\]** |
| NFR-SEC-02 | Encryption | TLS 1.2 or higher (1.3 preferred) in transit; AES-256 at rest for database, objects and backups; encrypted on-device database with keys in Android Keystore | Configuration review, penetration test |
| NFR-SEC-03 | Authentication strength | MFA for every official and admin role; web idle timeout 30 min; app re-locks after 15 min idle; OTP rate limits | Security test cases |
| NFR-SEC-04 | Secrets and privileges | Secrets in a vault; least-privilege service accounts; quarterly access review | Audit evidence |
| NFR-SEC-05 | Logging for incident response | Logs kept in India for ≥ 1 year (CERT-In requires 180 days); clocks synced to an Indian time source; incident reporting within CERT-In timelines (Section 21) | Log policy review |
| NFR-PRV-01 | Data residency and trackers | All personal data stored and processed in India; no third-party analytics or advertising SDKs in any app | Dependency scan, network inspection |
| NFR-PRV-02 | Children's data | No behavioural monitoring for purposes other than athlete development and welfare; no advertising; verifiable guardian consent | Privacy impact assessment each release |
| NFR-ACC-01 | Accessibility | WCAG 2.1 AA (GIGW 3.0); screen readers (TalkBack, NVDA) in Hindi and English; text resizes to 200%; touch targets ≥ 48 dp; text contrast ≥ 4.5:1 | Automated checks plus manual audit |
| NFR-ACC-02 | Outdoor legibility | High-contrast mode on mobile with contrast ≥ 7:1 | Field test in direct sunlight |
| NFR-L10N-01 | Localisation | 100% of strings in Hindi and English; Hindi default; Indian digit grouping; DD-MM-YYYY dates; native-speaker review; layout ready for right-to-left scripts if Urdu is added **\[C\]** | String coverage check, linguistic review |
| NFR-USE-01 | Usability | Coach SUS ≥ 75; ≥ 90% task success on the top five coach tasks after ≤ 30 minutes of training | Pilot usability study |
| NFR-CMP-01 | Compatibility | Android 9 and later, 2 GB RAM or more; latest two versions of Chrome, Edge, Firefox and Safari; widths 360 to 1,920 px | Device and browser matrix tests |
| NFR-MNT-01 | Code quality | ≥ 80% automated test coverage on domain and analytics code; static analysis gates; architecture decision records; all infrastructure as code | CI reports |
| NFR-MNT-02 | Release and compatibility | Web every 2 weeks; mobile monthly; critical fixes within 48 h; the previous app version keeps syncing for 90 days | Release log |
| NFR-INT-01 | Interoperability | OpenAPI 3.1; LGD codes for geography; ISO 8601 dates; published data dictionary; open export formats | Contract tests |
| NFR-OBS-01 | Observability | Central logs, metrics and traces; alerts on service objectives; error IDs shown to users; self-hosted crash reporting | Operations runbook review |
| NFR-DQ-01 | Data quality | Institution Data Quality Score ≥ 85 at pilot institutions by Month 3 | Data-quality dashboard |
| NFR-AI-01 | Model governance | Every model has a model card, version, validation report and monitoring; none goes live below its acceptance thresholds (Section 26); drift reviewed monthly | Model registry audit |
| NFR-AI-02 | Explainability | Every AI output shows its inputs and method in plain language | UI review against FR-ANL-09 |
| NFR-SUP-01 | Support | Hindi helpdesk by phone and WhatsApp, 09:00 to 18:00, Monday to Saturday. P1: respond ≤ 1 h, resolve ≤ 8 h. P2: ≤ 4 h and ≤ 2 days. P3: ≤ 1 day and ≤ 7 days | Helpdesk reports |
| NFR-CST-01 | Running cost | Infrastructure, messaging and AI ≤ ₹250 per active athlete per year at statewide scale **\[A\]** | Monthly cost report (Section 31) |

## 13. UX/UI, Information Architecture and Design System

The experience serves two postures: a coach standing on a ground with a phone in one hand, and an official at a desk deciding where support goes. Every screen answers one question. Status comes first, the evidence behind it second, and raw data third.

### 13.1 Experience principles

1. **One screen, one question.** The coach's Today screen answers "Who needs me now?" The district home screen answers "Where should I go this week?"
2. **Status before detail.** A plain-language status chip and one-line reason come first. Charts come second; raw values sit behind "View data".
3. **No number without context.** Every number shows its comparison (age norm, last result, target) and opens its definition.
4. **Uncertainty made simple.** Ranges are drawn as bars, and words such as *likely* and *unclear* replace bare decimals.
5. **Thumb-first mobile.** Primary actions sit in the lower 40% of the screen, with 48 dp targets, numeric keypads and no text under 14 sp.
6. **A calm interface.** One accent colour. Status colours are reserved for status. No decorative charts, gradients or glass effects.
7. **Hindi-first copy.** A Hindi UX writer writes Hindi strings directly; they are not literal translations of English jargon.
8. **Forgiving by default.** Every save can be undone for 10 seconds, drafts save themselves, and being offline never blocks input.

### 13.2 Information architecture

| Area | Web console (left navigation) | Coach app (bottom navigation) | Main roles |
| --- | --- | --- | --- |
| Home | Role home screen | **Today**: sessions, tasks, sync state | All |
| Alerts | Inbox with case detail | **Alerts**: own cases | Coach, institution head, district officer |
| Athletes and squads | Search, lists, profiles, squads | **Athletes**: squad lists and profiles | Coach and above |
| Assessments | Test events, schedule, results | **Tests**: test days, video tests | Coach, test administrator, institution head |
| Competitions | Calendar, results, verification | Under **More** | Institution head, district officer |
| Talent | Watchlist, nominations, selections | Nominate, under **More** | District officer, Directorate, panels |
| Coaches | Profiles, development reviews | Own review, under **More** | Coach (self), district officer and above |
| Institutions | Profiles, facilities | Not shown | Institution head and above |
| Reports | Report centre, schedules | Own institution's reports, under **More** | Institution head and above |
| Data quality | Workbench, verification queue | Not shown | District officer, MIS cell |
| Admin | Users, master data, configuration, audit, consent, grievances | Settings, switch user | MIS cell, administrators |

Global controls on the web: search by name or ID in either script, a scope switcher (State, Division, District, Institution), a language toggle, notifications and help. Users see only the areas their role allows.

### 13.3 Key screens

| Screen | Question it answers | Layout and key components | Key interactions |
| --- | --- | --- | --- |
| S1. Coach Today (mobile) | Who and what needs me now? | Sync banner; today's sessions as cards; task list (tests due, open cases, verifications); attendance streak alerts | Tap a session to take attendance; swipe a task to snooze with a reason |
| S2. Attendance and session (mobile) | Who is here and what did we do? | Roster grid with large toggles; reason sheet; session template picker; effort scale with Hindi anchors | Default-present; one tap per absence; save with undo |
| S3. Test-day station (tablet or phone) | What did each athlete score? | Station header with protocol card; athlete queue; numeric keypad; stopwatch; validation strip | Scan QR, enter value, confirm outlier, move to next athlete |
| S4. Video capture and confirm (mobile) | How high or how many, exactly? | Framing overlay; frame-rate badge; record button; frame scrubber with proposed take-off and landing | Nudge frames by one; confirm or retake |
| S5. Athlete profile (web and mobile) | Is this athlete on track, and why? | Header with status; percentile bars; trajectory with expected band; gaps and focus areas; competitions; training load; cases and notes | Change test; open "How was this calculated?"; open case; export PDF |
| S6. Alerts inbox and case (web and mobile) | What must I act on, and by when? | Prioritised list with deadline timers; case panel with evidence, suggested actions and history | Acknowledge, plan intervention, schedule follow-up, resolve or dismiss with a reason |
| S7. Institution home (web) | How are my squads doing? | KPI row; status mix per squad; attendance trend; test coverage; open cases; data-quality score; facility status | Drill into a squad; schedule a test day |
| S8. District and state home (web) | Where is attention needed? | KPI row; funnel plot of stalled rate against athlete numbers; trends; talent pipeline; relative-age distribution; deadline performance; optional map | Drill down; switch metric; export |
| S9. Talent watchlist and comparison (web) | Who should we look at, and how strong is the evidence? | Filterable list with signal and range; context badges for relative age and maturity; comparison of 2 to 6 athletes | Mark monitor, invite or not now; add to shortlist; export evidence pack |
| S10. Coach development review (web) | How is this coach's squad developing, given its context? | Summary with interval; context panel (baselines, facilities); athlete progress distribution; coach notes; plan | Add note; agree actions; schedule next review |
| S11. Report centre (web) | What do I need to send this month? | Report list by period and scope; preview; schedule settings | Generate, review, download or send |
| S12. Data-quality workbench (web) | Which records need checking? | Issue queue by severity; evidence; institution scores | Verify, correct, or ask the institution for a retest |

&#91;embedded content: Wireframe, not a visual design; names and numbers are illustrative\]

Read it left to right: the percentile bars say where Asha stands against her norms, the trajectory says whether she is moving as expected, and the gaps panel says why not. The low jump percentile, the stall at week 12 and the growth-spurt note tell one story without leaving the page.

&#91;embedded content: Wireframe, not a visual design; names and numbers are illustrative\]

Read it top to bottom as the coach does at 06:15: sync state first, then the day's sessions, then tasks ordered by deadline. The open case for Asha sits at the top of the list because its deadline is the nearest.

### 13.4 States and feedback

| State | Behaviour |
| --- | --- |
| Offline | Persistent banner such as "Offline: 12 changes will sync"; a sync icon on each record; input never blocked |
| Loading | Skeleton layouts within 200 ms; local saves update the screen immediately |
| Empty | Says why it is empty and offers the next action, for example "No assessments yet. Schedule a test day." |
| Insufficient data | Says what is missing, for example "Progress appears after 2 assessments (1 of 2 done)" |
| Error | Plain Hindi or English: what happened, what to do, an error ID and a retry |
| No permission | Names the role that has access and whom to contact |
| Session timeout | Unsaved input is kept and restored after sign-in |
| Validation | Inline beside the field, showing the acceptable range |

### 13.5 Design system: Khel UI

Tokens follow three layers: primitive values, semantic roles, then component tokens. Components use semantic tokens only, never raw values.

| Element | Specification |
| --- | --- |
| Typeface | Noto Sans for Latin and Noto Sans Devanagari for Hindi: one family across both scripts, variable weight, SIL Open Font Licence, self-hosted. The design-intelligence search suggested Fira, but Fira has no Devanagari, so it was rejected |
| Type scale | 12, 14, 16 (base), 18, 20, 24, 30 px; line height 1.5 for Latin and 1.6 to 1.7 for Devanagari paragraphs; weights 400, 500, 600, 700; tabular figures in tables and axes |
| Core colours | Primary navy #1E3A8A for actions and navigation; page #F8FAFC; cards #FFFFFF; borders #E2E8F0; text #0F172A and secondary text #475569; accent amber #B45309, used sparingly |
| Status colours | Good, warning, serious and critical are reserved for status and always paired with an icon and a label |
| Chart colours | A validated eight-hue categorical palette in fixed order (blue #257DE0, orange #F47230, aqua #00B894, yellow #F2A600, magenta #EE7FAC, green #008A17, violet #6A4CE2, red #EC4647); a single-hue blue sequential ramp; blue to red diverging with a grey midpoint. Scatter plots and maps use at most three hues |
| Spacing and grid | 4 px base unit (4, 8, 12, 16, 24, 32, 48). Web: 12 columns, 1,280 px content width for dashboards. Mobile: 4 columns, 16 px margins |
| Density | *Comfortable* (48 px rows) is the default on mobile; *compact* (36 px rows) for data tables on the web |
| Shape and depth | Radius 8 px for cards, 6 px for inputs, full for chips. Flat surfaces with 1 px borders; only dialogs and popovers cast shadows |
| Icons | Lucide line icons at 20 or 24 px, always labelled in navigation |
| Motion | 150 to 250 ms ease-out for state changes; nothing decorative; reduced-motion settings respected |
| Themes | Light by default. A tuned dark theme on the web for officials. An outdoor high-contrast mode on mobile, which matters more than dark mode for coaches |

**Component inventory:** app shell, scope switcher, global search, KPI tile, status chip, percentile bar, trajectory chart, funnel plot, interval (caterpillar) plot, data table (sorting, filters, column chooser, sticky header, virtual scrolling), filter bar, alert card, case timeline, evidence panel, numeric keypad, stopwatch, QR scanner, video capture overlay, frame scrubber, toast with undo, offline and sync banner, empty state, skeleton, dialog, drawer, tabs, breadcrumbs, definition tooltip, language toggle.

### 13.6 Data visualisation rules

- **Titles state the finding,** for example "Stalled athletes fell from 14% to 9% since July", not "Stalled athletes".
- **Percentile bars, not radar charts,** for athlete profiles. Radar charts distort area and make comparison hard.
- **Show uncertainty** as intervals and bands. Coach and institution comparisons never show a point estimate alone.
- **Funnel plots, not league tables,** for comparing institutions and coaches. Small units sit inside wide limits, so noise is not mistaken for performance.
- **One axis per chart.** Bars start at zero; time runs left to right.
- **Colour carries one meaning per chart.** Status colours never mark series. Legends plus direct labels, colour-blind-safe palettes, and texture for print and forced-colour modes.
- **Every chart offers** a definition, data freshness, a table view and an export. Marks are keyboard-focusable with tooltips. No critical number lives only in a chart.
- **Maps only for geographic questions,** always showing rates rather than counts, and always with a table.

### 13.7 Language and content

- **Voice:** plain, respectful and encouraging. Write "Asha's progress has slowed", never "Asha failed".
- **Draft status labels** for review by the Hindi UX writer: On track (सही राह पर), Watch (ध्यान दें), Stalled (प्रगति रुकी), Declining (गिरावट), Insufficient data (पर्याप्त डेटा नहीं).
- **Numbers** use international digits in both languages with Indian grouping (1,00,000) **\[A\]**.
- **Glossary:** a shared Hindi and English glossary fixes sport, data and statistical terms before translation starts.

### 13.8 Demo mode

The product ships demo-ready, because officials, evaluators and new users all learn it best from a story.

- **Synthetic dataset:** 6 districts in 3 divisions, 24 institutions, 1,200 athletes, 60 coaches and 18 months of history. Distributions are realistic, and every screen carries a "DEMO" watermark.
- **Scripted stories:** the stalled sprinter who recovers (Section 9.4); a late-maturing wrestler who emerges without medals; a coach in a poorly equipped district whose athletes progress faster than expected.
- **Persona switcher:** move between coach, institution head, district officer and Directorate views without signing out.
- **Presenter aids:** a guided tour with highlighted steps; presenter mode with larger text and hidden admin chrome; one-click reset (FR-ADM-08).
- **Offline demo:** the full stack runs on one laptop, with bundled sample videos for the jump test, for venues without internet.

## 14. AI and Machine Learning Architecture

Most of the intelligence in this product is statistics, not deep learning. Three families of models do the work:

1. **Context models** put every result in context: norms, expected progress, talent signals, and coach and facility adjustments. Section 15 defines the mathematics.
2. **On-device computer vision** turns phone video into verified measurements.
3. **Language and document AI** drafts readable summaries in Hindi and English, extracts results from sheets and, later, answers questions.

Every consequential output goes to a named person for a decision. No model acts on an athlete by itself.

### 14.1 Component inventory

| Component | Purpose | Method | Release | Who decides |
| --- | --- | --- | --- | --- |
| Norms and percentiles | Place a result among peers of the same age and sex | LMS or GAMLSS centile curves, refitted yearly | R1 | No decision (descriptive) |
| Progress status and stall detection | Flag athletes progressing more slowly than expected | Conditional change against expected growth, a reliable change index and a rule set | R1 | Coach, through a case (ALR) |
| Gap analysis and focus areas | Suggest what to work on | Rules that map gaps against sport benchmarks to a curated, versioned knowledge base | R1 | Coach chooses the actions |
| Talent signal | Prompt a review of athletes with an unusual level or rate of progress | Weighted composite with uncertainty, plus relative-age and maturity context | R1 | District officer, then the selection panel |
| Coach Development Index | Show coaching outcomes fairly | Descriptive summary in R1; hierarchical Bayesian model in R2 | R1, R2 | District officer, privately with the coach |
| Facility Index | Allow for facilities in comparisons | Weighted inventory score | R1 | No decision |
| Data-quality and anomaly checks | Catch impossible or unlikely entries | Range rules, plus robust outlier tests (median absolute deviation) against the athlete's history and the norm | R1 | Coach confirms or corrects |
| Duplicate athlete detection | Keep one record per athlete | Blocking on date of birth and district, then fuzzy matching of transliterated names, guardian phone and school | R1 | District officer merges |
| Video measurement | Jump height and repetition counts from phone video | MediaPipe Pose on the device, plus event detection | R1 (pilot sites) | Coach accepts or edits |
| Sprint timing from video | Time sprints and shuttles | Line-crossing detection on calibrated video | R2 | Coach accepts |
| Result-sheet extraction | Turn result sheets into results | OCR or a vision-language model, plus athlete matching | R2 | A reviewer confirms every row |
| Narrative drafts | Plain-language summaries | Templates in R1; LLM drafting in R2, grounded and checked | R1, R2 | Coach or officer approves |
| Plain-language questions | Ask questions of governed metrics | Text-to-query over the approved metric definitions | R3 | User reads the answer with its definitions |
| Technique metrics | Joint angles for priority sports at Centres of Excellence | Server-side pose (RTMPose or RTMW), validated metric by metric | R3 | Sport scientist |

### 14.2 Context models: data, quality targets and monitoring

| Model | Data | Quality targets | Monitoring |
| --- | --- | --- | --- |
| Norms | State test results by age band and sex. Norms stay provisional until a band holds at least 50 athletes | Calibration: in held-out data, the share of athletes below each centile is within ±3 points of that centile **\[A\]**. A statistician reviews worm plots | Medians compared year on year; annual refit; the norm version is stored with every percentile |
| Progress status | Pairs of assessments 8 to 12 weeks apart | Coaches rate at least 70% of stall alerts useful; at most 3 alerts per coach per week (Section 30) | Alert rates by coach, district and sport; reasons for overrides |
| Talent signal | The same data. There are no outcome labels for years, so predictive accuracy cannot be measured | Rank stability between test cycles (Spearman ≥ 0.6) **\[A\]**; watchlist make-up compared with the eligible pool by sex, district, relative-age quarter and maturity (FR-TAL-05) | Later state selections are compared retrospectively as a weak check, never reported as accuracy |
| Coach Development Index | Athletes with at least 2 assessments under the coach and at least 6 months' exposure, plus context covariates | R2 model: simulation recovers known coach effects; posterior predictive checks pass; year-to-year correlation is reported, not assumed | Always shown with uncertainty; categories only at posterior probability ≥ 0.9 and at least 8 athletes |
| Data-quality checks | Every entry | At least 30% of flags are confirmed as real errors **\[A\]**. A lower rate means thresholds are too tight, and coaches will start ignoring flags | Flag and confirmation rates by coach |
| Duplicate detection | The registry | Recall ≥ 95% and precision ≥ 90% on seeded synthetic data (FR-REG-03) | Rate of merges later reversed |

**Compute.** All context models run on the application's CPU workers. Nightly analytics for 200,000 athletes finish within 2 hours (Section 12). In R2, the Bayesian coach model is refitted weekly with PyMC on an 8-vCPU worker **\[A\]**. No GPU is needed.

### 14.3 On-device video measurement

The pipeline runs entirely on the phone:

1. **Guided capture** (FR-VID-01): a framing overlay, tripod guidance, a check for at least 120 fps, an exposure warning and a maximum clip length.
2. **Pose estimation** with MediaPipe Pose Landmarker, which tracks 33 body landmarks. The Lite model is the default, with the Full model on faster phones **\[A\]**.
3. **Event detection.** Take-off and landing come from the vertical motion of the ankle and heel landmarks. Repetitions come from joint-angle cycles (the elbow for push-ups, the trunk for partial curl-ups), with hysteresis and depth thresholds.
4. **Quality checks.** The app checks landmark visibility, dropped frames, camera movement and whether the athlete stays fully in frame. Poor quality produces a request to retake, never a number.
5. **Coach review.** The result appears with its confidence and the proposed frames, and the coach accepts it or edits it with a reason (FR-VID-02, FR-VID-03).
6. **Storage.** The result is saved with its method, frame rate, model version and confidence. The clip is handled under FR-VID-04.

**Why frame rate matters.** Jump height is h = g·t²/8, so one frame of timing error changes the height by about (g·t/4)·Δt. For a typical 0.5-second flight, that is about 2.0 cm per frame at 60 fps, 1.0 cm at 120 fps and 0.5 cm at 240 fps. Both take-off and landing add error, so 60 fps cannot meet the 2 cm target. The minimum is 120 fps, and 240 fps is preferred.

**Pose model choice**

| Model | Licence | Published accuracy | Runs on | Decision |
| --- | --- | --- | --- | --- |
| [MediaPipe Pose Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker) | Apache-2.0 | On Google's own test set: PCK@0.2 of 87.0 (Lite), 91.8 (Full) and 94.2 (Heavy). On a Pixel 3, Lite runs at 44 FPS on the CPU; Full runs at 18 FPS on the CPU and 40 on the GPU ([model card](https://storage.googleapis.com/mediapipe-assets/Model%20Card%20BlazePose%20GHUM%203D.pdf)) **\[V\]** | Android, iOS, web | **Chosen** for the device (R1) |
| MoveNet Lightning and Thunder | Apache-2.0 | 17 keypoints. Its [model card](https://storage.googleapis.com/movenet/MoveNet.SinglePose%20Model%20Card.pdf) reports lower accuracy on darker skin (Lightning: 60.5 against 74.4 mAP) **\[V\]** | TFLite | Fallback. The skin-tone gap is a warning for every model |
| [RTMPose and RTMW](https://github.com/open-mmlab/mmpose/tree/main/projects/rtmpose) (MMPose) | Apache-2.0 | COCO AP up to 76.5. RTMPose-s runs at 70+ FPS on a Snapdragon 865. RTMW tracks 133 whole-body keypoints **\[V\]** | ONNX, TensorRT | Server-side technique analysis (R3). MMPose's last release was in July 2024, so maintenance is a risk |
| Ultralytics YOLO11 and YOLO26 pose | AGPL-3.0 or a paid enterprise licence ([licence](https://www.ultralytics.com/license)) | mAP50-95 up to 71.6 **\[V\]** | ONNX, TensorRT | Rejected: AGPL would cover the whole hosted service |
| OpenPose; Meta Sapiens; VideoPose3D | Research-only or CC BY-NC | Not assessed | Not assessed | Rejected on licence |

Published benchmarks do not reflect Indian field conditions. The Phase 0 spike confirms the choice on local footage.

**Validation protocol (a gate before use at any site)**

- **Sample:** at least 100 children aged 10 to 17, of both sexes, filmed on at least 3 phone models at two or more venues (an indoor hall and an outdoor ground) **\[A\]**.
- **Reference:** a jump mat or force plate, at the sports university or the SAI centre in Lucknow **\[C\]**. For repetitions, two independent people count from the video.
- **Targets:**
  - Jump height: mean absolute error ≤ 2.0 cm, bias within ±1.0 cm and ICC ≥ 0.95 (FR-VID-02).
  - Repetitions: an exact count on ≥ 95% of at least 200 sets filmed with the standard placement (FR-VID-03). The standard placement is a diagonal view at 1 to 2 m, the best-performing set-up in [Oliosi 2026](https://europepmc.org/article/MED/41813421).
- **Fairness:** errors are reported by sex, age band and skin tone, using the Monk Skin Tone scale. No subgroup's mean absolute error may exceed the overall figure by more than 0.5 cm **\[A\]**.
- **Fallback:** if a target is missed, coaches enter measurements by hand with the video kept as evidence, and automated measurement stays off at that site.

**Monitoring after launch**

- The coach edit rate is tracked by phone model and site. If coaches change more than 10% of automated results, the site is re-checked **\[A\]**.
- Each month, partner sites re-validate a small sample, for example 20 jumps against a mat **\[A\]**.
- Shifts in the confidence distribution are tracked for each app version.

**Compute and cost.** All processing happens on the phone. A 3-second clip at 120 fps (360 frames) should process in under 20 seconds on the reference phone **\[A\]**. The model pack is at most 15 MB. No server GPU is needed, so the marginal cost is close to zero.

**Limitations.** A single camera gives a 2D view. Loose clothing, occlusion, poor light and cluttered backgrounds all reduce accuracy. In R1 the feature does not score technique, and it does not time sprints until FR-VID-05 is validated.

### 14.4 Language and document AI

**Narratives (FR-NAR-01, FR-NAR-02)**

- **R1:** fixed templates in Hindi and English, written and checked by native speakers. No model is involved.
- **R2:** an LLM rewrites the template draft for fluency, working from a structured fact sheet.
  - Inputs are pseudonymised. Names, IDs and phone numbers are replaced with tokens before the call and restored afterwards (FR-NAR-04).
  - An automated check compares every number in the output with the fact sheet. Any mismatch discards the draft, and the template text is used instead.
  - The coach approves every summary before a guardian sees it, and each one is labelled "AI-drafted".
- **Before launch:** bilingual reviewers score drafts from 200 fact sheets for accuracy, tone and readability **\[A\]**. Prompts and outputs are logged without identifiers for audit.

**LLM hosting options**

| Option | Where data is processed | Licence or terms | Price (checked December 2026) | Assessment |
| --- | --- | --- | --- | --- |
| Self-hosted open-weight model: [Sarvam-30B or Sarvam-105B](https://huggingface.co/sarvamai/sarvam-105b), [BharatGen Param2-17B](https://huggingface.co/bharatgenai/Param2-17B-A2.4B-Thinking), Qwen3 or Gemma 4 | In India, on an empanelled cloud or IndiaAI GPUs | All Apache-2.0 **\[V\]** | GPU time on IndiaAI: NVIDIA L4 ₹44.86 an hour, L40S ₹67.5 an hour ([ready reckoner](https://compute.indiaai.gov.in/files/Ready-Reckoner.pdf)); whether subsidy applies is not stated **\[C\]** | Full data residency and no vendor lock-in, but the team must run a model server. Sarvam-105B needs a patched vLLM |
| Claude Haiku 4.5 on Amazon Bedrock with the India geo profile | AWS Mumbai and Hyderabad only ([model card](https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-anthropic-claude-haiku-4-5.html)) **\[V\]** | Commercial | Bedrock price not checked **\[C\]** | Managed, with processing kept in India. Only Haiku 4.5 has an India profile; Claude 5.5 models route globally from India |
| [Sarvam API](https://www.sarvam.ai/api-pricing) (Sarvam-105B) | Indian provider; residency and retention terms to confirm **\[C\]** | Commercial | ₹10 per million input tokens, ₹25 per million output tokens (introductory) **\[V\]** | Cheapest managed option, but its terms must be confirmed |
| Globally routed APIs, for example Claude 5.5 through Bedrock's global profile, Vertex AI's global endpoint or the hackathon partner's models | Outside India | Commercial | Varies | Only for synthetic or fully de-identified data, such as demos (Appendix C) |

**Decision.** In R2, run a bake-off on 200 bilingual fact sheets. Compare numeric fidelity (which must reach 100% after the check), Hindi quality as scored by bilingual reviewers, latency and cost. Prefer an option that processes data in India. The template path always remains as the fallback.

**Cost.** Assume 15,000 summaries a month at about 2,500 tokens each, or roughly 30 million input and 7.5 million output tokens. That costs about ₹490 a month on the Sarvam API. Self-hosting for 2 hours a night on one L4 or L40S costs about ₹2,700 to ₹4,000 a month. Cost does not decide the choice; residency, quality and operations do.

**Result-sheet extraction (FR-CMP-05, R2)**

- **Printed sheets.** Text is read with [Tesseract](https://github.com/tesseract-ocr/tessdata_best), which is free (Apache-2.0) and has Hindi models for print. A cloud read service is the alternative: Azure Document Intelligence costs $1.50 per 1,000 pages in Central India. Table parsing and fuzzy athlete matching follow.
- **Handwritten or complex sheets.** Only [Google Document AI](https://cloud.google.com/document-ai/docs/languages) ($1.50 per 1,000 pages) and [Sarvam Vision 2.1](https://www.sarvam.ai/blogs/sarvam-vision-2-1) (₹0.50 a page) claim to read Hindi handwriting, and neither publishes accuracy figures. They are used only after a pilot on 200 to 500 real sheets.
- A person confirms every row, whatever the method.
- New competitions use the platform's printable fixed-layout result sheet, which makes extraction simple.

**Speech and translation**

- **No speech recognition in R1.** Coaches can dictate notes with their phone keyboard's voice typing. Training tells them to type welfare notes, because cloud voice typing sends audio to the keyboard provider **\[A\]**.
- **If server-side speech recognition is needed later:**
  - [IndicConformer 600M](https://huggingface.co/ai4bharat/indic-conformer-600m-multilingual) is MIT-licensed and can be self-hosted. On the independent [Vaani benchmark](https://arxiv.org/html/2606.21408v2) it had a 20.0% Hindi word error rate (13.1% against multiple references), against 32.8% for Whisper large-v3.
  - Sarvam Saaras costs ₹0.49 a minute.
  - Either is tested first on 2 to 3 hours of real coach speech.
- **Translation.** Interface text is translated and reviewed by people. Machine translation of notes (R2) uses [IndicTrans2](https://github.com/AI4Bharat/IndicTrans2), which is MIT-licensed and self-hosted.
- **Bhashini.** Its [published API terms](https://dibd-bhashini.gitbook.io/bhashini-apis) cover proof-of-concept use only. Production use would need an agreement **\[C\]**.

**Plain-language questions (FR-NAR-03, R3).** The model maps a question onto approved metric definitions only; it never writes free-form SQL. The server applies the user's scope, and every answer shows the definitions and filters used. The target is at least 90% correct on 200 test questions.

### 14.5 Responsible AI and model governance

The controls follow the principles ("sutras") of the [India AI Governance Guidelines](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2186639).

- **People first.** A named person decides at every consequential point (14.1). The system never selects or drops an athlete, never labels anyone untalented and never affects a coach's employment.
- **Fairness and equity.** Every model is tested by sex, district, urban or rural location, relative-age quarter and maturity category. Vision models are also tested by skin tone. The results go in the model card.
- **Understandable by design.** Every alert and signal has a "why" panel showing the inputs, the rule or model and its uncertainty. Methodology notes are available in Hindi and English.
- **Accountability.** Each model has an owner, a model card and an approval record in an AI register kept by the Directorate's MIS cell.
- **Safety and resilience.** Safeguards include:
  - validation gates before release;
  - shadow mode before any alert goes live;
  - feature switches for each district;
  - an AI incident log, reviewed monthly.

**Prohibited uses.** The platform must never be used for:

- automated selection or deselection;
- predicting injury risk;
- facial or emotion recognition;
- genetic data;
- public or peer coach rankings;
- training models on athletes' video without separate consent;
- sending identifiable data to a model hosted outside India.

**Lifecycle.** Each model moves through set stages:

1. Design.
2. Offline validation.
3. Shadow mode for at least one test cycle, with outputs logged but not shown.
4. Limited release.
5. Full release.
6. Monitoring.
7. Annual re-validation, or retirement.

### 14.6 Model operations

- **Versioning.** Norm tables, rules and model packs are versioned artefacts. Every output stores the version that produced it, so its lineage can be traced (FR-ANL-09).
- **Device models** are downloaded as signed packs, rolled out in stages and can be rolled back.
- **Evaluation data.** Evaluation datasets are versioned and access-controlled. Consented validation video is stored separately, with its own retention period **\[A\]**.
- **Experiment tracking** uses MLflow (open source) for R2 models onwards **\[A\]**.
- **No online learning.** Models change only through the release process.

### 14.7 How the AI pieces fit together

&#91;embedded content: Methods and decision owners as in Section 14.1\]

Read it left to right. Whatever the coach enters or the phone measures passes quality and duplicate checks before any model sees it. Every model output then lands in front of a named person in the shaded column, who accepts it, acts on it or decides. Nothing in the pipeline selects, drops or rates anyone on its own.

## 15. Analytics Methodology

Five calculations do the analytical work: norm-referenced scores, conditional progress, status classification, talent signals and the Coach Development Index. All are transparent statistical methods with published foundations. They were chosen over black-box models because officials must be able to explain and defend every number, often to the athlete's family. References are listed in Appendix E.

### 15.1 Data preparation

- **Age:** decimal age on the test date. **Sex** as recorded. **Test version** from the library (FR-ASM-01).
- **Method adjustment:** hand-timed results are corrected to electronic equivalents using a correction set by the technical committee from a local calibration study **\[C\]**. The method is always stored, so the correction can be revised later.
- **Attempts:** the protocol's scoring rule applies (best or mean of N).
- **Missing data:** individual results are never imputed. Too little data produces the status "Insufficient data", not a guess.
- **Exclusions:** results taken during a recorded injury with "modified" or "none" training impact are excluded from progress and stall calculations.

### 15.2 Norm-referenced scores

Each result becomes a z-score and percentile for the athlete's age and sex, using the LMS method (Cole and Green, 1992) fitted with GAMLSS. L (skewness), M (median) and S (spread) are smooth functions of age.

```latex
z = \frac{(y / M(t))^{L(t)} - 1}{L(t)\,S(t)} \quad (L \neq 0), \qquad \text{percentile} = 100\,\Phi(z)
```

For tests where lower is better (times), the sign of z is reversed so a higher z is always better.

| Reference population | Built from | Used for |
| --- | --- | --- |
| State athlete reference | All Khel Pragati assessments, refitted every year | Comparing athletes within the state system |
| General youth reference | National or state school fitness data, if a data-sharing agreement allows **\[C\]** | Talent screening against the general population |
| Growth reference | WHO Growth Reference 2007 for ages 5 to 19 (height-for-age, BMI-for-age) | Growth context and welfare flags |

**Cold start.** Until each age and sex band has at least 50 athletes, norms are provisional. They come from pooled pilot baselines plus published Indian youth data where available, and every provisional percentile is labelled.

### 15.3 Conditional progress, the core metric

Raw improvement misleads in two ways. Older children get faster anyway, and extreme first results drift towards the average on retest (regression to the mean). Conditional progress removes both. It asks how far the second z-score is from what the first z-score predicts (Cole, 1995).

```latex
c = \frac{z_2 - r\,z_1}{\sqrt{1 - r^2}}
```

Here *r* is the correlation between z-scores over the same interval, estimated from cohort data by test, age band and interval length. For a typically developing athlete, *c* is approximately standard normal. *c* above 0 means faster progress than expected; below 0, slower.

**Measurement error.** A change smaller than the test's measurement error is not treated as real. The Reliable Change Index (Jacobson and Truax, 1991) uses the standard error of measurement (SEM) from the test's typical error (Hopkins, 2000):

```latex
\text{RCI} = \frac{x_2 - x_1}{\sqrt{2}\,\text{SEM}}, \qquad |\text{RCI}| < 1.96 \Rightarrow \text{no reliable change}
```

**Composite progress** is the weighted mean of *c* across the sport's goal tests. Sport technical committees set the weights, which sum to 1, and the composite carries its combined uncertainty.

### 15.4 Status classification

Status is recalculated after every assessment cycle. The rules are versioned, and their thresholds are tuned during the pilot.

| Status | Rule (initial thresholds **\[A\]**) |
| --- | --- |
| Insufficient data | Fewer than 2 valid goal-test assessments in 12 months, or the latest is older than 150 days |
| Declining | Composite *c* ≤ −1.5, with a reliable fall (RCI ≤ −1.96) on at least one goal test, outside injury periods |
| Stalled | Composite *c* ≤ −1.0 in the latest cycle, and either *c* ≤ −0.5 in the previous cycle or no reliable improvement on any goal test in 6 months; attendance ≥ 60% (below that, an absence alert is raised instead) |
| Watch | Composite *c* between −1.0 and −0.5, or a reliable fall on a single goal test |
| On track | Everything else |

**Tuning targets for the pilot:** Stalled should cover roughly 5 to 10% of athletes per cycle, and at least 70% of stall alerts should be rated useful by coaches **\[A\]**.

### 15.5 Gap analysis and focus areas

- **Benchmarks** are set per sport, event, age category, sex and level (for example, the state medal standard for U16 girls' 100 m). They come from historical results, such as the median bronze performance at the last three state championships, or from federation qualifying standards. The technical committee curates them.
- **Gap** is the distance to the next-level benchmark, in units and as a percentage. **Projected time to target** divides the gap by the expected rate of improvement for similar athletes, and is shown as a range or as "not reached on the current trend".
- **Focus areas** come from a knowledge base written by sport scientists and coaches. It maps patterns of gaps to training emphases. For a sprinter, for example, a low jump percentile plus slow acceleration points to lower-body power and acceleration work. Each rule records its rationale, and every suggestion is advice for the coach's judgement.

### 15.6 Talent signals

| Component | Default weight **\[A\]** | Notes |
| --- | --- | --- |
| Maturity-adjusted performance percentile on goal tests | 0.4 | Compared with athletes of similar biological maturity |
| Progress rate: mean *c* over the last 2 to 3 cycles | 0.3 | Rewards trainability, not just current level |
| Verified competition performance, normalised within age category | 0.3 | Unverified results excluded |
| Context: relative-age quarter, maturity status, training age, Facility Index, attendance | Not scored | Shown beside the signal so reviewers can weigh it |

- **Uncertainty** comes from bootstrapping over measurement error.
- **Flag rules:** the lower bound of the signal is at or above the cohort's 85th percentile; or training age is under 2 years and progress rate is in the top 10% ("fast learner").
- **Late-developer flag:** maturity at least one year behind the cohort average, with a maturity-adjusted percentile of 75 or more.
- **Validation:** once historical outcomes exist, the signal is back-tested against later state and national results. Until then it is labelled a screening aid. It never selects anyone.

### 15.7 Maturity and relative age

- **Maturity offset** (years from peak height velocity) uses the Mirwald (2002) equations, or the simpler Moore (2015) equations when sitting height is missing. Estimates carry an error of about half a year and are biased for very early and very late maturers. They are shown as three categories (early, on time, late) with a caution note, and only within the equations' validated age range.
- **Relative-age quarter** is the birth quarter relative to the sport's age-group cut-off date (often 1 January). Dashboards show the quarter mix of watchlists and selections against the eligible pool.

### 15.8 Coach Development Index

**MVP version (descriptive).** For each coach and sport with enough data, the summary reports the exposure-weighted mean composite *c* of the coach's athletes, with an 80% interval, plus retention and attendance. Because *c* is already conditioned on age, sex and baseline, this is a fair first comparison. Context is shown beside it: baseline mix, age mix, Facility Index and athletes per coach.

**Release 2 version (hierarchical Bayesian model).** For athlete *i*, coach *j* and institution *k*:

```latex
c_{ijk} = \beta_0 + \boldsymbol{\beta}^{\top}\mathbf{x}_{ijk} + u_j + v_k + \varepsilon_{ijk}, \quad u_j \sim N(0, \tau_c^2),\; v_k \sim N(0, \tau_i^2)
```

The covariates **x** are baseline z, age, sex, maturity offset, training age, exposure (months and sessions attended), Facility Index, residential status and group size. The residual variance includes measurement error. The index is the posterior of *u\_j*. Partial pooling pulls coaches with few athletes towards the average, so a small squad cannot produce an extreme index by chance.

| Category | Rule |
| --- | --- |
| Above expected | Probability that *u\_j* > 0 is at least 0.9 |
| Below expected | Probability that *u\_j* < 0 is at least 0.9 |
| As expected | Neither |
| Insufficient data | Fewer than 8 athletes with 2 or more assessments under this coach, or less than 6 months' exposure |

**Safeguards**, following the cautions in the American Statistical Association's 2014 statement on value-added models:

- Officials see funnel plots with intervals (Spiegelhalter, 2005). Nobody sees a ranked list.
- The index is one input to a supportive review, alongside the coach's own context notes. It is never the sole basis for an employment decision **\[C\]**.
- Each run includes a leave-one-athlete-out influence check; a category that flips when one athlete is removed is shown as "As expected".
- An annual methodology review and a fairness audit (by coach sex, district, sport and employment type) are published internally.

### 15.9 Facility Index

Each sport has a list of required facilities and equipment with weights, for example, for athletics: a track, jump pits, throwing circles, a gym and timing equipment. Each item scores by availability and condition (good, fair, poor), giving an index from 0 to 100 per institution and sport. The index adjusts coach comparisons, gives context on dashboards and points to equipment investments.

### 15.10 Data Quality Score

- **Score (0 to 100) \[A\]:** completeness 30%, timeliness 25%, validity 25% (share passing checks), verification 20% (share of results with evidence or verification).
- **Integrity checks:** digit preference (a chi-square test on final digits), identical values across athletes, improvements larger than 5 typical errors in 4 weeks, and sessions logged on institution holidays.

### 15.11 Fairness safeguards

- **Each cycle:** compare alert rates, talent flags and coach categories by sex, district (aspirational districts against others), sport and coach employment type, controlling for data volume. Investigate any disparity before the next cycle.
- **Norm calibration:** within each subgroup, percentiles should spread evenly. Systematic skew triggers a norm review.
- **People decide:** a person reviews before any consequential action.
- **Plain documentation:** every model has a model card and a methodology note in Hindi and English.

## 16. Data Architecture and Data Management

One PostgreSQL database holds every record, organised by module, with an analytics schema served from a read replica. Measurements are append-only and carry their provenance. Every derived number can be rebuilt from its inputs. The data volume is modest (Section 25); the hard problems are identity, quality and consent, not scale.

### 16.1 Data principles

1. **One source of truth per entity.** No module keeps its own copy of athletes or coaches.
2. **Append-only measurements.** A correction creates a new version that points to the old one. Nothing is overwritten.
3. **Effective dating.** Enrolments, assignments, benchmarks and norms carry valid-from and valid-to dates, so history can be replayed.
4. **Provenance on every value:** who entered it, on which device, by which method, with what evidence, and its verification state.
5. **Pseudonymised analytics.** Models read pseudonymous keys; names and contacts stay in the identity schema.
6. **Open codes.** LGD codes for geography, ISO 8601 for dates and times, SI units with explicit unit fields.

### 16.2 Domain model

&#91;embedded content: Fields and notes for each entity are in Section 16.3\]

Read it from Enrolment outwards. Effective-dated enrolments record which coach and institution an athlete had and when, which is what makes coach exposure and transfers traceable. Down the middle, every result points to a test version and an assessment event, and everything derived from it (scores, status, alerts, interventions) can be traced back to the result it came from.

### 16.3 Key entities

| Entity | Key fields | Notes |
| --- | --- | --- |
| Athlete | State Athlete ID, person reference, date of birth, sex, para classification, external IDs, consent status | Person details (names, contacts) live in a separate identity table with tighter access |
| Guardian | Person reference, relationship, phone, consent role | One athlete can have several guardians |
| Institution | Type, LGD district and block, coordinates, sports, capacity | Facility inventory is a child table |
| Enrolment | Athlete, institution, sport, squad, coach, start, end, residential flag, status, exit reason | The backbone of longitudinal history and coach exposure |
| Coach | Person reference, qualifications, employment type | Assignments are effective-dated |
| Session | Squad, date, start, minutes, template, type tags, squad effort, coach | Attendance rows hang off the session |
| Attendance | Session, athlete, status, reason, per-athlete effort | About 95% of all rows; partitioned by month |
| Test (versioned) | Code, version, unit, direction, scoring rule, plausibility limits, typical error | Results always reference a version |
| AssessmentEvent | Institution, date, battery, conditions, administrator | Groups the results of one test day |
| Result | Event, athlete, test version, attempts, value, method, evidence, entered by, device, verification, supersedes | Append-only |
| Video asset | Athlete, result, storage key, frame rate, retention date, consent check | Raw clip; the analysis is stored separately |
| Competition result | Competition, event, round, value, rank, medal, field size, evidence, verification | Head-to-head bouts in a sibling table |
| Alert and case | Type, subject, rule or model version, evidence snapshot, owner, deadline, state, outcome | Interventions are child records |
| Derived score | Result, z, percentile, norm version | Recomputed on norm changes |
| Progress and status | Athlete, cycle, *c* per test, composite, status, rule version | Feeds alerts and dashboards |
| Coach index | Coach, sport, period, estimate, interval, category, *n*, model version | Never exposed without its interval |
| Consent record | Athlete, guardian, notice version, purposes, method, timestamps, withdrawal | Proof of consent kept beyond the athlete's exit **\[C\]** |
| Audit event | Actor, action, object, time, device, previous hash | Hash-chained, append-only |

**Identifiers.** Internal keys are UUIDs, generated on the device so offline records never collide. The State Athlete ID is a separate, human-readable code with a check digit. External IDs (KIRTI, NSRS, APAAR) sit in a mapping table and are never used as primary keys.

### 16.4 From capture to analytics

1. **Capture.** The device or browser validates against the test's plausibility limits and the athlete's history before saving.
2. **Sync.** Idempotent upload with client UUIDs and record versions; the server acknowledges each record.
3. **Server checks.** Data-quality rules run on arrival and nightly (FR-ANL-05); issues go to the district workbench.
4. **Verification.** Records move from *unverified* to *evidence attached* to *verified* (by the district officer, or the Directorate for state-level results and above).
5. **Use.** Analytics weight records by verification state. Unverified exceptional results never reach talent signals.

### 16.5 Data-quality ownership

| Role | Responsibility |
| --- | --- |
| Institution head | Accountable for completeness and timeliness at the institution |
| Coach | Accurate entry; responds to confirmation prompts |
| District officer | Verifies exceptional results and competition results; clears the workbench queue |
| Directorate MIS cell | Monitors Data Quality Scores; runs audits; owns master data |
| Sport technical committees | Own tests, batteries, benchmarks and focus-area rules for their sport |

### 16.6 Legacy data migration

- **Inventory (Phase 0):** collect every register, spreadsheet and result archive at pilot institutions.
- **Priority 1 (Must):** current athletes, guardians, coaches, squads and enrolments, imported from Excel templates (FR-REG-09).
- **Priority 2 (Should):** the last two years of competition results, entered by data-entry operators or extracted from sheets in Release 2.
- **Priority 3 (Could):** older history, only where it already exists digitally.
- **Tagging:** migrated records are marked as legacy with their verification state. Old fitness tests with unknown protocols appear as history only and never feed progress calculations.

### 16.7 Data stores

| Store | Holds | Notes |
| --- | --- | --- |
| PostgreSQL primary | All transactional data, one schema per module | Attendance and results partitioned by month |
| PostgreSQL read replica | Analytics schema, materialised views, report queries | Keeps dashboard load off the primary |
| Object storage (S3-compatible) | Video clips, evidence files, generated reports | Lifecycle rules enforce retention |
| Device database (SQLite, encrypted) | The user's scoped subset: squads, athletes, norms, protocols, pending changes | Wiped remotely when an account is deactivated |
| Cache (Redis) | Sessions, rate limits, job queue | Holds no system of record |

No separate data warehouse is needed at this scale. If research use grows, nightly de-identified Parquet extracts can serve it without new infrastructure.

### 16.8 Retention and deletion

Proposed periods follow purpose limitation under the DPDP Act. They must be confirmed against the state's record-retention rules **\[C\]**.

| Data | Proposed retention | At the end |
| --- | --- | --- |
| Identity, enrolment and performance records | While active, plus 5 years after exit | De-identify; keep aggregates |
| Guardian and athlete contact details | 1 year after exit | Delete |
| Raw video clips | 12 months, or until a verification or dispute closes plus 12 months | Delete; keep derived measurements |
| Pose keypoints and measurements | Same as performance records | De-identify |
| Trial prospects not selected | 12 months unless the guardian opts into the talent pool | Delete |
| Consent records | Life of the relationship, plus the period needed to prove consent **\[C\]** | Delete |
| Security logs | At least 1 year, in India (Section 21) | Delete after the policy period |
| Audit trail of data access and decisions | 3 years **\[C\]** | Archive, then delete |

### 16.9 Data sharing

- **Internal:** scoped by role and assignment (Section 20).
- **External partners** (SAI, federations, Khelo India): through agreements, only consented datasets, through the partner API (Release 3).
- **Research:** de-identified extracts with k-anonymity of at least 10, approved by a data access committee.
- **Public:** district-level aggregate statistics may be published as open data at the Directorate's discretion.

### 16.10 Governance roles

| Role | Holder |
| --- | --- |
| Data fiduciary and owner | Directorate of Sports **\[C\]** |
| Data Protection Officer or grievance officer | Named by the Directorate **\[C\]** |
| Data processor | The system integrator, under a contract with DPDP-compliant clauses |
| Data stewards | MIS cell (operational data); sport technical committees (reference data) |
| Data access committee | Directorate chair, a sports scientist, a legal or privacy officer, an athlete representative |

## 17. External APIs and Integrations

The platform depends on few outside services, and none of them is needed for a coach's daily work, which runs offline. Each dependency below was checked against its provider's published terms in December 2026. Prices exclude GST.

### 17.1 Integration principles

1. **Contain every integration.** Each one sits in the integrations module behind its own adapter, with timeouts, retries with back-off, idempotency keys and a dead-letter queue that administrators can see.
2. **Never block the field.** No external call stands between a coach and saving a record.
3. **Send the minimum.** Messages to guardians and coaches carry no health, welfare or performance detail about a child. They say an update is waiting and link to the app or report.
4. **Register every data flow.** Each flow appears in the data-flow register with its purpose, legal basis, data fields and retention (Section 21).
5. **Plan the exit first.** Every dependency has an alternative and a documented switching path.

### 17.2 Messaging and notifications

| Dependency | Choice and alternatives | Price | Limits and rules | Privacy | Lock-in and exit |
| --- | --- | --- | --- | --- | --- |
| Push notifications (R1): alerts and reminders in the coach app | [Firebase Cloud Messaging](https://firebase.google.com/pricing). For devices without Google Play services, the app polls when opened | No cost **\[V\]** | Needs Google Play services | Payload holds only a count and an ID ("2 new alerts"); the content loads inside the app | Low: the payload format is ours |
| SMS (R1): sign-in codes and escalations | A DLT-registered sender through an aggregator such as [MSG91](https://msg91.com/in/pricing/sms), [AWS End User Messaging](https://aws.amazon.com/end-user-messaging/pricing/) or the MeitY [mGov gateway](https://mgov.gov.in/SMSGateway) run by C-DAC | MSG91 ₹0.16 to ₹0.25 per SMS by volume; AWS India local route $0.004; mGov prepaid, rates not public **\[V\]** | The entity, sender headers and every template must be registered on an operator's DLT platform. Government headers carry the "-G" suffix ([PIB](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2102413&reg=48&lang=2)). Since 1 October 2024, SMS containing links that are not whitelisted is blocked ([PIB](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2058943&reg=48&lang=2)) **\[V\]** | Templates are generic; no names, results or welfare content | Low: templates and headers belong to the department and move between aggregators |
| WhatsApp (R2, opt-in): monthly summaries and alerts for guardians | Meta's [WhatsApp Cloud API](https://developers.facebook.com/docs/whatsapp/pricing), directly or through a provider; SMS as the fallback | Per delivered message in India from 1 October 2026: utility and authentication ₹0.115, marketing ₹0.8631 **\[V\]** | Users must opt in. Free-form text is allowed only within 24 hours of the user's last message; outside that window, only approved templates can be sent. Throughput is 80 messages a second by default. Daily recipient limits rise in steps from 250 **\[V\]** | Meta processes the messages. Templates carry no child data beyond a first name and a link, and legal review confirms this design **\[C\]** | Medium: the number and templates sit with Meta, and SMS remains the fallback |

The app sends each message by the cheapest channel available: push first (free), then WhatsApp for guardians who have opted in (₹0.115), then SMS (about ₹0.2).

**Monthly cost at state scale \[A\].** Assume about 13,000 sign-in codes by SMS (₹2,600) and 12,000 WhatsApp summaries to guardians (₹1,380). Escalation messages to officers add little. The total stays under ₹10,000 a month.

### 17.3 Identity and records

| Dependency | Choice and alternatives | Price | Limits and rules | Privacy | Lock-in and exit |
| --- | --- | --- | --- | --- | --- |
| Official sign-in (R2, FR-INT-03) | NIC's [Parichay](https://cdnbbsr.s3waas.gov.in/s3dcf6070a4ab7f3afbfd2809173e0824b/uploads/2025/09/202509081906708722.pdf), the single sign-on for government staff. [Jan Parichay](https://janparichay.meripehchaan.gov.in/v1/pehchaan/about-us.html) is the separate citizen sign-on, an option for guardians later. Until then, officials sign in with a password and a second factor (Section 20) | Not published **\[C\]** | The application must be registered. Supports SAML 2.0, OAuth 2.0 and multi-factor sign-in **\[V\]** | Only identity claims are received | Low: standard protocols |
| DigiLocker (R3, FR-INT-04) | [API Setu](https://apisetu.gov.in/digilocker) requester APIs fetch consented documents, such as proof of date of birth. Issuer APIs could publish verified athlete records | "Currently, there are no platform charges applicable" ([terms](https://cf-media.api-setu.in/resources/DigiLocker-Terms-of-User-Requester-june-2025.pdf)) **\[V\]** | Partners must be onboarded and have infrastructure in India **\[V\]** | Each document is fetched only with the athlete's or guardian's consent | Low |
| Aadhaar | Not used to register or sign in. Offline verification under the [OVSE framework](https://uidai.gov.in/en/ovse-faq) is used only where a notified benefit requires it **\[V\]** | Not assessed | Section 7 limits the state to notified benefits, and no child may be denied a benefit for lack of Aadhaar (Section 4.2) | Aadhaar numbers are never stored | Not applicable |
| APAAR student ID | An optional field, stored only if supplied. No third-party API policy was found ([APAAR](https://apaar.education.gov.in/)) **\[C\]** | Not assessed | Not assessed | Optional field | Not applicable |

### 17.4 Government and sports data

| Dependency | Choice and alternatives | Price | Limits and rules | Privacy | Lock-in and exit |
| --- | --- | --- | --- | --- | --- |
| Local Government Directory (R1) | [LGD](https://lgdirectory.gov.in/) codes for districts, blocks, villages and urban bodies, from downloads or NAPIX APIs. Uttar Pradesh has 75 districts, 350 sub-districts and 826 blocks **\[V\]** | Free | Use is mandated by a Cabinet Secretariat letter of 4 November 2016. Codes change when areas are reorganised, so they are synced monthly and the history is kept **\[V\]** | No personal data | None |
| Khel Sathi (R1 by file, R2 by API) | The department's portal (Section 3.7). Registrations and admissions are imported from CSV exports first, then through an API once one exists | None expected | Data model, API and technical owner unknown **\[C\]** | Imports carry only the fields the platform needs | Not applicable |
| NSRS, KIRTI, the Athlete Management System and Khel Setu (R3) | Exchange IDs and results under a data-sharing agreement. Start with file exchange, then move to Khel Setu's interfaces once they are published | None expected | No public APIs found **\[C\]** | Each exchange is consent-checked and logged (FR-INT-04) | Low: the platform adopts the national data standards |
| District boundaries for maps | Dashboards in R1 use a tile grid of districts, so no boundary data is needed. Survey of India and NIC Bharatmaps boundaries are checked for R2 maps | Not established | Both sites failed TLS checks in December 2026, so the licence is unknown **\[C\]** | No personal data | None |

### 17.5 AI and language services

| Dependency | Choice and alternatives | Price | Limits and rules | Privacy | Lock-in and exit |
| --- | --- | --- | --- | --- | --- |
| LLM for narratives (R2) | Self-hosted Apache-2.0 model, Claude Haiku 4.5 on Bedrock's India profile, or the Sarvam API, chosen by bake-off (Section 14.4) | About ₹490 to ₹4,000 a month at state scale | Numeric-fidelity check; template fallback | Pseudonymised inputs; India-only processing for identifiable data (FR-NAR-04) | Low: a provider-neutral gateway and stored prompts |
| Result-sheet extraction (R2) | Tesseract for print; Google Document AI or Sarvam Vision 2.1 for handwriting after a pilot | Free; $1.50 per 1,000 pages; ₹0.50 a page **\[V\]** | A person confirms every row | Result sheets hold names and ages, so the processing region is confirmed before use **\[C\]** | Low |
| Translation and speech (R2) | IndicTrans2 and IndicConformer, both self-hosted and MIT-licensed; Bhashini only under a production agreement **\[C\]** | Self-hosted | Bhashini's published API terms cover proof-of-concept use only **\[V\]** | Stays in the state's cloud | None |

### 17.6 Platform services

| Dependency | Use | Notes |
| --- | --- | --- |
| Google Play Console | Distributing the coach app under a state-owned developer account | A signed APK is also available for devices without Play (Section 19.6) |
| Android Enterprise device management | Managing institution-owned tablets and kit phones | Provider chosen in Phase 0 **\[C\]** |
| NIC or NPL time servers | Clock synchronisation required by CERT-In | Configured on every server (Section 23) |
| Cloud provider | Compute, managed PostgreSQL, object storage and backups | A MeitY-empanelled provider (Section 23) |

## 18. System Architecture

Three facts about the field shape the architecture. Connectivity at stadiums, hostels and district centres is unreliable. The department's technical team is likely to be small **\[A\]**. Records about children must stay in India under state control **\[V\]** (Section 21). So the coach app does all of its work on the phone and syncs when it can. Everything else is one modular application on an India-hosted cloud that a single team can run, audit and hand over.

### 18.1 Architecture at a glance

&#91;embedded content: System architecture · clients, India-hosted platform, outside services\]

The coach app is the only part that must work without a network. Everything inside the boundary runs in Indian regions. Only the workers call outside services, so an outage at an SMS gateway or a national system never stops a coach saving a record.

### 18.2 Components

| Component | Technology | Responsibility | Scaling and failure behaviour |
| --- | --- | --- | --- |
| Coach app | React Native (Expo) with Kotlin modules; encrypted SQLite; PowerSync client; MediaPipe pose model | Attendance, sessions, tests, results, wellness check-ins and video measurement, all offline; squad status and alerts | Works with no network for as long as needed and queues every write. A lost phone loses only records not yet synced; device protection is in Section 20 |
| Web console | React single-page app (Vite), served as static files | Dashboards, athlete profiles, reports, review queues and administration | No server state; served from object storage behind the edge |
| Edge | Cloud load balancer, web application firewall, Nginx | TLS termination, rate limits, routing of `/api` to Django and the sync stream to PowerSync | Two or more instances across availability zones |
| Django API | Django and Django REST Framework under Gunicorn | Every business rule, policy check and write (including sync pushes), the OpenAPI 3.1 contract and the audit log | Stateless; at least two instances; scales out behind the edge |
| PowerSync service | PowerSync Open Edition, self-hosted | Streams each user's permitted subset (buckets set by sync rules) to their devices and resumes after gaps | Reads PostgreSQL logical replication. If it stops, devices keep working offline and catch up when it returns |
| Workers and scheduler | Celery workers and Celery beat | Nightly analytics (norms, progress, data-quality scores, coach indicators), alert rules, PDF rendering (WeasyPrint), messages, imports and exports | Queue-based with retries, back-off and a dead-letter queue. Jobs are idempotent, so a failed night reruns without double counting |
| PostgreSQL | PostgreSQL 16 or later, as a managed service where the provider offers one | System of record; analytics schema with materialised views | Primary plus read replica; continuous log archiving (RPO ≤ 15 min); warm standby in a second Indian region (RTO ≤ 4 h) |
| Redis | Redis | Job broker, cache and rate-limit counters | Holds nothing that cannot be rebuilt: lost jobs are re-queued from the database outbox |
| Object storage | S3-compatible storage in an Indian region | Test videos kept for review (12 months, FR-VID-04), PDFs, exports, model packs and web console files | Versioned; reached only through short-lived pre-signed links; copied to a second Indian region |
| Monitoring | Prometheus, Grafana and Loki | Metrics, logs, uptime checks and service-level alerts; security logs kept in India for at least a year (DPDP Rules and CERT-In) | Runs apart from the application so that it survives an application outage |
| Identity | Built into Django: phone code, PIN or biometric, password with second factor; state single sign-on from R2 **\[C\]** | Sign-in, sessions and device binding | Detailed in Section 20 |

### 18.3 Key flows

**A training session recorded offline**

1. The coach opens Today, marks attendance and logs the session. The app writes to its encrypted local store; no network is needed.
2. Each change is queued on the phone with an idempotency key.
3. When a connection appears, the app pushes queued changes to Django (`POST /sync/push`). Django checks role, scope and consent, validates the record, writes it to PostgreSQL and adds an audit entry. A rejected change comes back with a reason that the coach sees on the record.
4. Logical replication feeds PowerSync, which streams the accepted rows, and changes made by others, to every device that holds that squad.

**A test day with video**

1. The coach opens the standard battery for a squad and records each athlete's results.
2. For a countermovement jump, the app films at 120 frames a second or more, runs the pose model on the phone and shows the jump height for the coach to accept or redo (Section 14).
3. Only the accepted value and its quality flags sync as data. The clip stays on the phone unless the result is flagged for verification or sampled for quality checks (Section 10.2). Then, if consent allows, it uploads to object storage through a pre-signed link, on Wi-Fi by default. It leaves the phone 30 days after sync (FR-VID-04).

**Nightly analytics and alerts**

1. The scheduler starts the analytics jobs for every record that changed that day.
2. Workers recompute percentiles against norms, conditional progress, data-quality scores and coach indicators, then refresh the materialised views (Section 15).
3. Alert rules run on the new values. Each alert is deduplicated, routed by scope to the person who can act on it, and delivered to the in-app inbox and by push notification, with SMS as the fallback set out in Section 17.

**An official opens a dashboard**

1. The browser calls Django, which applies the official's scope.
2. Queries read pre-aggregated materialised views on the read replica, never the primary, so heavy dashboards cannot slow down sync.
3. Every chart offers a table view and an export, and each figure shows when it was last refreshed.

**A report or export**

1. The user asks for a report or export. Django queues a job and replies at once.
2. A worker renders the PDF or CSV, stores it in object storage and notifies the user, who downloads it through a short-lived link. Every download is logged.

### 18.4 Architecture decisions

| # | Decision | Alternatives considered | Why | Revisit if |
| --- | --- | --- | --- | --- |
| 1 | One modular monolith: a single Django codebase with 14 modules and enforced boundaries | Microservices | One small state team must run it; one deployable unit is easier to host, audit and hand over | A module needs to scale or ship on its own |
| 2 | A React Native app with native modules, not a progressive web app | Progressive web app; fully native Kotlin | Needs dependable background sync, encrypted storage, on-device models and high-frame-rate camera capture on low-cost Android phones, which browsers do not reliably provide | Browser capabilities change, or iOS use grows |
| 3 | PowerSync streams data down; all writes go through Django | WatermelonDB with our own sync endpoints (the fallback); ElectricSQL; RxDB | Partial sync from PostgreSQL, Apache-2.0 licence, self-hosted in India; keeping writes in Django keeps every rule in one place | The open edition's licence or upkeep changes |
| 4 | Video is measured on the phone; uploading it is optional | Analysis on the server | Works offline and on weak links; keeps less personal data on servers | Phones cannot meet the frame-rate or accuracy targets in FR-VID-02 |
| 5 | Statistical models before machine learning | Opaque machine-learning scores | Few labelled outcomes exist yet; coaches and officials must be able to follow every number; adjusting for age and facilities is explicit (Sections 14 and 15) | Enough outcome data builds up (R3) |
| 6 | A MeitY-empanelled cloud in India, with recovery in a second Indian region | UP State Data Centre; servers on the department's premises | Government data must stay in India; managed services cut the operating load | The department mandates the State Data Centre **\[C\]** |
| 7 | A read replica and materialised views, with no separate data warehouse | A warehouse with a pipeline | At most 200,000 athletes: one database is enough and far simpler | Dashboard queries outgrow the replica |
| 8 | An open-source stack whose code the state owns | Licensing a commercial athlete-management system | No lock-in; easier audit and procurement; any vendor can maintain it | — |

### 18.5 Failure modes

| What fails | What users notice | Built-in response |
| --- | --- | --- |
| Mobile network, for hours or days | Nothing except the last-synced time; a banner after a long gap | Offline by design; queued writes sync when the network returns |
| PowerSync service | Changes made by others arrive late | Devices keep working; it resumes from its replication slot; an alert fires if the slot's backlog grows |
| Django API | Dashboards are unavailable; phones keep queuing | At least two instances with health checks; RTO ≤ 4 h even after losing a whole site |
| A nightly job | Dashboards show the previous day's figures, with their date | Idempotent jobs rerun; the on-call engineer is alerted |
| Database primary | A short outage | Failover to the standby; RPO ≤ 15 min |
| SMS gateway | Phone codes arrive late | The fallback route in Section 17; app PIN sign-in on known devices does not need SMS |
| A pose model on one phone model | Wrong jump heights | Quality flags, validation per device and a remote switch that turns video measurement off for that phone model (Section 14) |

## 19. Backend and Frontend Architecture

A modular monolith in Python (Django) serves one REST API to an offline-first React Native Android app and a React web console. Analytics runs as Python workers from the same codebase. The stack uses few languages, few services and mature open-source parts, because a small state team must maintain it for a decade.

### 19.1 Technology choices

| Layer | Choice | Alternatives considered | Why this choice |
| --- | --- | --- | --- |
| Backend | Python 3.12, Django 5, Django REST Framework | FastAPI; Node.js (NestJS); Java (Spring Boot) | One language for API and analytics. Django's admin, ORM, migrations, authentication and security defaults suit a record-heavy government system. Large talent pool in India |
| Background jobs | Celery with Redis | RQ; PostgreSQL-backed queues | Mature and observable; Redis also serves caching and rate limits |
| Database | PostgreSQL 16 or later | MySQL; MongoDB | Relational integrity for longitudinal records; partitioning; JSONB for flexible test metadata |
| Object storage | The cloud provider's S3-compatible storage; on-premises, an S3-compatible open-source store chosen in Phase 0 **\[C\]** | Shared file server | Lifecycle rules, pre-signed uploads, versioning |
| Mobile app | React Native (Expo with custom native modules), TypeScript | Kotlin native; Flutter; progressive web app | Shares language and validation code with the web. A progressive web app cannot reliably record high-frame-rate video or sync in the background. Kotlin modules cover camera and pose work |
| Mobile storage and sync | PowerSync Open Edition, self-hosted (Apache-2.0 since November 2026), with encrypted SQLite on the device; writes go through the Django API | WatermelonDB with our own sync endpoints (the fallback); ElectricSQL; RxDB | Saves the team from building and maintaining its own sync engine. Sync rules map onto role scopes, and every write still passes server validation. WatermelonDB depends largely on one maintainer. PowerSync needs Postgres logical replication; the client SDK licence and encrypted-storage support are confirmed in the Phase 0 spike |
| Camera and on-device vision | Vision Camera, plus MediaPipe Pose Landmarker in a Kotlin module | MoveNet; server-side RTMPose | Runs offline on the phone; permissive licence (Section 14) |
| Web console | React and TypeScript, built with Vite as a static single-page app | Next.js; Angular | Behind a login, so no search-engine needs; static hosting is the simplest deployment |
| UI components | Radix UI primitives, Tailwind CSS, Khel UI tokens | MUI; Ant Design | Accessible primitives with full visual control and no heavy theme overrides |
| Charts | Apache ECharts | Recharts; visx; Highcharts (commercial licence) | Fast at dashboard scale; built-in accessibility support and pattern fills; Apache 2.0 |
| Tables | TanStack Table with virtual scrolling | AG Grid | Headless, MIT licence, handles 10,000 rows |
| Translation | i18next with ICU messages, on web and mobile | Per-platform tools | One set of translation files; plurals; ready for right-to-left scripts |
| Sign-in | Django with an OpenID Connect provider; Keycloak only if the state wants a shared identity platform | Keycloak by default | One fewer service to run and patch |
| Analytics computation | pandas or Polars, statsmodels, PyMC | R | Keeps one stack; statisticians may still validate in R |
| PDF reports | WeasyPrint with Noto fonts | Headless Chrome | Correct Devanagari shaping through HarfBuzz, with a much lighter runtime |
| Search | PostgreSQL full-text search and trigram matching, with transliteration | Elasticsearch | No extra service; finds names typed in either script |

### 19.2 Backend structure

The backend is one deployable codebase split into modules that mirror Section 9: identity, registry, training, assessment, video, competition, analytics, alerts, talent, coaching, reporting, governance, integrations and sync.

- Each module owns its tables and exposes service functions. Other modules call those functions and never read its tables directly. An import-linting rule in CI enforces this.
- Domain events (for example ResultRecorded, AssessmentCompleted, CaseEscalated) are written to an outbox table in the same transaction and processed by workers. Nothing is lost if a worker is down.
- API servers and workers run the same code with different entry points.

### 19.3 API design

- REST with JSON, specified in OpenAPI 3.1 and versioned under `/api/v1`.
- Cursor pagination, filtering, ETags, idempotency keys on every POST, errors as RFC 9457 problem details, rate limits per user and device.
- **Sync:** the PowerSync service streams to each device only the rows its sync rules allow (19.4). The app uploads queued changes to `POST /sync/push` as a batch with client UUIDs and versions. The endpoint returns a status for each record: accepted, conflict or rejected.
- **Media:** request a pre-signed upload URL, upload directly to object storage, then confirm completion.

### 19.4 Offline sync design

1. **Scope.** Each device holds the user's squads and athletes plus reference packs (tests, norms, protocols, templates).
2. **Change tracking.** Every local record has a UUID (v7), a version and a sync state. On the server, PowerSync reads committed changes from the PostgreSQL write-ahead log through logical replication. Ordering therefore follows commit order, never wall-clock time.
3. **Pull.** Sync rules group rows into buckets by institution, squad and role scope. Each device receives only its own buckets, a change at a time. After a connection drops, it resumes where it stopped.
4. **Push.** Local writes queue in order on the device, and the app uploads them to the Django API. The API validates and applies each batch in one transaction and returns a status for each record. PowerSync then sends accepted changes to every device in scope.
5. **Conflicts.** Measurements are append-only, so they never conflict. Attendance is last-writer-wins per athlete and session, with both versions audited. Master data is always server-wins. Deletes are soft tombstones.
6. **Clock skew.** The server assigns authoritative timestamps; device time is kept for audit only.
7. **Failures.** Exponential back-off, resumable batches and a visible sync state in the app.
8. **Security.** Each push is signed with the device key. A revoked device's changes are rejected. A scope change triggers a re-sync and purges records the device should no longer hold.

### 19.5 Web console

- Route-based code splitting. TanStack Query manages server state and caching.
- Filters live in the URL, so every view is a shareable link (FR-DSH-02).
- Design tokens are CSS variables, so light and dark themes switch in one place.
- Heavy aggregation happens on the server. The browser only renders.
- Accessibility linting in CI, error boundaries around every panel, and feature flags for staged releases.

### 19.6 Coach app

- Screens follow Section 13. Each screen observes the local database, so the interface updates as records change.
- Background sync is scheduled with Android WorkManager through a native module.
- Native Kotlin modules handle high-frame-rate capture, pose inference and jump detection.
- The video model pack (≤ 15 MB) downloads on demand, keeping the base app under 40 MB.
- Distribution is through Google Play under a state-owned developer account. Institution tablets are managed through Android Enterprise device management **\[C\]**. A signed APK is available for devices without Play.
- The API enforces a minimum supported app version. The app prompts users to update well before an old version stops syncing.

## 20. Authentication, Authorisation and Access Control

Every request is checked against four things: role (what you may do), scope (which part of the hierarchy), relationship (which athletes you coach or care for) and purpose (what consent allows). One central policy module in the backend makes every decision, and every sensitive access is logged.

### 20.1 Identity and sign-in

| User type | Sign-in | Second factor | Session |
| --- | --- | --- | --- |
| Coaches and test administrators | Mobile number and OTP on first use of a device; afterwards an app PIN or the device's biometric unlock | Device binding; OTP again every 30 days or on a new device | App re-locks after 15 minutes idle |
| Institution heads, district and division officers, Directorate, sports scientists | Official mobile or email with password; government single sign-on from Release 2 **\[C\]** | OTP or authenticator app, always | Web idle timeout 30 minutes |
| Administrators (MIS cell, operations) | Single sign-on with MFA; production access through a bastion host | Authenticator app or hardware key; just-in-time elevation | Privileged sessions recorded |
| Selection panel members | Invitation link to an account with an expiry date | OTP | Access ends automatically on the expiry date |
| Athletes and guardians (Release 2) | Mobile OTP; guardians linked to a child through the enrolment record | OTP | Short sessions; no sensitive exports |
| Partner systems (Release 3) | OAuth 2.0 client credentials with mutual TLS | Not applicable | Scoped, short-lived tokens |

**Tokens.** OpenID Connect with 15-minute access tokens and rotating refresh tokens. Offline, the app keeps an encrypted refresh token and signs each queued change with a device key. The server verifies those signatures on sync and rejects changes from revoked devices.

### 20.2 Authorisation model

- **Role-based permissions** define the actions available.
- **Scope attributes** limit them to a node in the hierarchy: state, division, district, institution or squad.
- **Relationship rules** give coaches their assigned squads and guardians their own child.
- **Field-level rules** protect medical notes, contact details and coach development data.
- **Purpose checks** read consent flags (for example, video and external sharing) before any capture or disclosure.

### 20.3 Permission matrix

*Own* = own squads or athletes. *Inst* = own institution. *Dist*, *Div*, *State* = that level of the hierarchy. A dash = no access.

| Capability | Coach | Institution head | Medical staff | District officer | Division officer | Directorate | MIS admin | Auditor |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Record attendance and sessions | Own | Inst | — | — | — | — | — | — |
| Enter test results | Own | Inst | Inst | — | — | — | — | — |
| Verify exceptional and competition results | — | — | — | Dist | Div | State | — | — |
| View athlete profiles | Own | Inst | Inst | Dist | Div | State | State | Read-only |
| View medical notes | — | — | Inst | — | — | — | — | — |
| View coach development | Own only | — | — | Dist | Div | State | — | Read-only |
| Manage alerts and cases | Own | Inst | Inst | Dist | Div | State | — | — |
| Nominate talent | Own | Inst | — | Dist | Div | State | — | — |
| Review watchlist and decide | — | — | — | Dist | Div | State | — | — |
| Export data | Own | Inst | Inst | Dist | Div | State | State | — |
| Configure thresholds and master data | — | — | — | — | — | Approve | Edit | — |
| Manage users | — | Inst (coaches) | — | Dist | Div | State | State | — |
| View audit logs | — | — | — | — | — | State | State | State |
| Handle data-principal requests | — | — | — | — | — | State | State | — |

Selection panel members see only the candidates of their selection event, until it expires. Athletes and guardians see only their own record.

### 20.4 Rules for sensitive data

- **Medical notes:** medical roles only. Coaches see training impact and expected return date, not diagnoses.
- **Coach development data:** the coach sees their own; officers see coaches within their scope; coaches never see each other's.
- **Minors' contact details:** masked by default. Revealing them is a logged action with a reason.
- **Video:** streamed rather than downloaded by default, and watermarked. Every view is logged.
- **Exports:** watermarked and audited. Exports of more than 1,000 athlete rows need Directorate approval **\[A\]**.
- **Break-glass:** a district officer or above can open a record outside their scope in an emergency. Access lasts 24 hours, requires a reason, notifies the Data Protection Officer and is reviewed.

### 20.5 Account lifecycle

- **Position-based accounts** (for example "District Sports Officer, Barabanki") pass open cases and scope to the next holder. The previous holder loses access the same day.
- **Joiners, movers and leavers** are processed by the institution head or district officer. Accounts inactive for 90 days are disabled.
- **Quarterly access reviews** by the Directorate confirm that each account's role and scope are still right.

### 20.6 Device protection

- App PIN or biometric lock; encrypted local database with keys in Android Keystore.
- Remote wipe of app data when an account is deactivated or a device is reported lost.
- Screenshots blocked on medical and video screens.
- Rooted devices get a warning, and video capture is disabled on them.
- Local data is limited to the user's scope. It is purged after 45 days without a successful sign-in **\[A\]**.

## 21. Privacy, Security and Compliance

Most athletes on the platform are children, and many live away from home in state hostels. Their records include health, welfare notes and video. The platform is built so that the department can meet its legal duties from the first day of the pilot, and so that a breach, if one happens, exposes as little as possible. The state stays accountable for the data; vendors act only on its instructions. This section summarises the law for design purposes. It is not legal advice, and a legal opinion is a condition of the first gate (21.3).

### 21.1 Legal and policy obligations

| Instrument | What it requires | When | How the platform responds |
| --- | --- | --- | --- |
| DPDP Act 2023 and [DPDP Rules 2025](https://www.meity.gov.in/static/uploads/2025/11/53450e6e5dc0bfa85ebd78686cadad39.pdf) (G.S.R. 846(E), notified 13 November 2025) | A lawful basis, itemised notice, security safeguards, breach notice, rights, grievances and limits on retention | Rules 1, 2 and 17 to 21 are in force; the consent-manager rule applies from about November 2026 and most obligations from about 13 May 2027 **\[V\]** | Built to the full standard for the pilot, which falls after May 2027 on the roadmap (Section 28) |
| [DPDP Act](https://www.meity.gov.in/static/uploads/2024/06/2bf1f0e9f04e6fb4f8fef35e82c42aa5.pdf), section 9 (children) | Verifiable consent of a parent or lawful guardian; no tracking or behavioural monitoring of children and no targeted advertising, unless an exemption applies **\[V\]** | With the main obligations | Guardian consent (21.3); no location tracking, no advertising, no profiling beyond development and welfare |
| [CERT-In Directions](https://www.cert-in.org.in/PDF/CERT-In_Directions_70B_28.04.2022.pdf), 28 April 2022 | Report listed incidents within 6 hours of noticing them; keep ICT logs for 180 days within India; sync clocks to NIC or NPL time servers; name a point of contact **\[V\]** | In force | Incident runbook (21.8); logs kept in India for at least a year; time sources set in Section 23 |
| MeitY cloud empanelment | Government workloads on audited, empanelled cloud services, with data in India **\[V\]** | At procurement | Hosting choice (Section 23) |
| Aadhaar Act, section 7, and [UIDAI guidance](https://uidai.gov.in/images/UIDAI_Circular_Guidelines_on_use_of_Aadhaar_section_7_of_the_Aadhaar_Act_2016_by_the_State_Governments_25Nov_19.pdf) | Aadhaar may be required only for notified benefits, and no child may be denied a benefit for lack of it **\[V\]** | In force | Aadhaar is never required or stored (Section 17.3) |
| POCSO Act 2012, sections 19 and 21 | Anyone who knows of, or fears, a sexual offence against a child must report it to the police or the Special Juvenile Police Unit; failing to report is an offence **\[V\]** | In force | The safeguarding workflow records that a report was made but never replaces it (21.9) |
| National Sports Governance Act 2025 | A safe sport policy, grievance redress and rules for persons in positions of trust in national sports bodies **\[V\]** | Applies to national bodies | Adopted as the benchmark for the state's safeguarding features **\[A\]** |
| India AI Governance Guidelines (November 2025) | Voluntary principles for trustworthy AI **\[V\]** | Guidance | Controls in Sections 14.5 and 21.10 |
| GIGW 3.0 and accessibility rules | Accessible, secure government websites and apps **\[V\]** | Before launch | Section 13; audit before statewide rollout |

### 21.2 Roles and accountability

- **Data Fiduciary:** the Department of Sports, Government of Uttar Pradesh, acting through the Directorate of Sports **\[C\]**. It decides the purposes and is accountable under the Act.
- **Data Protection Officer and grievance officer:** a named officer in the Directorate, shown in the app and on every notice **\[C\]**. The Act requires a DPO only of Significant Data Fiduciaries, but the department should name one anyway because the data concerns children **\[A\]**.
- **Data Processors:** the implementation vendor, the cloud provider, the SMS and push providers and, from R2, the language-model host. Each signs a data processing agreement covering processing in India only, no other use, a list of sub-processors, audit rights, deletion at contract end, and breach notice to the department within 2 hours so that it can meet the 6-hour CERT-In clock **\[A\]**.
- **Institution heads:** accountable for consent forms, device custody and staff access at their institution.
- **If the department is notified as a Significant Data Fiduciary,** a DPO based in India, a yearly impact assessment and an independent audit become mandatory **\[V\]**. The plan runs an impact assessment before the pilot in any case.

### 21.3 Lawful basis and children's consent

**The question to settle before the pilot.** Section 9(3) bars tracking or behavioural monitoring of children, and guardian consent does not lift that bar; only an exemption does **\[V\]**. Whether recording a child's training, attendance, tests and wellness counts as behavioural monitoring has not been tested. The Fourth Schedule to the Rules exempts, to the extent necessary, educational institutions (for educational activities and children's safety) and the State acting in a child's interest or providing a subsidy or benefit **\[V\]**. Whether sports hostels, sports colleges and stadium programmes fall within those exemptions needs a legal opinion **\[C\]**. That opinion is a condition of gate G0 (Section 28).

**Recommended position until the opinion arrives**

1. **Guardian consent for every athlete under 18,** collected at admission. It works the same way in hostels, colleges and stadium programmes, and for athletes who receive no state benefit.
2. **An exemption, if confirmed, only for what is strictly needed,** for example welfare and safety records in residential hostels.
3. **A design that stays far from monitoring:** no location tracking, no continuous sensing or wearables in the MVP, no scoring of behaviour or character, no advertising, and no use of the data beyond athlete development, welfare and selection.
4. **Coaches' records under the employment ground** in section 7(i), for performance management **\[V\]**; whether it covers part-time honorarium coaches needs confirmation **\[C\]**.

**How verifiable guardian consent works**

1. At admission, the institution registers the athlete with the guardian's mobile number from its admission records.
2. The guardian receives an itemised notice in Hindi or English, on paper and by SMS link, as Rule 3 requires: what data, for which purposes, how to withdraw and how to complain to the Data Protection Board **\[V\]**.
3. The guardian is verified under Rule 10 against identity details the institution already holds from admission, confirmed by a one-time code to the guardian's mobile. A DigiLocker token becomes a second route when that integration arrives (INT-04, R3). Whether admission records count as reliable details needs legal confirmation **\[C\]**.
4. Consent is granular: core development records, video measurement, sharing with SAI, federations or national systems, guardian messages and research. Each can be refused or withdrawn on its own. Core records are needed for the service; without them the athlete still trains, and the institution keeps their records on paper as it does today.
5. Withdrawing is as easy as consenting: a reply through the SMS link or a request at the institution. Processing for that purpose stops within 7 days **\[A\]**, and any video is deleted.
6. Within 30 days of an athlete's 18th birthday, the app asks for their own consent **\[A\]**. Until they give it, only core records continue.
7. Every consent event is logged with the notice version, purposes, method, time and the person who recorded it (Section 11).

### 21.4 Rights and grievances

| Right under the Act | How a guardian or adult athlete uses it | Response |
| --- | --- | --- |
| A summary of the data held and how it is used (s.11) | Ask at the institution, or in the guardian view from R2 | A PDF summary within 30 days **\[A\]** |
| Correction and erasure (s.12) | The same routes; corrections go through the record's owner (coach or data officer) | Corrected or erased unless the law requires it to be kept, with the reason given |
| Grievance redress (s.13) | The grievance officer's contact is on every notice and in the app | Answered within 90 days at most (Rule 14) **\[V\]**; target 30 days **\[A\]** |
| Nomination (s.14) | A request to the grievance officer | Recorded on the athlete's record |

### 21.5 Data-flow register

The live register is kept in the admin module and reviewed at every release. Its starting entries:

| Flow | Personal data | Purpose | Basis | Who receives it |
| --- | --- | --- | --- | --- |
| Registration | Name, date of birth, sex, photo, guardian contact, institution, sport | Identify the athlete; place them against age and sex norms | Guardian consent; State benefit for hostel athletes **\[C\]** | Institution staff within scope; officials see aggregates |
| Training, attendance and tests | Sessions, attendance, results, measurements | Measure progress, flag gaps, plan training | Guardian consent, subject to 21.3 | Coach, institution and officials by scope |
| Wellness and injury | Check-ins, injury and return-to-play notes | Welfare and load management | Guardian consent | Medical roles for diagnoses; coaches see training impact only (Section 20.4) |
| Video | Images of the athlete during tests | Measure jumps and repetitions; settle disputes | Separate video consent | Processed on the phone; clips seen only by authorised reviewers |
| Competition results | Event, result, rank | Track performance against goals | Guardian consent | Coach, institution and officials |
| Coach records | Name, role, qualifications, squad outcomes, development summary | Support and evaluate coaching | Employment ground, s.7(i) **\[C\]** | The coach and their officers; never other coaches |
| Messages | Guardian mobile; short text with no health details | Alerts, reminders and consent | Guardian consent | SMS and push providers, as processors |
| National systems (R3) | Selected identity and result fields | Selection and representation | Separate consent | SAI or federation systems, under an agreement |
| Narratives (R2) | Pseudonymised numbers, no names | Plain-language summaries | Core consent; processing in India **\[C\]** | Language-model host, under contract |
| Safeguarding reports | Concern details and the people involved | Protect children | Legal duty under POCSO and the child's interest | Safeguarding officer only; police where the law requires |
| Aggregates and research | De-identified figures | Planning, evaluation and research | Not personal data once de-identified; research on identifiable data needs separate consent and ethics approval | Department; approved researchers |

### 21.6 Retention

Retention periods are set in Section 16.8. Security and access logs are kept in India for at least one year, which meets both the one-year log retention in the DPDP Rules and CERT-In's 180 days **\[V\]**. Deletion is automatic, logged and checked every month. Deleted records leave backups within 35 days **\[A\]**.

### 21.7 Security controls

| Area | Controls |
| --- | --- |
| Identity and access | Phone code plus PIN or biometric for coaches; password plus second factor for officials; role, scope, relationship and purpose checks on every request; quarterly access reviews by institution heads; logged break-glass access (Section 20) |
| Encryption | TLS 1.2 or later everywhere. Database, backups and object storage encrypted at rest, with keys in the provider's key service in India. Guardian contacts and welfare notes also encrypted field by field. SQLCipher on the phone, with keys in the Android Keystore |
| Application | OWASP ASVS Level 2 as the target **\[A\]**; static analysis, dependency and container scanning on every build; dynamic scans before each release; signed builds; secrets in a vault, never in code |
| Infrastructure | Database and workers in private networks; web application firewall at the edge; hardened base images; critical patches within 7 days and high-severity patches within 30 **\[A\]** |
| Logging and audit | Central logs in India; a tamper-evident audit chain checked daily (Section 11); clocks synced to NIC or NPL time sources |
| Devices | Screen lock enforced; app PIN; root detection; remote sign-out; video kept in the app's encrypted storage, never in the phone gallery |
| People | Security and privacy induction for every role; signed confidentiality undertakings for staff with statewide access **\[A\]** |
| Assurance | VAPT by a CERT-In-empanelled auditor before the pilot, before statewide launch, after major changes and every year; a safe-to-host certificate if the host data centre requires one **\[C\]**; accessibility audit (Section 13) |

### 21.8 Incident and breach response

Each clock runs from the moment the incident is noticed.

| Step | Who | Deadline |
| --- | --- | --- |
| Triage and contain; preserve logs | On-call engineer and vendor security lead | At once |
| Tell the department's nodal officer and DPO | Vendor | Within 2 hours **\[A\]** |
| Report to CERT-In if the incident is a listed type (data breaches, data leaks and unauthorised access are among them) | Department's CERT-In point of contact | Within 6 hours **\[V\]** |
| Tell affected guardians and adult athletes what happened, the likely impact, what is being done and what they can do | DPO | Without delay **\[V\]** |
| First notice to the Data Protection Board | DPO | Without delay **\[V\]** |
| Detailed report to the Board: facts, cause, measures taken, people affected | DPO with the vendor | Within 72 hours **\[V\]** |
| Review and fixes | Vendor and department | Within 10 working days **\[A\]** |

A breach drill runs before the pilot and twice a year after that **\[A\]**. Penalties under the Act reach ₹250 crore for failing to take reasonable security safeguards, and ₹200 crore for failing to notify a breach or to meet the obligations for children **\[V\]**.

### 21.9 Safeguarding and athlete welfare

Many athletes are boys and girls living away from home. Software cannot make them safe, but it can make concerns easier to raise and harder to ignore.

- **Raise a concern.** Athletes aged 12 and over, and guardians, can raise a concern in the app or on a published phone line. It goes to a designated safeguarding officer outside the athlete's coaching line **\[C\]**, and the coach named in it never sees it.
- **Mandatory reporting.** When a concern involves a possible sexual offence against a child, the workflow prompts the officer to report it to the police or the Special Juvenile Police Unit, as POCSO section 19 requires, and records that it was done. The platform supports that duty; it does not replace it.
- **Restricted welfare notes.** Welfare and medical notes are visible only to welfare and medical roles (Section 20.4).
- **No private coach-to-child messaging.** Messages go to guardians and to squads, never one to one between a coach and a minor.
- **Filming rules.** Video is shot only in training areas, by authorised staff on registered devices, never in changing or residential areas. Female athletes are filmed with a female staff member present where institution policy requires it **\[C\]**. Clips cannot be downloaded to personal devices.
- **Persons in positions of trust.** An officer can suspend a staff member's access at once while a concern is investigated, without deleting any record.
- **Feedback without exposure.** The termly athlete survey (FR-COA-08) has no free text and points to the concern channel instead.

### 21.10 Responsible AI controls

Section 14.5 sets out the full lifecycle. These are the controls that matter for compliance.

- **People decide.** No selection, retention, appraisal or disciplinary decision is made by a model. Every flag shows its reasons and can be challenged.
- **Prohibited uses:** face recognition, emotion or personality inference, predicting an individual child's adult performance, and any use of athlete data for advertising.
- **Fairness checks** by sex, age group, district and Facility Index band before each model release and every quarter (Section 15.11).
- **Model cards and change logs** for every model, with validation results shared with the department.
- **Language models (R2)** see pseudonymised numbers only, and their figures are checked before display (NAR-04).

### 21.11 Compliance checklist by gate

| Item | Owner | Gate |
| --- | --- | --- |
| Legal opinion on section 9(3), the Fourth Schedule and the basis for each flow | Department's legal adviser and DPO | G0 |
| Data protection impact assessment | Vendor and DPO | G0, refreshed at G2 |
| Ethics approval for the video validation study with minors | A partner university's ethics committee **\[C\]** | G0 |
| Notices and consent forms in Hindi and English, approved | DPO | G1 |
| Data processing agreements with every processor | Department | G1 |
| VAPT, plus a safe-to-host certificate if required | CERT-In-empanelled auditor | G1 |
| CERT-In point of contact named; time sync verified | Department and vendor | G1 |
| A safeguarding officer for each pilot institution | Directorate | G1 |
| Breach drill | Vendor and DPO | G2 |
| Accessibility audit (GIGW 3.0, WCAG 2.1 AA) | Auditor | G2 |
| Repeat VAPT and impact assessment before statewide launch | Vendor | G3 |

## 22. Analytics, Reporting and Performance Measurement

Measurement works at three layers. Operational reports replace paper for institutions and districts. Programme KPIs tell the Directorate whether athletes are developing. Product analytics tell the product team whether the tool is used and useful. A staggered district rollout also lets an independent evaluator measure the platform's real impact.

### 22.1 Standard reports

| Report | From and to | Frequency | Contents | Format |
| --- | --- | --- | --- | --- |
| Institution monthly report | Institution head to district officer | Monthly | Enrolment, attendance, sessions, tests, competitions and medals, status mix, open cases, data quality. Mirrors the current paper format **\[C\]** | Bilingual PDF |
| District monthly summary | District officer to division and Directorate | Monthly | Institution funnel plot, coverage, deadline performance, talent pipeline, verification backlog | PDF and web |
| State quarterly review | Directorate to Sports Department | Quarterly | Statewide KPIs and trends, district attention list, talent pipeline, relative-age mix, facility gaps, coach development distribution (Release 2) | PDF and slides export |
| Athlete progress report | Coach to athlete and guardian | Each assessment cycle | Percentiles, progress, next targets, attendance; plain-language summary in Release 2 | Bilingual PDF |
| Coach development pack | District officer with coach | Twice a year | Development summary, context, notes, plan | PDF |
| Selection evidence pack | Directorate to panel | Per selection | Candidate comparisons with context and uncertainty | PDF |
| Data-quality report | MIS cell | Monthly | Scores by institution, open issues, verification rates | Web |
| Official statistics | Directorate | On demand | Standard figures with definitions, for questions from the government or the legislature and RTI replies; aggregates only, never personal data | Excel and PDF |

### 22.2 Programme KPIs

| KPI | Definition | Target | Owner |
| --- | --- | --- | --- |
| Athlete coverage | Enrolled athletes with a State Athlete ID and a baseline assessment ÷ enrolled athletes | ≥ 95% | Institution head |
| Assessment currency | Athletes assessed in the last 100 days ÷ active athletes | ≥ 90% | Institution head |
| On-track rate | Athletes On track ÷ athletes with a status | Tracked; no target in year 1 | Directorate |
| Stall recovery | Stalled athletes back to On track or Watch within 2 cycles ÷ stalled athletes | ≥ 60% | Coach and institution head |
| Time to action | Median days from alert to first documented action | ≤ 7 days | Coach |
| Deadline compliance | Cases actioned within their deadline ÷ cases | ≥ 85% | District officer |
| Athlete retention | Hostel and college athletes still enrolled after 12 months, excluding graduation ÷ those enrolled at the start | Baseline in pilot, then +10 points | Institution head |
| Level progression | Athletes who move up a competition level within 12 months ÷ eligible athletes | Baseline in pilot | Directorate |
| Talent review | Watchlist entries reviewed within 30 days ÷ entries | 100% | District officer |
| Relative-age ratio | Q1 births ÷ Q4 births among selected athletes | Falls towards 1.0 | Directorate |
| Coaching support | Coaches with an agreed development plan ÷ coaches due a review | 100% | District officer |
| Data quality | Median Institution Data Quality Score | ≥ 85 | MIS cell |
| Medals (lagging, context only) | State and national medals per 100 athletes | Reported, not targeted | Directorate |

Medals stay in the reports as context but never become a target. Targeting them would bring back the incentives this product is designed to remove.

### 22.3 Product analytics

- **Self-hosted event logging only.** No third-party trackers. Events carry a pseudonymous user ID, role, institution type, event name, timestamp and app version, and never athlete data.
- **Adoption:** weekly active coaches, the share of scheduled sessions logged, the share of due tests completed, and video-test uptake at pilot sites.
- **Efficiency:** time on task for attendance, test entry and case handling; sync failures; time spent offline.
- **Usefulness:** alert usefulness ratings, cases closed with outcomes, report generation time.
- **Satisfaction:** a quarterly SUS survey in the app; support tickets by category.

### 22.4 Measuring impact

The statewide rollout is staggered by district (Section 24). That makes a stepped-wedge evaluation possible: districts that join later act as comparisons for those that join earlier, and every district still receives the platform.

- **Outcomes:** stall recovery, retention, level progression and time to action, before and after onboarding.
- **Method:** difference-in-differences across onboarding waves, under an analysis plan registered before rollout.
- **Evaluator:** an independent academic partner, for example a university sports-science or public-policy department **\[C\]**.
- **Caveat:** lagging outcomes such as national medals take years. Early evaluation relies on leading indicators.

### 22.5 Metric governance

- **One metric catalogue** defines every KPI once: definition, formula, owner and version. Dashboards, reports and the Release 3 question-answering feature all read from it.
- **Changes are versioned,** and every chart shows the version of the definition it uses.
- **Disputes** about a figure go to the MIS cell, which traces it to source records through lineage (FR-ANL-09).

## 23. Deployment and Infrastructure

The deployment is deliberately plain: containers, one managed PostgreSQL, object storage and a second Indian region for recovery. Everything is described as code, so the state can move it to another empanelled provider or to its own data centre without a rewrite.

### 23.1 Hosting options

MeitY empanels cloud services after an STQC audit, for five years at a time, with data kept in India. Departments buy them through GeM or a bid, directly from the provider, through a managed service provider or through a systems integrator **\[V\]**. The AMBUD portal listed 30 providers in December 2026. They include global providers with Indian regions, such as AWS (Mumbai and Hyderabad, empanelled until 31 March 2029), and Indian providers such as Yotta, ESDS, CtrlS, Sify, NxtGen and RailTel **\[V\]**. The services each provider has empanelled must be checked on AMBUD at procurement **\[C\]**.

| Option | Strengths | Weaknesses | Recommendation |
| --- | --- | --- | --- |
| A. A MeitY-empanelled cloud in two Indian regions | Managed PostgreSQL, object storage and load balancers; recovery in a second region; quick to set up; bought through GeM | Recurring charges; needs cloud skills in the vendor team | **Recommended \[A\]** |
| B. UP State Data Centre | State-run; may be required for state data **\[C\]** | Managed databases, object storage, a recovery site and lead times all need confirming **\[C\]** | The fallback. Ask the IT and Electronics Department at G0 |
| C. Production on cloud, encrypted backups at the State Data Centre | Gives the state its own copy | Two environments to run | Take it if the department wants a state-held copy |

Indian region pairs exist at every major provider: AWS Mumbai and Hyderabad; Azure Pune, Chennai, Mumbai and Hyderabad; Google Cloud Mumbai and Delhi; Oracle Mumbai and Hyderabad **\[V\]**.

### 23.2 Environments

| Environment | Purpose | Data | Used by |
| --- | --- | --- | --- |
| Development | Day-to-day engineering | Synthetic | Vendor engineers |
| Test | Automated and manual testing | Synthetic | Vendor QA |
| Staging | A copy of production for release checks and user acceptance testing | Synthetic; de-identified samples only with DPO approval | Vendor, department testers |
| Production | The live service | Real | Users, by role |
| Recovery | Warm standby in a second Indian region | Real, replicated | Operations staff only |
| Demo and training | Stakeholder demos, master-trainer sessions, hackathon judging | Synthetic only, reset every night | Anyone given the link |

Real personal data never leaves production and recovery. The demo dataset covers 6 districts, 24 institutions, 1,200 athletes, 60 coaches and 18 months of records, with planted stories (a stalled athlete, an injury flag, a coach whose squad improves against the odds) for walkthroughs. One command builds it on a single machine (Appendix C).

### 23.3 Production sizing

Sizes are starting points to check in load tests (Section 26) **\[A\]**.

| Component | Pilot: 3 divisions, 12 to 15 institutions | Statewide: up to 200,000 athletes and 1,000 concurrent users |
| --- | --- | --- |
| Django API | 2 containers, 2 vCPU and 4 GB each | 2 to 6 containers, 4 vCPU and 8 GB each (Section 25) |
| PowerSync | 1 instance, 2 vCPU and 4 GB | 2 instances, 4 vCPU and 8 GB each |
| Workers | 2 containers | 4 to 8 containers, one pool per queue |
| PostgreSQL | Managed, 2 vCPU and 4 GB, standby in a second zone, 100 GB | Managed, 8 vCPU rising to 32 (Section 25), plus a read replica; 500 GB to 1 TB |
| Redis | One small managed node | Managed, with a replica |
| Object storage | 0.5 TB | Under 2 TB. Even if every clip were uploaded (30,000 athletes at video sites, 2 test days a year, 3 clips of 8 MB), that would be about 1.4 TB a year, kept 12 months. Only flagged and sampled clips are uploaded, so real use is far lower |
| Monitoring | One machine, 2 vCPU and 8 GB | Two machines |

Containers run on the provider's managed Kubernetes where it is part of the empanelled services; otherwise on virtual machines managed with Ansible. Nothing in the design needs Kubernetes.

### 23.4 Build and release

The code lives in a repository the state controls, such as a self-hosted GitLab in the state's cloud account **\[A\]**. Infrastructure is described in OpenTofu and Ansible.

1. Every change runs linting, unit and integration tests, static analysis, dependency, container and secret scanning (Section 26).
2. A passing main branch builds signed container images and deploys to staging automatically.
3. End-to-end tests and smoke checks run on staging.
4. A release manager approves each production release. The release rolls out instance by instance, with automatic rollback if health checks fail.
5. Web and API releases ship every two weeks; the app ships monthly through a staged Play rollout (10%, then 50%, then everyone). Hotfixes ship when needed. Releases pause during state trials and major competitions **\[A\]**.

**Rules that keep offline phones working**

- **Old app versions keep syncing.** The API accepts every app version released in the last 90 days **\[A\]**. The sync handshake names a minimum version, and the app asks for an update without losing queued records.
- **Database changes go in two steps.** Columns are added first and removed only after every supported app version has stopped using them.
- **Model packs ship separately** from app releases, versioned, with a remote switch per phone model (Section 14).
- **Norm tables and test protocols are versioned data,** so a correction reaches phones at the next sync.

### 23.5 Backups, recovery and time

- Backups and recovery meet RPO ≤ 15 minutes and RTO ≤ 4 hours, with quarterly restore tests and recovery drills twice a year (Sections 12 and 25).
- Backups are encrypted, held in a second Indian region and locked against deletion for 35 days **\[A\]**.
- All servers take their time from NIC or NPL NTP servers, or servers traceable to them, as CERT-In requires **\[V\]**. Phones record both device time and server receipt time, so a wrong phone clock cannot reorder records.

### 23.6 Field equipment and connectivity

The app runs on the minimum device in Section 12. Equipment is bought once per institution; prices are indicative and exclude GST **\[A\]**.

| Item | Who gets it | Purpose | Indicative cost |
| --- | --- | --- | --- |
| The coach's own Android phone, or a state phone where a coach has none | Every coach | Daily use of the app | ₹0 for own phones; ₹12,000 to ₹15,000 per state phone |
| Video kit: a phone that passed the validation study at 120 frames a second or more, a tripod, a floor marker mat for camera placement, a power bank | Each video site | Jump and repetition measurement | ₹25,000 to ₹35,000 |
| Test equipment for the State General Battery (Appendix B) | Each institution that lacks it | Standard tests | ₹10,000 to ₹20,000 |
| A shared, managed Android tablet | Each institution | Test-day station and shared entry with personal PINs | ₹15,000 to ₹25,000 |
| Mobile data allowance | Every coach | Sync and updates | ₹200 to ₹300 a month |
| Wi-Fi at hostels and colleges where missing | Residential institutions | Video uploads and app updates | Existing department contracts **\[C\]** |

Text records are small, so daily sync costs little data; the app download is under 40 MB and the model pack under 15 MB (Section 19). Video uploads wait for Wi-Fi by default.

### 23.7 Operations and service levels

The vendor runs production under a service agreement with the department **\[A\]**. Service-level objectives are 99.5% monthly availability and 99% sync success (Section 25).

| Priority | Example | First response | Service restored |
| --- | --- | --- | --- |
| P1 | Production down; a breach suspected | 30 minutes, at any hour | 4 hours |
| P2 | Sync failing across a district; dashboards down | 2 working hours | 1 working day |
| P3 | A feature broken, with a workaround | 1 working day | 5 working days |
| P4 | A question or a minor defect | 2 working days | The next release |

The helpdesk, master trainers and district support that sit in front of this are described in Section 24.

## 24. Rollout, Adoption, Training and Change Management

The platform succeeds only if coaches use it every day, and coaches have the least time and the least formal power in the system (Section 6). Rollout therefore follows three rules. **Replace, don't add:** every screen retires a paper register or a report. **Train close to the field:** coaches learn from people they know, in their own district and in Hindi. **Go wave by wave:** each wave starts only when the one before it has worked.

### 24.1 Rollout waves

Uttar Pradesh has 18 divisions and 75 districts **\[V\]**. After the pilot, whole divisions join in waves, with every institution in a district joining together. The independent evaluator randomises the order of divisions within strata (region, number of residential institutions), which makes the stepped-wedge evaluation in Section 22.4 credible **\[A\]**.

| Wave | Months | Scope | Starts when | Ends when |
| --- | --- | --- | --- | --- |
| Pilot | 7 to 9 | 12 to 15 institutions in 3 divisions: hostels, a sports college and district stadiums | Gate G1 passed | Gate G2 passed (Section 30.1) |
| Wave 1 | 10 to 11 | The rest of the 3 pilot divisions | G2 passed; government order issued (24.4) | At least 80% of coaches active weekly, 6 weeks after go-live **\[A\]** |
| Wave 2 | 12 to 13 | 5 more divisions | Wave 1 at target; no open P1 or P2 incidents | As for Wave 1 |
| Wave 3 | 14 to 15 | 5 more divisions | Wave 2 at target | As for Wave 1 |
| Wave 4 | 16 to 17 | The last 5 divisions | Wave 3 at target | As for Wave 1 |
| Review | 18 | Statewide | All waves live | Gate G3 passed |

**Before any institution goes live,** the following must be in place:

1. a named nodal officer in the district;
2. master trainers certified;
3. phones, tablets and kits delivered and enrolled;
4. consent forms collected;
5. rosters imported from Khel Sathi exports or spreadsheets (Section 16.6);
6. a test day booked within the first month.

**Parallel running.** Paper and app run side by side for 4 weeks. Paper stops once at least 95% of attendance has been recorded in the app for 2 weeks in a row **\[A\]**.

### 24.2 Training cascade

| Level | Who | Trained by | Format | Length |
| --- | --- | --- | --- | --- |
| Core team | Directorate product owner, vendor trainers | Vendor | Full product and admin training | 3 days |
| Master trainers | About 100: one per district, plus one for each sports college and hostel cluster, chosen from confident coaches and district staff **\[A\]** | Core team | Classroom and field practice, with a certification test | 2 days |
| Coaches | Every coach in the wave | Master trainers, at their own stadium or hostel | Hands-on, at most 15 per session, ending with a practice test day | Half a day, plus a 1-hour refresher at week 3 |
| Wardens and medical staff | Staff at residential institutions | Master trainers | Welfare, injury and consent screens | 1 hour |
| Officials | Regional and district sports officers, Directorate staff | Core team | Dashboards, alerts, reports and the review queues | 2 hours |

**Materials:**

- Hindi first, with English alongside.
- Videos of 2 to 3 minutes inside the app.
- Printed quick cards for each screen.
- A practice mode with synthetic athletes, so coaches can try things without fear of breaking real records.
- Guided first-run steps.

District WhatsApp groups may share tips, but never athlete data (Section 21).

### 24.3 Support

| Level | Channel | Handles |
| --- | --- | --- |
| 0 | In-app help, videos, FAQs | How-to questions |
| 1 | The district master trainer, and a Hindi helpline run by the vendor from 9 am to 6 pm, Monday to Saturday **\[A\]** | Sign-in, sync, simple errors; device swaps |
| 2 | Vendor support team | Data corrections, configuration, defects |
| 3 | Engineering | Incidents and fixes, within the service levels in Section 23.7 |

**Hypercare.** Each wave gets 4 weeks of extra support. A field coordinator for each division visits every institution in weeks 1 and 3, and the nodal officer joins a short daily call in the first two weeks. Support tickets are tagged by screen, so the product team can see where people struggle.

### 24.4 Government order and the paper it retires

A government order issued before Wave 1 makes the change official **\[C\]**. It should say that:

1. In onboarded institutions, the platform is the record of attendance, training, tests and competition results.
2. The paper registers and spreadsheets listed below stop after the parallel run.
3. Monthly reports to districts and the Directorate come from the platform, and no separate paper or WhatsApp report is requested.
4. Data entry counts as duty time for departmental and part-time coaches.
5. Institution heads are responsible for consent forms and safeguarding duties (Section 21).

| Paper format today | Replaced by | From |
| --- | --- | --- |
| Daily attendance register, which also supports diet allowance and stipend claims | Attendance in the app, with a monthly allowance report | Pilot |
| Training diary or session log | Session log (FR-TRN) | Pilot |
| Fitness and trial test sheets | Test day and results (FR-ASM, FR-VID) | Pilot |
| Competition result sheets and certificates file | Competition results (FR-CMP) | Pilot |
| Monthly progress report to the district and Directorate | Generated report (Section 22.1) | Pilot |
| Injury and medical register | Injury and return-to-play records (Section 20.4) | Pilot |
| Annual hostel review and retention forms | Evidence pack and review workflow | R2 |

The list is the product team's assumption **\[A\]**. The Phase 0 inventory (Section 16.6) confirms which formats exist at each kind of institution.

### 24.5 Barriers and responses

| Barrier | Response |
| --- | --- |
| "It is more work." | Under 2 minutes a day; registers and reports it replaces really stop; bulk entry for whole squads |
| "The data will be used against me." | Coach development summaries support development in R1 and are never an appraisal score; coaches see their own data first; context adjustment and an appeal route (Section 15) |
| Low confidence with phones | Hindi screens, large touch targets, practice mode, a peer master trainer nearby |
| No smartphone, or no data | State phones where needed; a monthly data allowance not tied to activity (Section 23.6) |
| Weak connectivity | Offline by design |
| Officials still ask for paper or WhatsApp reports | The government order; generated reports; officials trained on dashboards |
| Guardians worry about video and data | Hindi notice and leaflet; granular consent; guardian view from R2 |

**Recognition, not targets.** Each month the Directorate recognises the districts and institutions with the best Data Quality Scores and the master trainers whose districts reach their targets. Recognition never depends on athlete results, which would invite gaming.

### 24.6 Academic partner

A partnership with Major Dhyan Chand Sports University in Meerut, or another university, is proposed for four tasks **\[C\]**:

1. running the video validation study, under its ethics committee;
2. co-certifying the master-trainer course;
3. building state norms from de-identified data, under a data-sharing agreement;
4. advising on, or carrying out, the independent evaluation in Section 22.4.

No such partnership exists yet; the Directorate would need to agree it at G0.

## 25. Scalability and Reliability

The load is small by cloud standards. Even the design ceiling of 200,000 athletes and 1,000 concurrent users fits one well-tuned PostgreSQL primary with a read replica. So the system scales up before it scales out and keeps its moving parts few. Reliability comes from offline-first clients, tested backups and graceful degradation, not from complex distributed systems.

### 25.1 Load model

Planning figures **\[A\]**: 250 training days a year, 4 assessment cycles of about 10 tests each, and 10% of video clips uploaded for verification.

| Measure | Pilot (Month 9) | Statewide (Month 18) | Design ceiling (NFR-SCL-01) |
| --- | --- | --- | --- |
| Athletes | 2,000 | 25,000 | 200,000 |
| Coaches | 100 | 1,000 | 5,000 |
| Institutions | 15 | 300 | 1,000 |
| Attendance rows a year | 0.5 million | 6.3 million | 50 million |
| Test results a year | 80,000 | 1 million | 8 million |
| Video uploaded a year | about 50 GB | about 0.6 TB | about 5 TB |
| Peak concurrent users | 50 | 300 | 1,000 |
| Peak API requests a second | about 5 | about 50 | about 200 |

### 25.2 How it scales

- **API:** stateless containers behind a load balancer, scaled from 2 to 6 instances.
- **Database:** scale the primary vertically (8, then 16, then 32 vCPU). Analytics and reports read from the replica. Attendance and results are partitioned by month, with connection pooling in front.
- **Workers:** separate queues for sync processing, analytics, reports and notifications, each scaled by queue depth.
- **Analytics:** incremental recomputation after each sync for the affected athletes only; nightly aggregates; Bayesian models weekly or quarterly on a separate CPU worker. No GPU is needed for the MVP.
- **Static content:** web assets, norm tables and protocol packs are versioned files served from a CDN or edge cache.
- **Video:** analysed on the phone. Uploads go straight to object storage through pre-signed URLs. Server-side video models in Release 2 run on a separate worker pool where a GPU is optional.
- **Sync:** background sync with random jitter, batched and compressed, so all devices don't hit the server at 6 pm together.

### 25.3 How it stays up

| Mechanism | Detail |
| --- | --- |
| Offline-first clients | A server outage never stops field work; devices queue changes and catch up |
| High availability | At least 2 API instances in separate zones; database standby with automatic failover; cache replica |
| Backups | Daily full backups plus continuous log archiving (RPO ≤ 15 min); versioned object storage; copies in a second Indian region; quarterly restore drills |
| Disaster recovery | Warm standby in a second Indian region or data centre (RTO ≤ 4 h); drills twice a year |
| Graceful degradation | A failed analytics run leaves the last good results on screen with their timestamp; if SMS fails, push and in-app notices continue; if a language model is unavailable, template text replaces narratives |
| Safe writes | Idempotency keys on every write; each sync batch is processed exactly once |
| External dependencies | Rate limits, timeouts and circuit breakers on SMS, WhatsApp and model endpoints |
| Safe change | Rolling or blue-green deploys; backward-compatible migrations (expand, then contract); feature flags; staged Play Store rollouts at 5%, 20% and 100% |
| Observability | Service objectives for availability (99.5%), sync success (99%) and p95 latency, each with an error budget and alerting to the on-call engineer |

### 25.4 Capacity triggers

| Signal | Threshold | Action |
| --- | --- | --- |
| Database CPU | Above 60% for a week | Move up one instance size |
| Replica lag | Above 30 s | Investigate heavy queries; add a second replica |
| Queue latency | Above 5 minutes | Add workers for that queue |
| Storage used | Above 70% | Expand storage; review retention jobs |
| p95 API latency | Above target for 3 days | Profile and fix before adding hardware |

## 26. Testing and Quality Assurance

Quality is proven in four places: the code, the models, the field and compliance. Nothing reaches statewide rollout without a 12-week field pilot in which real coaches meet the usability, data-quality and reliability gates below.

### 26.1 Test layers

| Layer | What is tested | Tools (open source) | Gate |
| --- | --- | --- | --- |
| Unit | Domain logic, analytics formulas (LMS, conditional progress, RCI, status rules), permission checks | pytest, Jest | ≥ 80% coverage on domain and analytics code |
| Property-based | Analytics invariants, for example that a percentile always rises with a better value | Hypothesis | No failing properties |
| Integration | API, database, queues and the sync protocol together | pytest with Testcontainers | All pass |
| Contract | OpenAPI specification against the running API; mobile against the API | Schemathesis | No breaking changes without a version bump |
| End-to-end | The nine journeys in Section 10 | Playwright (web), Maestro (mobile) | All critical journeys pass |
| Offline and sync chaos | Airplane-mode toggling, app killed mid-sync, clock skew, conflicting edits, a 30-day offline backlog, poor-link shaping | Device lab with network shaping | Zero data loss |
| Performance | Load at twice statewide targets; page-weight budgets; low-end phones | k6, Lighthouse, device lab | NFR-PERF targets met |
| Security | Static analysis, dependency, container and secret scanning, dynamic scanning, mobile analysis; penetration test before go-live and every year | Semgrep, Trivy, OWASP ZAP, MobSF; CERT-In empanelled auditor **\[C\]** | No open critical or high findings |
| Accessibility | Automated rules in CI; manual audits with NVDA and TalkBack in Hindi and English; keyboard-only flows | axe-core | WCAG 2.1 AA |
| Localisation | String coverage; pseudo-localisation for truncation; review by native speakers | CI checks | 100% coverage; no truncation |
| Data migration | Dry runs on real legacy files; reconciliation counts | Import tool reports | Counts reconcile |
| Privacy | Payload inspection for identifiers sent to external endpoints; deletion jobs verified | Proxy inspection, job tests | No identifiers leave; deletions verified |

### 26.2 Analytics and AI validation

| Component | Method | Acceptance threshold |
| --- | --- | --- |
| Norm tables | Fit diagnostics (worm plots, Q-Q plots of z by age band); calibration on held-out data | Each decile holds 10% ± 2% of held-out results |
| Conditional progress and stall detection | Simulation with synthetic athletes carrying known injected stalls; then coach ratings in the field | Sensitivity ≥ 80% for true stalls of −1.0 SD; false-positive rate ≤ 10%; ≥ 70% of field alerts rated useful |
| Status rules | Every boundary unit-tested; 200 cases classified by sports scientists | ≥ 90% agreement |
| Talent signal | Back-test where history exists; stability between cycles; fairness distribution checks | Stable ranks between consecutive cycles (Spearman ≥ 0.7) **\[A\]**; disparities explained |
| Coach Development Index (Release 2) | Simulation-based calibration (recover known coach effects); sensitivity and leave-one-out analyses; review by an independent statistician before first use | 80% intervals contain the true effect 75% to 85% of the time |
| Video jump height | Against a jump mat or force plate: ≥ 100 jumps, ≥ 3 phone models, varied light | Mean absolute error ≤ 2.0 cm; Bland-Altman bias within ±1.0 cm; ICC ≥ 0.95 |
| Video repetition count | ≥ 200 recorded sets | Exact count on ≥ 95% |
| Data-quality detectors | Seeded errors: unit mistakes, duplicates, fabricated patterns | ≥ 90% detected |
| Result-sheet extraction (Release 2) | ≥ 500 real result sheets | ≥ 95% field accuracy; 100% human-confirmed |
| Voice notes (Release 2) | ≥ 300 Hindi and Hinglish notes from coaches | ≥ 85% of fields extracted correctly |
| Narratives (Release 2) | 300 generated summaries | 100% numeric fidelity (automated); Hindi fluency and tone ≥ 4 of 5 from three native reviewers; no judgemental phrasing in the sample |

### 26.3 Field pilot and user acceptance

- **Sites:** 12 to 15 institutions across 3 divisions, mixing hostels, a sports college, a Centre of Excellence and district stadiums, urban and rural, with strong and weak connectivity.
- **Duration:** 12 weeks (Phase 2), with releases every two weeks.
- **Scripts:** user acceptance scripts per role, based on the journeys in Section 10.
- **Exit gates:** coach SUS ≥ 75; task success ≥ 90%; sessions logged ≥ 85%; sync success ≥ 99%; zero data-loss incidents; Data Quality Score ≥ 85 by Month 3.
- **Feedback:** in-app feedback, weekly calls with champion coaches, and a fortnightly review with the Directorate product owner.

### 26.4 Release gates

- **Definition of done:** tests pass and coverage holds; accessibility checks pass; translations complete; security scans clean; documentation and demo data updated.
- **Go or no-go:** a release-readiness review with the Directorate product owner before every production release.

### 26.5 Defect severity

| Severity | Definition | Response and resolution |
| --- | --- | --- |
| P1 | Data loss, security breach or full outage | 1 h and 8 h; root-cause analysis within 5 days |
| P2 | A major function broken with no workaround | 4 h and 2 days |
| P3 | A minor defect or one with a workaround | 1 day and 7 days |

## 27. Risks, Limitations and Mitigation Strategies

The two risks most likely to sink the product are human, not technical. Coaches may not adopt it, and data may be gamed once it is used to judge people. Both are addressed in the design: coaches gain first, verification is built in, and the coach index stays out of appraisal until its method is proven. The largest-impact risk is a breach of minors' data, which the security and privacy controls in Sections 20 and 21 address.

&#91;embedded content: Ratings from the register in Section 27.1\]

Read it from the shaded cell: R1 and R2 are the only risks rated both likely and high-impact, which is why adoption and verification shape the whole design. R4 and R16 sit apart at bottom right: unlikely, but so severe that their controls must be in place from the pilot onward.

### 27.1 Risk register

Likelihood and impact: **H** high, **M** medium, **L** low (**VH** very high impact).

| ID | Risk | L | I | Mitigation | Owner |
| --- | --- | --- | --- | --- | --- |
| R1 | Coaches do not adopt the app (burden, distrust, low digital confidence) | H | H | Coach-first features; under 2 minutes a day; co-design; champion coaches; government order retiring paper registers; recognition for good data; weekly adoption tracking | Directorate and product lead |
| R2 | Results are inflated or invented, especially once outcomes are used to judge coaches | H | H | Plausibility checks; video or witness evidence for exceptional results; random audit retests by district officers; visible Data Quality Scores; coach index kept out of appraisal in year 1; several outcome measures, not one | MIS cell |
| R3 | Coaches or their associations challenge the coach index | M | H | Published method; consultation before launch; intervals, never rankings; coach notes and appeals; governance committee; independent statistical review | Directorate |
| R4 | Breach of minors' personal data or video | L | VH | Encryption, minimisation, on-device video analysis, least privilege, audits, privacy impact assessment, incident response plan (Section 21) | Security lead and DPO |
| R5 | Gaps in legal basis or consent under the DPDP Act | M | H | Legal review in Phase 0; verifiable guardian consent; Hindi notices; a named DPO | Directorate legal |
| R6 | Poor connectivity and unsuitable devices | H | M | Offline-first design; equipment kits; data allowance; paper fallback for test days | Product lead |
| R7 | Procurement or funding delays | M | H | Phased procurement; GeM for hardware and cloud; small Phase 0 budget; open-source stack | Sports Department |
| R8 | Early norms are unreliable (cold start) | H | M | Provisional labels; pooled baselines; quarterly refits in year 1; no high-stakes use until norms are stable | Analytics lead |
| R9 | Experts lack time to curate benchmarks and focus-area rules | M | M | Start with 4 to 6 priority sports; committee deadlines; benchmarks derived automatically from historical results for expert review | Sport technical committees |
| R10 | Biased flags by sex, district or birth quarter | M | H | Maturity adjustment; fairness audits each cycle; human review before action | Analytics lead |
| R11 | Users over-trust scores ("the computer says") | M | M | Training; uncertainty always shown; explanations; decisions need a written human reason | Training lead |
| R12 | Transfers and turnover of coaches and officers | H | M | Position-based accounts; handover workflow; recurring training; in-app help | MIS cell |
| R13 | Vendor lock-in or weak handover | M | H | Code in a state-owned repository; open-source components; documentation; exit clause; knowledge transfer to a state product team | Sports Department |
| R14 | National integrations (SAI, KIRTI, DigiLocker) unavailable | M | L | Product stands alone; integrations in Release 3; standard identifiers | Product lead |
| R15 | Language-model text misstates facts | M | M | Number-matching check; template fallback; coach approval; Release 2 only | Analytics lead |
| R16 | Video of minors is misused | L | VH | Purpose consent; on-device processing; no downloads; watermarks; access logs; safeguarding policy for filming **\[C\]** | Directorate and DPO |
| R17 | Scope creep delays the MVP | H | M | MVP discipline; change-control board; published roadmap | Product lead |
| R18 | Administrative priorities change | M | H | Visible pilot wins; government order; platform built into routine reporting; champions at each level | Directorate |
| R19 | Video measurement is inaccurate on low-end phones or in poor light | M | M | Frame-rate and exposure checks; capture guidance; coach confirmation; validated device list; manual entry fallback | ML lead |
| R20 | No approved data-residency path for language models | M | L | Language-model features are optional (Release 2); self-hosted fallback; templates | Architecture lead |

### 27.2 Known limitations

- **The platform measures what can be measured.** Physical tests and results are captured well. Tactical intelligence, psychology and coachability are not, apart from coach notes.
- **Early insight is thin.** The first two assessment cycles give limited progress information, and norms are provisional.
- **Coach effects explain only part of athlete progress.** Many drivers sit outside a coach's control, so the index is evidence for a conversation, not a verdict.
- **Youth talent prediction is inherently uncertain.** The talent signal is a screening aid.
- **Video covers specific tests only.** Release 1 does not analyse technique.
- **Checks reduce fabrication; they cannot eliminate it.** Honest data still depends on culture and supervision.

## 28. Roadmap

Month 1 is the month the department issues the work order **\[A\]**. If that is February 2027, the pilot runs from August to October 2027, after the main DPDP obligations begin in May 2027. Statewide rollout then completes by July 2028 and Release 3 by January 2029. Every phase ends at a gate with written pass criteria (Section 30.1); a phase that misses its gate is extended or rescoped, never skipped.

**Before Month 1.** The 24-hour hackathon build on 8 and 9 December 2026 produces the demo slice in Appendix C: the core loop on synthetic data. It is a prototype for judging and for stakeholder conversations, not the MVP.

### 28.1 Timeline

&#91;embedded content: Delivery roadmap · 6 phases over 24 months, 4 gates\]

Release 2 is built while the first rollout waves go live, so later waves receive a more complete product. Release 3 starts before the statewide review at Month 18.

### 28.2 Phases

| Phase | Months | Goal | Main outputs | Gate |
| --- | --- | --- | --- | --- |
| 0. Discovery and spikes | 1 to 2 (8 weeks) | Confirm the problem, the test battery, the law and the riskiest technology | Field research at 6 institutions; paper-format inventory; State General Battery signed off; legal opinion; hosting decision; video and sync spikes; clickable prototype tested with coaches | G0 |
| 1. MVP build | 3 to 6 | Build and test the 72 Must requirements | Coach app, web console, analytics and alerts in Hindi and English; security, performance and accessibility audits; training material; pilot data migrated; full video validation study | G1 |
| 2. Pilot | 7 to 9 | Prove daily use and value in real institutions | 12 to 15 institutions in 3 divisions; weekly fix releases; baseline and outcome measures | G2 |
| 3. Scale and Release 2 | 10 to 18 | Go statewide in four waves while building Release 2 | Waves 1 to 4 (Section 24); Release 2 (Section 29.4); impact evaluation starts | G3 |
| 4. Release 3 | 16 to 24 | National integration and advanced analytics | Release 3 (Section 29.4) | Annual review |

### 28.3 Phase 0, week by week

| Weeks | Work |
| --- | --- |
| 1 and 2 | Kick-off with the Directorate; stakeholder interviews; field visits begin; legal brief sent to the department's adviser; hosting options paper to the IT and Electronics Department; ethics application lodged |
| 3 and 4 | Field research continues; paper-format inventory; test battery workshop with the state technical committee; video spike on adult volunteers at a sports college, with their consent |
| 5 and 6 | Two rounds of prototype testing with coaches; sync spike on PowerSync; sources for norms identified; impact assessment drafted |
| 7 and 8 | Battery and protocols signed off; legal opinion received; hosting decided; backlog re-scored with stakeholders; G0 review |

The video spike uses adults so that it does not wait for ethics approval. The full validation study with children (FR-VID-02: at least 100 jumps on at least 3 phone models) runs in Months 3 to 5, once approval is in hand.

### 28.4 Critical path and dependencies

| Dependency | Blocks | Needed by | Owner |
| --- | --- | --- | --- |
| Legal opinion on children's data (Section 21.3) | Consent design, notices, pilot | End of Month 2 | Department |
| Test battery and protocols signed off | Norms, test screens, kit lists | End of Month 2 | State technical committee |
| Hosting procured, through GeM or the State Data Centre | Staging and production environments | Month 4 **\[C\]** | Department |
| Phones, tablets and kits for the pilot ordered | Pilot go-live | Ordered in Month 4, delivered by Month 6 | Department |
| Access to Khel Sathi exports | Roster import | Month 5 **\[C\]** | Department |
| Ethics approval for the validation study | Video validation, G2 | Month 3 | Academic partner **\[C\]** |
| Pilot institutions, nodal officers, master trainers and safeguarding officers named | Training and go-live | Month 5 | Directorate |
| Government order (Section 24.4) | Wave 1 | Month 9 | Department |

### 28.5 Delivery team

The vendor team for Phases 0 to 2 is about 11 people **\[A\]**: a product manager, a product designer with Hindi UX experience, two backend engineers, two mobile engineers (React Native and Kotlin), a frontend engineer, a statistician or data scientist, a computer-vision engineer, a QA engineer, and a DevOps and security engineer. On the department's side it needs a product owner with authority to decide scope, a field coordinator, and time from the technical committee. From Phase 3 the vendor team grows by two field coordinators and a support lead for the rollout, then shrinks to a maintenance team of about six after Month 24 **\[A\]**. Section 31 costs this team.

## 29. MVP Scope and Future Development

The MVP is the complete coaching loop, in Hindi and English and offline, at 12 to 15 pilot institutions. It covers identity, daily logging, standard testing with two video-verified tests, context-adjusted progress, stall alerts with cases, a talent watchlist, a descriptive coach summary, dashboards and automatic reports. It is deliberately not an AI showcase. It is the data foundation that makes later AI trustworthy, and it is useful from the first week.

### 29.1 In the MVP

| Module | MVP capability | Requirements |
| --- | --- | --- |
| REG | Athlete, guardian, coach, institution and squad records; State Athlete ID and QR cards; enrolment history; consent; bulk import | FR-REG-01 to 09 |
| TRN | Offline attendance, session logs with effort-based load, late-entry rules, attendance summaries, injury log | FR-TRN-01 to 06 |
| ASM | Versioned test library and batteries, test-day mode, conditions, paper fallback, instant feedback, verification of exceptional results, schedules | FR-ASM-01 to 08 |
| VID | Guided capture, jump height from flight time, repetition counting, privacy controls (pilot sites) | FR-VID-01 to 04 |
| CMP | Calendar, manual result entry with evidence, verification, head-to-head bouts | FR-CMP-01 to 04 |
| ANL | Norms, conditional progress, status, gaps and focus areas (priority sports), maturity and relative age, data quality, talent signals, descriptive coach summary, aggregates, explanations, recompute on correction | FR-ANL-01 to 10 |
| ALR | Nine alert types, routing, deadlines, escalation, interventions, suppression, notifications, usefulness ratings | FR-ALR-01 to 07 |
| TAL | Watchlist, coach nominations, review actions | FR-TAL-01 to 03 |
| COA | Coach profile, descriptive summary, context notes, development plans | FR-COA-01 to 04 |
| DSH | Role home screens, drill-down, KPI tiles, standard reports, exports, table views | FR-DSH-01 to 06 |
| ADM | Users and positions, master data, audit, data-quality workbench, consent registry, configuration, grievances, demo environment | FR-ADM-01 to 08 |
| INT | Push and SMS, REST API, full data export | FR-INT-01, 05, 06 |

**Priority sports for the MVP \[C\]:** four to six sports chosen with the Directorate, for example athletics, wrestling, hockey, boxing, weightlifting and kabaddi. These sports get benchmarks and focus-area rules first. All other sports still get logging, testing, norms and alerts.

### 29.2 Deliberately left out of the MVP

| Capability | Why it waits | Release |
| --- | --- | --- |
| Hierarchical Coach Development Index | Needs at least two assessment cycles and a reviewed method | R2 |
| Selection events and evidence packs | Needs a trusted watchlist first | R2 |
| Result-sheet extraction | Manual entry with evidence is enough at pilot volume | R2 |
| Voice notes | Needs Hindi speech validation with real coaches | R2 |
| Plain-language summaries | Needs clean data and an approved data-residency path | R2 |
| Athlete and guardian view | Needs consent infrastructure, and data that is worth showing after the first cycles | R2 |
| Trials module | Admissions follow an annual calendar; the next trial season is the target | R2 |
| Video sprint timing and the web video review tool | Built after the jump and repetition validation | R2 |
| Questions in plain language | Needs a governed metric catalogue and evaluation set | R3 |
| Technique analysis, wearables | CoE-only and needs sport-science capacity | R3 |
| National integrations and DigiLocker | Depend on agreements outside state control | R3 |

### 29.3 Priority scoring

Scores run from 1 to 5, where higher always favours building sooner. Columns: **Imp** real-world impact; **User** user importance; **Feas** technical feasibility; **Simp** implementation simplicity; **Data** data available now; **Cost** low cost; **Dep** how much it unblocks other work; **LT** long-term value. These are the product team's scores **\[A\]** and will be re-scored with stakeholders in Phase 0.

| Capability | Imp | User | Feas | Simp | Data | Cost | Dep | LT | Total /40 | Release |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Identity and enrolment | 4 | 4 | 5 | 4 | 5 | 5 | 5 | 5 | 37 | MVP |
| Attendance and session log | 4 | 5 | 5 | 4 | 5 | 5 | 4 | 4 | 36 | MVP |
| Standard tests and test-day mode | 5 | 4 | 5 | 4 | 4 | 4 | 5 | 5 | 36 | MVP |
| Stall alerts and cases | 5 | 5 | 4 | 4 | 3 | 5 | 3 | 5 | 34 | MVP |
| Data-quality checks | 4 | 3 | 5 | 4 | 4 | 5 | 4 | 5 | 34 | MVP |
| Adjusted percentiles and progress | 5 | 4 | 4 | 3 | 3 | 5 | 4 | 5 | 33 | MVP |
| Dashboards and automatic reports | 4 | 5 | 5 | 3 | 4 | 4 | 3 | 4 | 32 | MVP |
| Talent watchlist | 4 | 4 | 4 | 3 | 3 | 5 | 3 | 5 | 31 | MVP |
| Descriptive coach summary | 4 | 4 | 4 | 4 | 2 | 5 | 3 | 4 | 30 | MVP |
| Athlete and guardian view | 3 | 4 | 5 | 4 | 4 | 4 | 2 | 4 | 30 | R2 |
| Video-verified jump and repetitions | 4 | 3 | 3 | 2 | 4 | 4 | 4 | 5 | 29 | MVP (exception) |
| Trials module | 4 | 3 | 4 | 3 | 4 | 4 | 3 | 4 | 29 | R2 |
| Hierarchical coach index | 5 | 4 | 3 | 2 | 2 | 4 | 2 | 5 | 27 | R2 |
| Result-sheet extraction | 3 | 3 | 3 | 3 | 4 | 4 | 3 | 3 | 26 | R2 |
| Voice notes | 3 | 4 | 3 | 2 | 3 | 4 | 2 | 3 | 24 | R2 |
| Plain-language summaries | 2 | 3 | 4 | 3 | 3 | 4 | 2 | 3 | 24 | R2 |
| Technique analysis | 3 | 3 | 2 | 1 | 2 | 3 | 2 | 4 | 20 | R3 |
| Questions in plain language | 2 | 2 | 2 | 2 | 3 | 3 | 1 | 3 | 18 | R3 |

**Two deliberate exceptions to the score order.** Video-verified tests join the MVP at pilot sites despite a lower score: the challenge calls for video analysis, verification protects data integrity (risk R2), and validation takes months, so it must start early. The athlete and guardian view waits despite a higher score: it depends on consent infrastructure and on coach adoption, and athletes need a few cycles of data before the view is worth opening.

### 29.4 After the MVP

| Release | Window | Headline capabilities |
| --- | --- | --- |
| Release 2 | Months 10 to 15 | Hierarchical coach index with funnel plots; selection events and evidence packs; athlete and guardian view; trials module; result-sheet extraction; voice notes (pilot); plain-language summaries; sprint timing from video; web video review; WhatsApp; government single sign-on; annual retention-review workflow |
| Release 3 | Months 16 to 24 | Questions in plain language over governed metrics; technique analysis for priority sports at CoEs; wearables at CoEs; integration with SAI, Khelo India and KIRTI; verified records in DigiLocker; partner API |
| Beyond | Year 3 onward | Para-sport norms and tests; predictive models trained on accumulated outcomes, after validation; de-identified research datasets; packaging as a reusable digital public good for other states |

## 30. Acceptance Criteria and Success Metrics

Four gates decide whether the product moves forward, and one north-star metric says whether it is working. Guardrail metrics watch for the harms a monitoring system can cause: alert fatigue, data gaming, unfairness and extra burden on coaches.

### 30.1 Release gates

| Gate | When | Pass criteria |
| --- | --- | --- |
| G0: Discovery complete | End of Month 2 | Jobs validated with users; state test battery and protocols signed off by the technical committee; legal basis and consent design approved; hosting decision taken; prototype SUS ≥ 70 with coaches; video spike meets FR-VID-02 targets or a fallback is agreed |
| G1: Ready for pilot | End of Month 6 | Every Must requirement passes its acceptance test; security audit clean (no open critical or high findings); performance and accessibility audits passed; all strings translated and reviewed; demo environment and training material ready; pilot data migrated |
| G2: Pilot exit | End of Month 9 | Weekly active coaches ≥ 80%; sessions logged ≥ 85%; baseline coverage ≥ 95%; Data Quality Score ≥ 85; coach SUS ≥ 75; sync success ≥ 99%; no data-loss incidents; stall alerts rated useful ≥ 70%; median time to action ≤ 7 days; video validation passed; Directorate sign-off |
| G3: Statewide scale | Month 18 | KPIs at state targets for every onboarded wave; support targets met; availability ≥ 99.5% for 3 consecutive months; DPDP compliance review passed |

### 30.2 North-star metric

**Athletes with a current, trustworthy status who are on track or actively supported.**

```latex
\text{North star} = \frac{\#\{\text{assessed} \le 100 \text{ days and (On track or Watch, or an open case actioned in the last 14 days)}\}}{\#\{\text{enrolled athletes}\}}
```

The target is at least 85% at state scale. The metric rises only when the system both sees athletes (current, verified assessments) and acts on them (cases moving). Data collection alone cannot move it, and neither can a dashboard nobody acts on.

### 30.3 Supporting and outcome metrics

| Type | Metrics | Target |
| --- | --- | --- |
| Inputs (weekly) | Weekly active coaches; sessions logged; tests completed when due | ≥ 80%; ≥ 85%; ≥ 90% |
| Process (monthly) | Time to action; deadline compliance; watchlist reviewed within 30 days | ≤ 7 days; ≥ 85%; 100% |
| Outputs (quarterly) | Assessment currency; stall recovery; Data Quality Score | ≥ 90%; ≥ 60%; ≥ 85 |
| Outcomes (annual, lagging) | Athlete retention; level progression; relative-age ratio among selected athletes; state and national representation from state institutions | Baselines in the pilot; year-on-year improvement |
| Experience | Coach SUS; officials' satisfaction; share of coaches who rate their review as fair | ≥ 75; ≥ 4 of 5; ≥ 70% |
| Platform | Availability; p95 latency; sync success | ≥ 99.5%; NFR targets; ≥ 99% |

### 30.4 Guardrail metrics

| Harm to prevent | Guardrail | Threshold that triggers review |
| --- | --- | --- |
| Alert fatigue | Median alerts per coach per week | More than 3 **\[A\]** |
| Extra burden | Median data-entry minutes per coach per day | More than 2 |
| Data gaming | Discrepancy between audit retests and original results | More than 10% of audited results |
| Unfair flags | Disparity in alert, talent and coach-category rates by sex, district or birth quarter after adjustment | Outside the bounds set by the governance committee |
| Loss of trust | Coaches rating their review as fair | Below 60% |
| Athlete harm | Injury rate and releases from hostels after onboarding | Any rise compared with the pre-onboarding baseline |

## 31. Cost Estimates and Resource Planning

All figures here are planning estimates **\[A\]**, in ₹ lakh (100 lakh = 1 crore). They exclude GST except for hosting, and dollar prices are converted at ₹88 to the US dollar **\[A\]**. Where a published unit price exists, it is used and marked **\[V\]**; quantities and rates are the product team's assumptions. Procurement through GeM or a bid will set the real prices.

### 31.1 Two-year cost

&#91;embedded content: Product team's estimate, December 2026 · assumptions in Section 31.2\]

Even with the contingency, the full two-year programme costs less than one year of the hostel programme, which runs at about ₹1,290 lakh a year (Section 3.8).

### 31.2 Assumptions

| Item | Assumption | Basis |
| --- | --- | --- |
| Delivery team | 11 people in Months 1 to 9, 14 in Months 10 to 18, 11 in Months 19 to 24, at a blended ₹2.0 lakh per person-month | Section 28.5 **\[A\]** |
| Scale | About 230 institutions and 700 coaches | Section 3.8; coach total includes Khelo India Centre and college coaches **\[A\]** |
| Devices and kits | A tablet at every institution (₹20,000); test equipment at half of them (₹15,000); video kits at 50 sites (₹30,000); state phones for 30% of coaches (₹13,500) | Section 23.6 **\[A\]** |
| Hosting | Pilot about ₹1 lakh a month including staging and GST, statewide about ₹3 lakh a month. At AWS Mumbai prices, a db.t4g.medium Multi-AZ PostgreSQL ($0.167 an hour, $121.91 a month), 100 GB of gp3 storage ($0.262 per GB-month) and 500 GB of S3 ($0.025 per GB-month) come to about $161 a month **\[V\]**. Compute, load balancing, Redis, monitoring, backups and staging add about $740 **\[A\]** | AWS price list; the same order of cost is expected at other empanelled providers **\[C\]** |
| Messaging and AI services | SMS and push under ₹10,000 a month; language-model use ₹490 to ₹4,000 a month from R2 | Section 17 |
| Data allowance | ₹250 per coach a month, rising with the rollout | Section 23.6 **\[A\]** |
| Training | 100 master trainers at ₹10,000 each; 700 coaches at ₹1,500 each; ₹11 lakh for officials, wardens, materials and videos | Section 24.2 **\[A\]** |
| Audits | Three VAPT rounds at ₹6 lakh; one accessibility audit at ₹5 lakh | Section 21.11 **\[A\]** |
| Helpline | Two Hindi helpline agents from Month 7 at ₹30,000 a month each | Section 24.3 **\[A\]** |
| Evaluation | ₹40 lakh over two years for the independent evaluator | Section 22.4 **\[A\]** |
| Contingency | 15% of the subtotal | **\[A\]** |

### 31.3 Running cost after Month 24

| Item | ₹ lakh a year |
| --- | --- |
| Maintenance team of about 6 people | 144 |
| Hosting, statewide | 36 |
| Coach data allowance | 21 |
| Replacing a fifth of devices each year | 21 |
| Refresher training | 10 |
| Helpline | 7 |
| Annual VAPT | 6 |
| Messaging and AI services | 2 |
| Contingency (10%) | 25 |
| **Total** | **About 272** |

### 31.4 Against the department's budget

- **Running cost:** about ₹2.7 crore a year, or 0.26% of the 2026-27 budget estimate of ₹1,028.85 crore **\[V\]** for the budget figure.
- **Two-year build and rollout:** about ₹9.9 crore, roughly ₹5 crore a year, or 0.48% of one year's budget.
- **Per athlete:** with about 10,000 to 14,000 athletes coached regularly (Section 3.8), the running cost is about ₹1,900 to ₹2,700 per athlete a year. That is 1.3% to 1.9% of the ₹1,44,625 a hostel place costs each year **\[V\]** for the hostel figure.
- **Budget heads:** devices may count as capital spending and the rest as revenue; the finance department decides **\[C\]**.

### 31.5 Ways to spend less

| Option | Saving | Trade-off |
| --- | --- | --- |
| Coaches use their own phones, with the data allowance only | About ₹28 lakh | Some coaches have phones too old for the app |
| Video kits only at sports colleges and Centres of Excellence in Release 1 | About ₹9 lakh | Fewer hostels get objective jump data early |
| Host in the State Data Centre, if offered at no charge **\[C\]** | Up to ₹43 lakh over two years | More operations work; managed services may be missing (Section 23.1) |
| A team of 8 instead of 11, with a longer timeline | About ₹1.5 crore | Statewide rollout slips to about Month 24 |

If Release 2 or 3 ever needs GPUs, the IndiaAI compute portal lists rates per GPU-hour of ₹44.86 for an L4, ₹67.50 for an L40S, ₹135.90 for an A100 and about ₹153 for an H100 **\[V\]**. A subsidy of up to 40% may apply, subject to approval **\[C\]**. The MVP needs no GPU.

### 31.6 Sensitivity

The estimate moves most with the team's cost and duration. A blended rate 25% higher or lower moves the two-year total by about ₹1.5 crore. Doubling hosting adds about ₹0.4 crore, and device prices 30% higher add about ₹0.3 crore. The running cost is dominated by the maintenance team, so the state's choice between an in-house team and a vendor contract matters more than any infrastructure choice.

## 32. Open Questions, Assumptions and Dependencies

Every **\[C\]** in this document is a question for someone. This section collects the ones that would change the design, the plan or the cost, each with an owner and a date. Smaller factual checks stay where they are raised; Section 3.11 lists the conflicting official figures.

### 32.1 Questions to answer

| # | Question | Why it matters | Owner | Needed by |
| --- | --- | --- | --- | --- |
| 1 | Has the repository or performance management system promised in the 2023 Sports Policy already been tendered or built? | If so, this platform must extend or replace it rather than duplicate it | Directorate | Before Phase 0 |
| 2 | Does recording children's training count as behavioural monitoring under section 9(3)? Do the Fourth Schedule exemptions cover hostels, colleges and stadium programmes? | Decides the legal basis and the consent design | Department's legal adviser | G0 |
| 3 | Which body is the Data Fiduciary, and who are the DPO and grievance officer? | Accountability; every notice names them | Department | G0 |
| 4 | Must the platform run in the UP State Data Centre? | Hosting, cost and operations | IT and Electronics Department | G0 |
| 5 | Can the platform read Khel Sathi data, and who owns its data model and APIs? | Roster import without double entry | Department; Khel Sathi's technical owner | Month 5 |
| 6 | Will the technical committee adopt State General Battery v1 and its protocols? | Norms, test screens and kits | State technical committee | G0 |
| 7 | Which divisions and institutions form the pilot? | Training, devices, evaluation design | Directorate | Month 5 |
| 8 | Who pays for state phones and data allowances, and under which budget head? | Device plan and adoption | Department with finance | Month 4 |
| 9 | Will the department issue the government order that retires paper registers? | Adoption depends on it (Section 24.4) | Department | Month 9 |
| 10 | Does the employment ground cover part-time honorarium coaches? | Legal basis for coach records | Legal adviser | G0 |
| 11 | Do admission records count as reliable identity details for verifying guardians? | The consent flow (Section 21.3) | Legal adviser | G0 |
| 12 | Which university will run the validation study and the evaluation? | Ethics approval and credibility | Directorate | G0 |
| 13 | Is a state single sign-on available for officials, and on what terms? | Release 2 sign-in | IT and Electronics Department | Month 10 |
| 14 | Will SAI exchange data with the state through NSRS, KIRTI or the Athlete Management System, and under what agreement? | Release 3 integration | Directorate with SAI | Month 15 |
| 15 | Which retention periods do the state's record rules require? | Deletion jobs (Section 16.8) | Department | G1 |

### 32.2 Key assumptions

| Assumption | If it is wrong | How it is tested |
| --- | --- | --- |
| At least 70% of coaches own an Android phone that meets the minimum specification | Up to about ₹66 lakh more for state phones | Phase 0 survey of pilot coaches |
| Daily entry takes under 2 minutes | Adoption falls | Timed tasks in prototype tests; pilot analytics |
| At least 90% of guardians consent | Gaps in records; more paper fallback | Consent rate tracked from the first pilot week |
| Affordable phones film at 120 fps and meet the accuracy targets | Video measurement is limited to a few sites; manual tests continue | Phase 0 spike; validation study in Months 3 to 5 |
| About 700 coaches and 230 institutions | Cost and training scale change | Directorate figures at G0 |
| The department names a product owner with authority to decide scope | Decisions stall | Named at kick-off |
| Month 1 is February 2027 | The pilot may fall in the competition season | Date of the work order |
| A blended vendor rate of ₹2.0 lakh per person-month | The two-year cost moves by about ₹1.5 crore for each 25% | Market quotes through GeM |
| PowerSync Open Edition handles the sync rules and encrypted storage | Fall back to WatermelonDB with our own endpoints (Section 19) | Phase 0 sync spike |

### 32.3 External dependencies

| Dependency | Typical lead time | Owner |
| --- | --- | --- |
| Cloud services through GeM or a bid | 4 to 8 weeks **\[A\]** | Department |
| DLT registration for SMS: the department as principal entity, with sender IDs and message templates, as TRAI's rules on commercial messages require **\[V\]** | 2 to 4 weeks **\[A\]** | Department with the SMS provider |
| A Google Play developer account in the state's name | 1 to 2 weeks **\[A\]** | Department |
| VAPT by a CERT-In-empanelled auditor | 2 to 4 weeks per round **\[A\]** | Department |
| Devices and kits through GeM | 6 to 8 weeks **\[A\]** | Department |
| Ethics committee approval | 4 to 8 weeks **\[A\]** | Academic partner |
| DigiLocker onboarding (Release 3) | To be confirmed **\[C\]** | Department |

### 32.4 Decisions requested now

1. Approve Phase 0 (8 weeks) and name a product owner in the Directorate.
2. Commission the legal opinion on children's data.
3. Confirm the hosting route with the IT and Electronics Department.
4. Nominate the three pilot divisions.
5. Approach a university for the validation study and the evaluation.

## 33. Appendices

### Appendix A. Glossary

| Term | Meaning |
| --- | --- |
| AMS | Athlete management system; also the Khelo India Athlete Management System run by SAI |
| ASVS | OWASP Application Security Verification Standard |
| CDI | Coach Development Index: a context-adjusted summary of how a coach's athletes progress, descriptive in Release 1 and modelled in Release 2 (Section 15) |
| CMJ | Countermovement jump, measured here from flight time on video |
| CoE | Centre of Excellence |
| Conditional progress | How far an athlete's new z-score is from what their earlier z-score predicts, which removes the effects of age and regression to the mean (Section 15) |
| DLT | Distributed ledger platform on which Indian senders of commercial SMS register themselves and their templates |
| DPDP | Digital Personal Data Protection Act 2023 and Rules 2025 |
| DPO | Data Protection Officer |
| DQ Score | Data Quality Score, 0 to 100, for an institution or district (Section 16.5) |
| Facility Index | A score for the facilities an institution has, used to compare coaches fairly (Section 15) |
| GeM | Government e-Marketplace |
| GIGW | Guidelines for Indian Government Websites and Apps |
| ICC | Intraclass correlation coefficient, a measure of agreement between methods |
| KIC | Khelo India Centre |
| KIRTI | Khelo India Rising Talent Identification programme |
| LGD | Local Government Directory, the official code list for districts, blocks and villages |
| LMS, GAMLSS | Methods for age-specific centile curves: L (skewness), M (median) and S (spread) fitted as smooth functions of age |
| MAE | Mean absolute error |
| NSRS | National Sports Repository System |
| RCI | Reliable Change Index: whether a change is larger than the test's measurement error |
| RPO, RTO | Recovery point objective (data that may be lost) and recovery time objective (time to restore) |
| RSO | Regional Sports Officer |
| SAI | Sports Authority of India |
| SUS | System Usability Scale, scored 0 to 100 |
| VAPT | Vulnerability assessment and penetration testing |
| WCAG | Web Content Accessibility Guidelines |

### Appendix B. State General Battery v1 (draft)

This draft uses only tests that UP hostel trials and the Fit India protocol already include (Section 3.5) **\[V\]**. Durations, distances, equipment sizes and age bands not given here follow the source protocol, and all of them are confirmed by the state technical committee at G0 **\[C\]**.

| Test | Measures | Recorded as | Ages | Source |
| --- | --- | --- | --- | --- |
| Height, sitting height, weight | Growth and maturity context | cm to 0.1; kg to 0.1 | All | Fit India (BMI); sitting height added for maturity estimates **\[A\]** |
| 50 m dash | Speed | Seconds to 0.01, with the timing method | 9 and over | Fit India |
| 6 × 10 m shuttle | Agility | Seconds to 0.01 | 9 and over | UP hostel trials |
| Standing broad jump | Lower-body power | cm, best of the attempts allowed | 9 and over | UP hostel trials |
| Medicine-ball throw | Upper-body power | cm; ball mass recorded | 9 and over | UP hostel trials |
| Push-ups (modified version for girls, as in Fit India) | Upper-body endurance | Count | 9 and over | Fit India |
| Partial curl-ups | Core endurance | Count | 9 and over | Fit India |
| Sit and reach | Flexibility | cm | 9 and over | Fit India |
| 600 m or 800 m run | Endurance | Minutes and seconds | 600 m under 14, 800 m from 14 **\[A\]** | Fit India (600 m); UP hostel trials (800 m) |
| Countermovement jump (video sites only) | Lower-body power | cm to 0.1, with frame rate and confidence | 12 and over **\[A\]** | Section 14; validation study |

**Rules for every result:** record the method (manual, hand-timed, electronic or video), the surface, the weather where relevant, the tester and the attempt number. Run tests in a fixed order, with growth measures first and the endurance run last **\[A\]**. Results taken by a different method are never mixed on one norm without a correction.

### Appendix C. Demo script and the 24-hour slice

**C.1 What the 24-hour build contains.** The slice proves the core loop on synthetic data: capture, measure, compare, flag, act.

- **Synthetic dataset:** 6 districts, 24 institutions, 1,200 athletes, 60 coaches and 18 months of records, with the planted cases in C.3. Norm tables are generated from the synthetic population and labelled as such.
- **Coach screens:** Today, attendance, session log and test entry, as a responsive web app to save time. The production app is React Native (Section 19), and offline mode is shown with a simulated offline switch and a local queue.
- **Video measurement:** a countermovement jump measured in the browser with MediaPipe Pose Landmarker on a pre-recorded high-frame-rate clip. Flight time gives height (h = g·t²/8), and the coach confirms the take-off and landing frames.
- **Analytics:** percentiles against norms, conditional progress, stall and drop alerts with reasons, data-quality scores, and a coach summary with context and intervals.
- **Plain-language summary:** generated by the hackathon's technology partner's model, on synthetic data only, with every number checked against the record before display (NAR-04).
- **Responsible AI on screen:** a "why am I seeing this" panel on every flag, coach confirmation of every video result, and names masked in talent views.
- **Left out of the slice:** real sync, the consent flows (shown as screens only), integrations and production security.

| Hours | Work |
| --- | --- |
| 0 to 2 | Repository, Docker Compose, schema, data generator |
| 2 to 8 | API, analytics functions and their tests |
| 8 to 14 | Web console (state to district to institution to athlete) and coach screens |
| 14 to 18 | Video measurement in the browser; plain-language summary with the number check |
| 18 to 21 | Hindi strings for the demo path; accessibility pass; polish |
| 21 to 23 | Rehearsal and the 3 to 5 minute video |
| 23 to 24 | Buffer and submission |

**C.2 Demo script (5 minutes)**, following Asha, the 15-year-old sprinter in Section 10:

1. **0:00 to 0:30, the problem.** Records sit in paper registers, and no one can see whether Asha is improving.
2. **0:30 to 1:30, the coach's day.** Today screen; attendance in three taps; the offline banner; a session logged; the Hindi toggle.
3. **1:30 to 2:30, test day.** Asha's jump is measured from video; the coach checks the proposed frames and confirms.
4. **2:30 to 3:30, the profile.** Percentile against age and sex norms; her trajectory against the expected band; a stall alert with its reasons.
5. **3:30 to 4:15, the district view.** Alerts inbox; data quality; a coach summary shown with context and uncertainty; the masked talent watchlist.
6. **4:15 to 4:45, a summary for her guardian in Hindi,** with its numbers checked, and the rule that people make every decision.
7. **4:45 to 5:00, the path to production.** The architecture (Section 18), a running cost of about ₹2.7 crore a year (Section 31) and a pilot from Month 7.

**C.3 Planted cases in the demo data**

- A sprinter whose times have stalled for three test cycles.
- An athlete with an injury flag and a return-to-play date.
- A coach at a low-facility centre whose athletes improve faster than expected from their starting level.
- An institution whose Data Quality Score drops because tests are overdue.
- A late-born athlete in her age group whose progress puts her on the watchlist despite low raw scores.

### Appendix D. Data dictionary sample

A sample of three entities. The full dictionary is produced in Phase 1 from the domain model in Section 16.

**Athlete**

| Field | Type | Required | Notes | Sensitivity |
| --- | --- | --- | --- | --- |
| athlete\_id | UUID | Yes | Permanent state athlete identity | Internal |
| name, name\_hi | Text | Yes | Latin and Devanagari spellings | Personal |
| date\_of\_birth | Date | Yes | With the document that verified it | Personal |
| sex | Code | Yes | As recorded at admission | Personal |
| institution\_id, sport\_id | UUID | Yes | Current enrolment | Internal |
| guardian\_mobile | Text | Under 18 | Encrypted at field level; masked by default | Restricted |
| consent\_status | Object | Yes | Purposes, notice version, method, dates | Personal |
| external\_ids | Object | No | Khel Sathi, NSRS and other identifiers | Personal |

**Test result**

| Field | Type | Required | Notes | Sensitivity |
| --- | --- | --- | --- | --- |
| result\_id | UUID | Yes | Created on the phone; idempotent on sync | Internal |
| athlete\_id, test\_code | UUID, code | Yes | For example SGB\_BROAD\_JUMP | Personal |
| value, unit, attempt\_no | Number, code, integer | Yes | Raw value as measured | Personal |
| method | Code | Yes | Manual, hand-timed, electronic or video | Internal |
| frame\_rate, model\_version, confidence | Number, text, number | Video only | Needed to audit video results | Internal |
| measured\_at, received\_at | Timestamps | Yes | Device time and server time | Internal |
| percentile, z\_score, norm\_version | Number, number, text | Computed | Recomputed when norms change | Personal |
| quality\_flags | List | No | For example implausible or retest advised | Internal |

**Alert**

| Field | Type | Required | Notes | Sensitivity |
| --- | --- | --- | --- | --- |
| alert\_id | UUID | Yes |  | Internal |
| type, severity | Code | Yes | For example stall, drop, data gap, welfare | Personal |
| subject | Reference | Yes | An athlete, a coach or an institution | Personal |
| reason, evidence | Text, object | Yes | Shown in the "why am I seeing this" panel | Personal |
| assigned\_to, status | Reference, code | Yes | Open, acknowledged, actioned or dismissed | Internal |
| action\_note, due\_by, closed\_at | Text, dates | On action | Time to action feeds Section 30 | Internal |

### Appendix E. Key sources

Sources are linked where they are cited. The main ones:

**Uttar Pradesh**

- [UP Sports Policy 2023 (notified)](https://khelsathi.in/pdf/Khel-Niti.pdf) and the [Invest UP summary](https://invest.up.gov.in/sports-policy-2023/)
- [Sports Department budget 2026-27](https://khelsathi.in/uploads/notices/153604_Budget%202026-27.pdf) and [performance budget 2026-27](https://khelsathi.in/uploads/notices/180801_%E0%A4%95%E0%A4%BE%E0%A4%B0%E0%A5%8D%E0%A4%AF%E0%A4%AA%E0%A5%82%E0%A4%B0%E0%A5%8D%E0%A4%A4%E0%A4%BF%20%E0%A4%A6%E0%A4%BF%E0%A4%97%E0%A5%8D%E0%A4%A6%E0%A4%B0%E0%A5%8D%E0%A4%B6%E0%A4%BF%E0%A4%95%E0%A4%BE%202026-27.pdf)
- [CAG Report No. 5 of 2025, paragraph 2.2](https://cag.gov.in/uploads/download_audit_report/2025/4_Chapter-II_2.2-%2828.03.2025%29-0689b314c69ccb4.95564737.pdf)
- [Sports hostel admission letter and trial tests](https://khelsathi.in/application/public/hostelapplicant/Pravesh_Hostel.pdf)
- [AI Kaushal Hackathon 2026](https://www.inmobi.com/ai-kaushal)

**National policy and regulation**

- [DPDP Act 2023](https://www.meity.gov.in/static/uploads/2024/06/2bf1f0e9f04e6fb4f8fef35e82c42aa5.pdf) and [DPDP Rules 2025](https://www.meity.gov.in/static/uploads/2025/11/53450e6e5dc0bfa85ebd78686cadad39.pdf)
- [CERT-In Directions, 28 April 2022](https://www.cert-in.org.in/PDF/CERT-In_Directions_70B_28.04.2022.pdf)
- [UIDAI guidance on section 7 of the Aadhaar Act](https://uidai.gov.in/images/UIDAI_Circular_Guidelines_on_use_of_Aadhaar_section_7_of_the_Aadhaar_Act_2016_by_the_State_Governments_25Nov_19.pdf) and [offline verification](https://uidai.gov.in/en/ovse-faq)
- [GIGW 3.0](https://guidelines.india.gov.in/scope-and-objective/)
- [India AI Governance Guidelines](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2186639)
- [National Sports Policy 2025](https://www.pmindia.gov.in/en/news_updates/cabinet-approves-national-sports-policy-2025/) and the [revamped Khelo India scheme](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2292439)
- [NSRS policy](https://nsrs.kheloindia.gov.in/policy/policy.html) and the [Fit India fitness protocols](https://hudco.org.in/writereaddata/Fitness_Protocols.pdf)

**Methods and evidence**

- Norms: [Cole and Green 1992](https://europepmc.org/article/MED/1518992); [Rigby and Stasinopoulos 2005](https://ideas.repec.org/a/bla/jorssc/v54y2005i3p507-554.html); [Tomkinson 2018](https://europepmc.org/article/MED/29191931)
- Change and error: Jacobson and Truax 1991 (Reliable Change Index); Hopkins 2000 (measures of reliability); Cole 1995 (conditional reference charts)
- Coach evaluation: American Statistical Association, statement on value-added models (2014)
- Talent development: [Güllich 2023](https://europepmc.org/article/MED/37022588); [Johnston 2018](https://europepmc.org/article/MED/29082463); [Barth 2024](https://europepmc.org/article/MED/37676619)
- Training load: [Foster 2001](https://europepmc.org/article/MED/11708692); [Impellizzeri 2004](https://europepmc.org/article/MED/15179175); [Impellizzeri 2020](https://europepmc.org/article/MED/32502973)
- Video measurement: [MediaPipe Pose Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker); [Oliosi 2026](https://europepmc.org/article/MED/41813421)
