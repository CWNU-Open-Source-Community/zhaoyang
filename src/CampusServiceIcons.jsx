const C = { ink: '#49333C', red: '#963E4C', redLight: '#B86B79', gold: '#E6C487', goldDeep: '#BE995B', mauve: '#DED3DE', paper: '#FCFAF7', shadow: '#34272D' };

function Frame({ children }) {
  return <svg className="campus-service-art" viewBox="0 0 56 56" width="56" height="56" fill="none" stroke={C.ink} strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <ellipse cx="28" cy="49" rx="20" ry="3" fill={C.shadow} fillOpacity=".075" stroke="none"/>
    {children}
  </svg>;
}

function WalletArt() {
  return <Frame>
    <path d="M9 22v-5.5A3.5 3.5 0 0 1 12.5 13H40v12" fill={C.goldDeep}/>
    <rect x="15" y="7" width="29" height="24" rx="3" transform="rotate(9 15 7)" fill={C.mauve}/>
    <path d="m17 15 25 4" stroke={C.red} strokeWidth="4"/>
    <path d="m19 22 8 1.3" stroke={C.ink} strokeOpacity=".4"/>
    <path d="M8 22a4 4 0 0 1 4-4h29a4 4 0 0 1 4 4v20a4 4 0 0 1-4 4H12a4 4 0 0 1-4-4Z" fill={C.red}/>
    <path d="M12 23h27M13 41h23" stroke={C.paper} strokeOpacity=".2" strokeDasharray="1.5 2.5"/>
    <path d="M38 27h9v11h-9a5.5 5.5 0 0 1 0-11Z" fill={C.gold}/>
    <circle cx="39" cy="32.5" r="1.5" fill={C.ink} stroke="none"/>
    <circle cx="45" cy="13" r="7" fill={C.gold}/><path d="M45 10v6m-3-3h6" stroke={C.ink} strokeWidth="1.5"/>
  </Frame>;
}

function ScanArt() {
  return <Frame>
    <path d="M8 18V9h9M39 9h9v9M8 38v9h9M39 47h9v-9" stroke={C.red} strokeWidth="2.6"/>
    <rect x="15" y="13" width="26" height="30" rx="4" fill={C.paper}/>
    <path d="M15 18a5 5 0 0 1 5-5h16a5 5 0 0 1 5 5v3H15Z" fill={C.mauve}/>
    <path d="M20 35c0-3 1.8-5 4.5-5s4.5 2 4.5 5" fill={C.redLight} stroke="none"/>
    <circle cx="24.5" cy="26" r="3" fill={C.redLight} stroke="none"/>
    <path d="M32 28h5m-5 5h4M20 38h16" stroke={C.ink} strokeOpacity=".45"/>
    <path d="M5 26h46" stroke={C.gold} strokeWidth="3.5"/><path d="M7 26h42" stroke={C.goldDeep} strokeWidth=".8"/>
  </Frame>;
}

function BillArt() {
  return <Frame>
    <path d="M17 9h22l8 8v28H17Z" fill={C.mauve} strokeOpacity=".55"/>
    <path d="M11 6h23l9 9v32l-4-2-4 2-4-2-4 2-4-2-4 2-4-2-4 2Z" fill={C.paper}/>
    <path d="M34 6v9h9" fill={C.gold}/>
    <rect x="17" y="14" width="11" height="4" rx="1" fill={C.red} stroke="none"/>
    <path d="M17 24h3m5 0h11M17 29h3m5 0h11M17 34h3m5 0h7" stroke={C.ink} strokeOpacity=".45"/>
    <path d="M17 39h18" stroke={C.red} strokeWidth="1.8"/>
    <circle cx="42" cy="39" r="8" fill={C.gold}/><path d="m39 35 3 4 3-4m-5 4h4m-4 3h4m-2-3v6" strokeWidth="1.2"/>
  </Frame>;
}

function CardShieldArt() {
  return <Frame>
    <rect x="7" y="10" width="36" height="32" rx="5" fill={C.mauve} transform="rotate(-5 7 10)"/>
    <rect x="9" y="13" width="36" height="30" rx="4" fill={C.paper}/>
    <path d="M9 18a5 5 0 0 1 5-5h26a5 5 0 0 1 5 5v4H9Z" fill={C.red}/>
    <path d="M16 17h11" stroke={C.paper} strokeWidth="1.4" strokeOpacity=".65"/>
    <circle cx="20" cy="29" r="3" fill={C.redLight} stroke="none"/>
    <path d="M14.5 38c.5-3.5 2.3-5 5.5-5s5 1.5 5.5 5" fill={C.redLight} stroke="none"/>
    <path d="M30 28h8m-8 5h5" stroke={C.ink} strokeOpacity=".4"/>
    <path d="m41 27 10 4v6c0 5-4 10-10 13-6-3-10-8-10-13v-6Z" fill={C.gold}/>
    <path d="m36.5 38 3 3 6-7" stroke={C.red} strokeWidth="2"/>
  </Frame>;
}

function LibraryArt() {
  return <Frame>
    <path d="M8 19 28 7l20 12Z" fill={C.red}/>
    <path d="M12 21h32v23H12Z" fill={C.paper}/>
    <path d="M10 19h36v4H10Z" fill={C.gold}/>
    <path d="M15 25h5v18h-5Zm11 0h5v18h-5Zm11 0h5v18h-5Z" fill={C.mauve}/>
    <path d="M8 44h40v4H8Z" fill={C.gold}/><path d="M6 49h44" stroke={C.ink} strokeOpacity=".5"/>
    <path d="M24 18v-5h8v5" stroke={C.gold} strokeWidth="1.2"/>
    <path d="M21 35c4-1 7 0 9 2v11c-3-2-6-3-10-2V35Zm9 2c3-2 6-3 10-2l1 11c-4-1-7 0-11 2Z" fill={C.redLight}/>
    <path d="M30 37v11m-6-9 3 1m7-1 3-1" stroke={C.paper} strokeOpacity=".7" strokeWidth="1"/>
  </Frame>;
}

function ElectricityArt() {
  return <Frame>
    <rect x="9" y="7" width="31" height="40" rx="6" fill={C.mauve}/>
    <rect x="12" y="9" width="25" height="35" rx="4" fill={C.paper}/>
    <rect x="16" y="14" width="17" height="10" rx="2" fill={C.gold}/>
    <path d="M20 17v4m4-4v4m4-4v4" stroke={C.ink} strokeOpacity=".55" strokeWidth="1.8"/>
    <path d="m25 28-5 7h5l-2 6 7-9h-5l2-4" fill={C.red} stroke="none"/>
    <path d="M39 33v-6m7 6v-6m-13 8h16v5a8 8 0 0 1-16 0Z" fill={C.redLight}/>
    <path d="M41 47v3h-7" strokeWidth="2"/>
    <path d="M37 37h8" stroke={C.paper} strokeOpacity=".6"/>
  </Frame>;
}

function RegistrationArt() {
  return <Frame>
    <path d="M8 14h38v10a5 5 0 0 0 0 10v10H8V34a5 5 0 0 0 0-10Z" fill={C.mauve} transform="rotate(-7 27 29)"/>
    <path d="M8 16h38v9a5 5 0 0 0 0 10v10H8V35a5 5 0 0 0 0-10Z" fill={C.paper}/>
    <path d="M8 16h11v29H8V35a5 5 0 0 0 0-10Z" fill={C.red}/>
    <path d="M20 20v21" stroke={C.ink} strokeOpacity=".35" strokeDasharray="1.5 2.5"/>
    <path d="M25 24h13m-13 6h8m-8 6h7" stroke={C.ink} strokeOpacity=".4"/>
    <path d="m34 37 10-19 5 3-10 19-6 3Z" fill={C.gold}/>
    <path d="m44 18 1.5-3a2 2 0 0 1 2.7-.8l1.5.8a2 2 0 0 1 .8 2.7L49 21Z" fill={C.redLight}/>
    <path d="m34 37 5 3-6 3Z" fill={C.ink}/><path d="m37 35 8-15" stroke={C.paper} strokeOpacity=".65" strokeWidth="1"/>
  </Frame>;
}

function LabArt() {
  return <Frame>
    <path d="M7 43h40v5H7Z" fill={C.red}/><path d="M11 48v3m32-3v3" stroke={C.ink} strokeWidth="2"/>
    <path d="M14 42v-4h22v4" fill={C.mauve}/>
    <path d="m18 34 6-10 6 3-5 8Z" fill={C.gold}/>
    <path d="m20 15 5-7 12 8-5 7Z" fill={C.redLight}/>
    <path d="m24 10 3-4 12 8-3 4Z" fill={C.mauve}/>
    <path d="M32 22c7 2 9 7 7 13-1 4-5 6-10 6" stroke={C.ink} strokeWidth="4"/>
    <path d="M12 35h20" stroke={C.red} strokeWidth="2"/>
    <circle cx="29" cy="24" r="4" fill={C.gold}/>
    <circle cx="43" cy="37" r="10" fill={C.paper}/><circle cx="43" cy="37" r="7.5" fill={C.gold} stroke="none"/>
    <path d="M43 32v5l3 2" stroke={C.red} strokeWidth="1.7"/>
  </Frame>;
}

function LaundryArt() {
  return <Frame>
    <rect x="10" y="9" width="36" height="39" rx="5" fill={C.mauve}/>
    <rect x="8" y="7" width="36" height="39" rx="5" fill={C.paper}/>
    <path d="M8 18h36" strokeOpacity=".45"/>
    <rect x="13" y="11" width="11" height="3" rx="1" fill={C.gold} stroke="none"/>
    <circle cx="36" cy="12.5" r="2" fill={C.red}/>
    <circle cx="26" cy="31" r="11.5" fill={C.red}/>
    <circle cx="26" cy="31" r="8.2" fill={C.mauve}/>
    <path d="M19 32c3-4 5 4 8 1s3-3 6-1v3c-2 6-12 7-14-3Z" fill={C.redLight} stroke="none"/>
    <path d="m22 26 3-2m8 5v4" stroke={C.paper} strokeWidth="1.6"/>
    <path d="M13 46v3m26-3v3" strokeWidth="2.4"/>
    <path d="m43 6 3-4 2 4 4 1-4 2-1 4-2-4-4-1Z" fill={C.gold} strokeWidth=".8"/>
  </Frame>;
}

function WaterArt() {
  return <Frame>
    <path d="M17 9h24v34H17Z" fill={C.mauve}/>
    <path d="M15 7h23v34H15Z" fill={C.paper}/>
    <rect x="19" y="12" width="15" height="7" rx="1.5" fill={C.gold}/>
    <path d="M22 15h3m3 0h3" strokeOpacity=".5"/>
    <path d="M25 24v4h-7v5" stroke={C.red} strokeWidth="4"/>
    <path d="M21 22h8" stroke={C.red} strokeWidth="2.5"/>
    <path d="M13 42h29v5H13Z" fill={C.red}/>
    <path d="M14 36h13l-1.5 10h-10Z" fill={C.gold}/>
    <path d="M27 38h3a3 3 0 0 1 0 6h-4" stroke={C.goldDeep} strokeWidth="2"/>
    <path d="M42 25c0 0-7 8-7 12a7 7 0 0 0 14 0c0-4-7-12-7-12Z" fill={C.mauve}/>
    <path d="M39 36c-1 3 0 5 3 5" stroke={C.paper} strokeWidth="1.8"/>
    <path d="M8 23c-2-2 2-3 0-5m-4 9c-2-2 2-3 0-5" stroke={C.redLight} strokeWidth="1.2"/>
  </Frame>;
}

const ART = { wallet: WalletArt, scan: ScanArt, bill: BillArt, shield: CardShieldArt, library: LibraryArt, electricity: ElectricityArt, registration: RegistrationArt, lab: LabArt, laundry: LaundryArt, water: WaterArt };

export default function CampusServiceIcon({ name }) {
  const Art = ART[name];
  return Art ? <Art/> : null;
}
