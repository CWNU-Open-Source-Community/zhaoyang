// Drawn for 28–32px surfaces: large object silhouettes, two material layers,
// and a small number of structural details survive at navigation size.
const INK = '#49333C';

function IdentityCard({ c }) {
  return <>
    <path d="m8 8 25 2-2 22L6 30Z" fill={c.mauve} stroke={c.ink} strokeOpacity=".65"/>
    <rect x="5" y="11" width="29" height="23" rx="4" fill={c.paper}/>
    <path d="M5 15a4 4 0 0 1 4-4h21a4 4 0 0 1 4 4v4H5Z" fill={c.red}/>
    <path d="M10 15h10" stroke={c.paper} strokeOpacity=".7"/>
    <circle cx="12" cy="24" r="2.3" fill={c.red} stroke="none"/>
    <path d="M8.5 30c.2-2.5 1.4-3.5 3.5-3.5s3.3 1 3.5 3.5" fill={c.red} stroke="none"/>
    <path d="M20 25v-3h4m6 3v-3h-3M20 28v3h4m6-3v3h-3" stroke={c.ink}/>
    <rect x="23" y="25" width="4" height="3" rx=".6" fill={c.gold} stroke="none"/>
  </>;
}

function Timetable({ c }) {
  return <>
    <rect x="7" y="7" width="26" height="28" rx="4" fill={c.mauve}/>
    <path d="M7 12a5 5 0 0 1 5-5h16a5 5 0 0 1 5 5v4H7Z" fill={c.red}/>
    <path d="M13 4v6m14-6v6" stroke={c.ink} strokeWidth="2"/>
    <path d="M12 21h15M12 27h15m-10-9v14m7-14v14" stroke={c.ink} strokeOpacity=".35" strokeWidth=".9"/>
    <rect x="11" y="18.5" width="7" height="5.5" rx="1.2" fill={c.gold} stroke="none"/>
    <rect x="19" y="25" width="7" height="6" rx="1.2" fill={c.red} stroke="none"/>
    <path d="M29 18h6v17l-3-2-3 2Z" fill={c.gold}/>
  </>;
}

function StudyBook({ c }) {
  return <>
    <path d="M5 12c5-2 10-1 15 2 5-3 10-4 15-2v21c-5-2-10-1-15 2-5-3-10-4-15-2Z" fill={c.mauve}/>
    <path d="M7 8c5-1 9 0 13 3 4-3 8-4 13-3v22c-5-1-9 0-13 3-4-3-8-4-13-3Z" fill={c.paper}/>
    <path d="M20 11v22M10 15l6 2m-6 4 6 2m8-6 5-2" stroke={c.ink} strokeOpacity=".5"/>
    <path d="M9 8c4 0 8 1 11 3v22c-3-2-7-3-11-3" fill={c.red} fillOpacity=".16" stroke="none"/>
    <path d="m25 29 8-18 4 2-8 18-5 3Z" fill={c.gold}/>
    <path d="m25 29 4 2-5 3Z" fill={c.red}/><path d="m33 11 1-2 4 2-1 2Z" fill={c.red}/>
  </>;
}

function NoticeBoard({ c }) {
  return <>
    <path d="M11 34v3m19-3v3" stroke={c.ink} strokeWidth="2"/>
    <rect x="5" y="6" width="30" height="28" rx="3" fill={c.red}/>
    <path d="M8 10h24v21H8Z" fill={c.mauve} stroke="none"/>
    <path d="m11 11 14-1 2 16-14 1Z" fill={c.paper}/>
    <circle cx="18" cy="12" r="1.4" fill={c.gold} stroke="none"/>
    <path d="m15 17 7-.5m-6.5 5 6-.5" stroke={c.ink} strokeOpacity=".45"/>
    <path d="M27 22c-3 0-5 2-5 5v3l-2 2h14l-2-2v-3c0-3-2-5-5-5Z" fill={c.gold}/>
    <path d="M25 35h4M27 20v2" stroke={c.ink}/>
  </>;
}

function StudentPortrait({ c }) {
  return <>
    <path d="M14 7v-2h12v2" stroke={c.ink} strokeWidth="1.5"/>
    <rect x="7" y="7" width="26" height="29" rx="5" fill={c.paper}/>
    <path d="M7 12a5 5 0 0 1 5-5h16a5 5 0 0 1 5 5v2H7Z" fill={c.red}/>
    <path d="M17 10h6" stroke={c.paper} strokeOpacity=".75"/>
    <circle cx="20" cy="21" r="4.5" fill={c.gold}/>
    <path d="M12.5 32c.7-4.5 3.2-6.5 7.5-6.5s6.8 2 7.5 6.5" fill={c.red}/>
    <path d="m17 26 3 4 3-4" stroke={c.paper} strokeOpacity=".75"/>
    <path d="M15.5 20c1-3 3-3.5 4.5-3.5s3.5.5 4.5 3.5" fill={c.ink} stroke="none"/>
  </>;
}

function AcademicFolder({ c }) {
  return <>
    <path d="M6 14v-4a3 3 0 0 1 3-3h8l3 4h11a3 3 0 0 1 3 3v19H6Z" fill={c.gold}/>
    <path d="M7 16h26v16a3 3 0 0 1-3 3H10a3 3 0 0 1-3-3Z" fill={c.mauve}/>
    <path d="m13 21 9-5 10 5-10 5Z" fill={c.red}/>
    <path d="M16 23v5c4 3 8 3 12 0v-5" fill={c.paper}/>
    <path d="m13 21 9-5 10 5-10 5Z" fill={c.red}/>
    <path d="M32 21v8m-1 1h2" stroke={c.ink}/>
    <path d="M11 11h4" stroke={c.ink} strokeOpacity=".35"/>
  </>;
}

function CalendarPages({ c }) {
  return <>
    <path d="m8 9 26 2-2 25L6 34Z" fill={c.mauve}/>
    <rect x="6" y="7" width="27" height="27" rx="4" fill={c.paper}/>
    <path d="M6 12a5 5 0 0 1 5-5h17a5 5 0 0 1 5 5v4H6Z" fill={c.red}/>
    <path d="M13 4v6m13-6v6" stroke={c.ink} strokeWidth="2"/>
    <path d="M12 21h3m5 0h3m5 0h.1M12 27h3m5 0h3" stroke={c.ink} strokeOpacity=".4" strokeWidth="1.7"/>
    <path d="M33 25v5a4 4 0 0 1-4 4h-5Z" fill={c.gold}/>
  </>;
}

function CampusGuide({ c }) {
  return <>
    <path d="M10 6h20a3 3 0 0 1 3 3v25H10a4 4 0 0 1-4-4V10a4 4 0 0 1 4-4Z" fill={c.red}/>
    <path d="M11 6h19a3 3 0 0 1 3 3v21H11Z" fill={c.mauve}/>
    <path d="M11 30a3 3 0 0 0 0 6h22v-6Z" fill={c.paper}/>
    <path d="M14 33h16" stroke={c.ink} strokeOpacity=".3"/>
    <path d="m17 15 7-4 6 4-6 4Z" fill={c.red}/>
    <path d="M18 18v7h11v-7m-8 7v-5h5v5" stroke={c.ink}/>
    <path d="M15 25h17" stroke={c.ink}/>
    <path d="M28 7h5v12l-2.5-2L28 19Z" fill={c.gold}/>
  </>;
}

function PaletteFan({ c }) {
  return <>
    <path d="m11 28 13-19a3 3 0 0 1 4-1l6 4a3 3 0 0 1 1 4L22 35Z" fill={c.mauve}/>
    <path d="m9 28 6-23a3 3 0 0 1 3.5-2l7 2a3 3 0 0 1 2 3.5L21 34Z" fill={c.gold}/>
    <path d="M7 7a3 3 0 0 1 3-3h7a3 3 0 0 1 3 3v25a5 5 0 0 1-5 5h-3a5 5 0 0 1-5-5Z" fill={c.paper}/>
    <path d="M7 7a3 3 0 0 1 3-3h7a3 3 0 0 1 3 3v9H7Z" fill={c.red}/>
    <path d="M7 16h13v9H7Z" fill={c.mauve}/>
    <circle cx="13.5" cy="31.5" r="1.8" fill={c.gold}/>
    <path d="m25 18 6 4" stroke={c.red} strokeWidth="3"/>
  </>;
}

function ReminderBell({ c }) {
  return <>
    <path d="M9 8h14l6 6v19H9Z" fill={c.mauve}/>
    <path d="M23 8v6h6" fill={c.paper}/>
    <path d="M13 15h5m-5 5h7m-7 5h4" stroke={c.ink} strokeOpacity=".35"/>
    <path d="M25 15c-5 0-8 4-8 9v4l-3 4h22l-3-4v-4c0-5-3-9-8-9Z" fill={c.gold}/>
    <path d="M22 35a3 3 0 0 0 6 0" fill={c.red}/>
    <path d="M25 12v3m-7 17h15" stroke={c.ink}/>
    <path d="M21 22c0-2 1-3 2-3" stroke={c.paper} strokeWidth="2"/>
  </>;
}

function PrivacyShield({ c }) {
  return <>
    <path d="M20 4 34 9v10c0 8-5 14-14 19C11 33 6 27 6 19V9Z" fill={c.mauve}/>
    <path d="m20 8 10 4v7c0 6-3.5 11-10 15-6.5-4-10-9-10-15v-7Z" fill={c.paper}/>
    <path d="M15 20v-5a5 5 0 0 1 10 0v5" stroke={c.ink} strokeWidth="1.8"/>
    <rect x="13" y="19" width="14" height="11" rx="3" fill={c.red}/>
    <circle cx="20" cy="23.5" r="1.3" fill={c.gold} stroke="none"/>
    <path d="M20 24.5v2" stroke={c.gold}/>
  </>;
}

function CampusSeal({ c }) {
  return <>
    <path d="m11 5 20 1 4 27-24 3-5-5Z" fill={c.mauve}/>
    <rect x="6" y="4" width="27" height="30" rx="6" fill={c.red}/>
    <path d="M10 25V14h19v11M9 26h21M9 14l10.5-6L30 14" stroke={c.gold} strokeWidth="1.5"/>
    <path d="M17 25v-7h5v7m-8-9v7m12-7v7" stroke={c.gold} strokeWidth="1.2"/>
    <path d="M13 30h13" stroke={c.paper} strokeOpacity=".5"/>
  </>;
}

function SettingsSliders({ c }) {
  return <>
    <path d="M9 5v30M20 5v30M31 5v30" stroke={c.ink} strokeWidth="1.6"/>
    <rect x="4" y="11" width="10" height="9" rx="3" fill={c.red}/>
    <rect x="15" y="23" width="10" height="9" rx="3" fill={c.gold}/>
    <rect x="26" y="7" width="10" height="9" rx="3" fill={c.mauve}/>
    <path d="M7 14h4m7 12h4m7-16h4" stroke={c.paper} strokeOpacity=".75"/>
  </>;
}

const ICONS = { card: IdentityCard, schedule: Timetable, study: StudyBook, notices: NoticeBoard, profile: StudentPortrait, academic: AcademicFolder, calendar: CalendarPages, wiki: CampusGuide, appearance: PaletteFan, reminders: ReminderBell, privacy: PrivacyShield, about: CampusSeal, settings: SettingsSliders };

export default function CompactCampusIcon({ name, active = false, size = 30 }) {
  const Art = ICONS[name];
  if (!Art) return null;
  const c = { ink: active ? INK : '#806670', red: active ? '#963E4C' : '#B78390', gold: active ? '#E6C487' : '#EBD7B2', mauve: active ? '#DED3DE' : '#E9E0E8', paper: '#FCFAF7' };
  return <svg className={`compact-campus-icon${active ? ' is-active' : ''}`} width={size} height={size} viewBox="0 0 40 40" fill="none" stroke={c.ink} strokeWidth={active ? 1.45 : 1.3} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><Art c={c}/></svg>;
}
