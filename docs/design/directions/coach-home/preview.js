/* Standalone visual study. The schedule is an illustrative fixture, independent of the app and API. */
const copy = {
  en: {
    skip: 'Skip to content',
    workspace: 'Workspace',
    home: 'Overview',
    name: 'Asha Rawat',
    role: 'Athletics coach',
    date: 'Tuesday, 08-12-2026',
    coachWorkspace: 'Coach workspace',
    greeting: 'Good morning, Asha.',
    scope: 'Lucknow district · Athletics',
    today: 'Today',
    schedule: 'Session schedule',
    sessions: 'Sessions',
    squads: 'My squads',
    attendance: 'Attendance',
    foot: 'Design preview · Sample data',
    todayOverview: 'Today’s overview',
    nav: 'Workspace navigation',
    sessionMetric: 'Sessions today',
    athletesMetric: 'Athletes on roster',
    trainingMetric: 'Training time',
    hours: 'hr',
    minutes: 'min',
    athletes: 'athletes',
    present: 'present',
    recorded: 'Recorded',
    scheduled: 'Scheduled',
    sessionDetails: 'Session details',
    squadDetails: 'Squad details',
    status: 'Status',
    squad: 'Squad',
    roster: 'Athletes on roster',
    time: 'Start time',
    duration: 'Duration',
    attendanceRecorded: 'Attendance recorded',
    dateLabel: 'Date',
    close: 'Close details',
    sprint: 'Sprint squad',
    endurance: 'Endurance squad',
    speed: 'Speed & technique',
    tempo: 'Tempo intervals',
    starts: 'Starts & acceleration',
    language: 'Language',
    darkMode: 'Dark mode',
    switchToDark: 'Switch to dark mode',
    switchToLight: 'Switch to light mode',
    homeTitle: 'Coach home · Abhyudaya',
    sessionUnit: 'sessions',
    attendanceSummary: 'Attendance for the recorded session',
  },
  hi: {
    skip: 'मुख्य सामग्री पर जाएँ',
    workspace: 'कार्यक्षेत्र',
    home: 'अवलोकन',
    name: 'आशा रावत',
    role: 'एथलेटिक्स कोच',
    date: 'मंगलवार, 08-12-2026',
    coachWorkspace: 'कोच कार्यक्षेत्र',
    greeting: 'सुप्रभात, आशा।',
    scope: 'लखनऊ जिला · एथलेटिक्स',
    today: 'आज',
    schedule: 'सत्र कार्यक्रम',
    sessions: 'सत्र',
    squads: 'मेरे दल',
    attendance: 'उपस्थिति',
    foot: 'डिज़ाइन पूर्वावलोकन · नमूना डेटा',
    todayOverview: 'आज का अवलोकन',
    nav: 'कार्यक्षेत्र नेविगेशन',
    sessionMetric: 'आज के सत्र',
    athletesMetric: 'दल में खिलाड़ी',
    trainingMetric: 'प्रशिक्षण समय',
    hours: 'घंटे',
    minutes: 'मिनट',
    athletes: 'खिलाड़ी',
    present: 'उपस्थित',
    recorded: 'दर्ज',
    scheduled: 'निर्धारित',
    sessionDetails: 'सत्र का विवरण',
    squadDetails: 'दल का विवरण',
    status: 'स्थिति',
    squad: 'दल',
    roster: 'दल में खिलाड़ी',
    time: 'आरंभ समय',
    duration: 'अवधि',
    attendanceRecorded: 'दर्ज उपस्थिति',
    dateLabel: 'दिनांक',
    close: 'विवरण बंद करें',
    sprint: 'स्प्रिंट दल',
    endurance: 'सहनशक्ति दल',
    speed: 'गति और तकनीक',
    tempo: 'टेम्पो इंटरवल',
    starts: 'शुरुआत और त्वरण',
    language: 'भाषा',
    darkMode: 'डार्क मोड',
    switchToDark: 'डार्क मोड चालू करें',
    switchToLight: 'लाइट मोड चालू करें',
    homeTitle: 'कोच होम · अभ्युदय',
    sessionUnit: 'सत्र',
    attendanceSummary: 'दर्ज सत्र की उपस्थिति',
  },
};
const squads = [
  { name: 'sprint', athletes: 18, icon: 'track' },
  { name: 'endurance', athletes: 14, icon: 'pulse' },
];
const sessions = [
  { title: 'speed', squad: 'sprint', time: '07:00', duration: 60, present: 16 },
  { title: 'tempo', squad: 'endurance', time: '10:30', duration: 75 },
  { title: 'starts', squad: 'sprint', time: '16:00', duration: 45 },
];
const links = [
  { target: 'overview', label: 'home', icon: 'grid' },
  { target: 'sessions', label: 'sessions', icon: 'calendar' },
  { target: 'squads', label: 'squads', icon: 'squad' },
  { target: 'attendance', label: 'attendance', icon: 'checklist' },
];
const byId = (id) => document.getElementById(id);
let language = 'en';
const t = (key) => copy[language][key];
const number = (value) => Intl.NumberFormat(language + '-IN').format(value);
const squadFor = (session) => squads.find((squad) => squad.name === session.squad);
const statusFor = (session) => (Number.isInteger(session.present) ? 'recorded' : 'scheduled');

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
function icon(id) {
  const namespace = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(namespace, 'svg');
  const use = document.createElementNS(namespace, 'use');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'icon');
  use.setAttribute('href', '#' + id);
  svg.append(use);
  return svg;
}
function updateActiveLink() {
  const current = links.find((link) => '#' + link.target === location.hash)?.target || 'overview';
  document.querySelectorAll('.navlink').forEach((link) => {
    const active = link.hash === '#' + current;
    link.classList.toggle('active', active);
    if (active) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  });
}
function renderNav() {
  byId('main-nav').replaceChildren(
    ...links.map((item) => {
      const link = el('a', 'navlink');
      link.href = '#' + item.target;
      link.append(icon(item.icon), el('span', '', t(item.label)));
      return link;
    }),
  );
  byId('main-nav').setAttribute('aria-label', t('nav'));
  updateActiveLink();
}
function renderMetrics() {
  const metrics = [
    [t('sessionMetric'), sessions.length],
    [t('athletesMetric'), squads.reduce((total, squad) => total + squad.athletes, 0)],
    [t('trainingMetric'), sessions.reduce((total, session) => total + session.duration, 0) / 60, t('hours')],
  ];
  byId('metrics').setAttribute('aria-label', t('todayOverview'));
  byId('metrics').replaceChildren(
    ...metrics.map(([label, value, unit]) => {
      const group = el('dl', 'metric');
      const data = el('dd');
      data.append(el('span', 'number', number(value)));
      if (unit) data.append(el('span', 'unit', unit));
      group.append(el('dt', '', label), data);
      return group;
    }),
  );
}
function renderSchedule() {
  byId('session-list').replaceChildren(
    ...sessions.map((session) => {
      const row = el('button', 'session-row');
      row.type = 'button';
      row.setAttribute('aria-haspopup', 'dialog');
      const when = el('span');
      when.append(
        el('span', 'time', session.time),
        el('span', 'meta', number(session.duration) + ' ' + t('minutes')),
      );
      const name = el('span');
      name.append(el('b', '', t(session.title)), el('span', 'meta', t(session.squad)));
      const tail = el('span', 'row-tail');
      const status = statusFor(session);
      tail.append(el('span', 'status' + (status === 'recorded' ? ' done' : ''), t(status)), icon('chevron'));
      row.append(when, name, tail);
      row.addEventListener('click', () => sessionDialog(session));
      return row;
    }),
  );
}
function renderSquads() {
  byId('squad-list').replaceChildren(
    ...squads.map((squad) => {
      const row = el('button', 'squad-row');
      row.type = 'button';
      row.setAttribute('aria-haspopup', 'dialog');
      const symbol = el('span', 'symbol');
      symbol.append(icon(squad.icon));
      const label = el('span');
      label.append(
        el('b', '', t(squad.name)),
        el('span', 'meta', number(squad.athletes) + ' ' + t('athletes')),
      );
      row.append(symbol, label, icon('chevron'));
      row.addEventListener('click', () => {
        const timetable = sessions
          .filter((session) => session.squad === squad.name)
          .map((session) => session.time);
        showDetails(t('squadDetails'), t(squad.name), [
          [t('roster'), number(squad.athletes)],
          [t('sessionMetric'), number(timetable.length)],
          [t('time'), timetable.join(' · ')],
        ]);
      });
      return row;
    }),
  );
}
function renderAttendance() {
  const recorded = sessions.filter((session) => statusFor(session) === 'recorded');
  const present = recorded.reduce((sum, session) => sum + session.present, 0);
  const marked = recorded.reduce((sum, session) => sum + squadFor(session).athletes, 0);
  const fraction = number(present) + ' / ' + number(marked);
  const wrap = el('div', 'attendance-body');
  const top = el('div', 'att-top');
  top.append(el('span', 'count', fraction), el('span', 'att-label', t('present')));
  const bar = el('div', 'bar');
  bar.setAttribute('aria-hidden', 'true');
  const fill = el('span');
  fill.style.width = (marked ? (present / marked) * 100 : 0) + '%';
  bar.append(fill);
  wrap.append(
    top,
    bar,
    el('p', 'att-caption', recorded.map((session) => session.time + ' · ' + t(session.title)).join(', ')),
  );
  byId('attendance-summary').replaceChildren(wrap);
}
function showDetails(kind, title, rows) {
  byId('detail-kind').textContent = kind;
  byId('detail-title').textContent = title;
  byId('detail-body').replaceChildren(
    ...rows.map(([label, value]) => {
      const row = el('div');
      row.append(el('dt', '', label), el('dd', '', value));
      return row;
    }),
  );
  byId('detail').showModal();
}
function sessionDialog(session) {
  const rows = [
    [t('dateLabel'), '08-12-2026'],
    [t('time'), session.time + ' IST'],
    [t('duration'), number(session.duration) + ' ' + t('minutes')],
    [t('squad'), t(session.squad)],
    [t('status'), t(statusFor(session))],
  ];
  if (statusFor(session) === 'recorded') {
    rows.push([
      t('attendanceRecorded'),
      number(session.present) + ' / ' + number(squadFor(session).athletes),
    ]);
  }
  showDetails(t('sessionDetails'), t(session.title), rows);
}
function updateThemeControl() {
  const dark = document.documentElement.dataset.theme === 'dark';
  const control = byId('theme-switch');
  control.setAttribute('aria-label', t('darkMode'));
  control.setAttribute('aria-pressed', String(dark));
  control.title = t(dark ? 'switchToLight' : 'switchToDark');
  byId('theme-icon').setAttribute('href', dark ? '#sun' : '#moon');
}
byId('theme-switch').addEventListener('click', () => {
  const theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = theme;
  updateThemeControl();
  try {
    localStorage.setItem('abhyudaya.coach-preview.theme', theme);
  } catch {
    // Sandboxed previews may disable persistent storage.
  }
  const url = new URL(location.href);
  url.searchParams.set('theme', theme);
  try {
    history.replaceState(history.state, '', url);
  } catch {
    // Some browsers disallow updating history for standalone file URLs.
  }
});
function render() {
  document.documentElement.lang = language;
  document.title = t('homeTitle');
  document.querySelectorAll('[data-label]').forEach((node) => {
    node.textContent = t(node.dataset.label);
  });
  document
    .querySelectorAll('[data-lang]')
    .forEach((node) => node.setAttribute('aria-pressed', String(node.dataset.lang === language)));
  document.querySelector('.languages').setAttribute('aria-label', t('language'));
  byId('close-detail').setAttribute('aria-label', t('close'));
  updateThemeControl();
  renderNav();
  renderMetrics();
  renderSchedule();
  renderSquads();
  renderAttendance();
}
document.querySelectorAll('[data-lang]').forEach((button) =>
  button.addEventListener('click', () => {
    language = button.dataset.lang;
    render();
  }),
);
byId('close-detail').addEventListener('click', () => byId('detail').close());
byId('detail').addEventListener('click', (event) => {
  const box = byId('detail').getBoundingClientRect();
  if (
    event.target === byId('detail') &&
    (event.clientX < box.left ||
      event.clientX > box.right ||
      event.clientY < box.top ||
      event.clientY > box.bottom)
  )
    byId('detail').close();
});
window.addEventListener('hashchange', updateActiveLink);
render();
