/** Decorative drawings. The adjacent heading names each action. */
export function InspectionArt({ scene }: { scene: 'scan' | 'sample' | 'run' | 'results' }) {
  return <svg className="inspection-art" viewBox="0 0 300 172" aria-hidden="true" fill="none"
    stroke="#693c28" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <ellipse cx="151" cy="149" rx="110" ry="9" fill="#f3c69e" opacity=".42" stroke="none" />
    {scene === 'scan' && <>
      <path d="M57 55V34q0-12 12-12h28m106 0h28q12 0 12 12v21M57 111v22q0 12 12 12h28m106 0h28q12 0 12-12v-22" stroke="#ee6916" strokeWidth="5" />
      <path d="M93 51l57-26 57 26-57 27Z" fill="#ffdfac" />
      <path d="M93 51l57 27v65l-57-28Z" fill="#ffae5a" />
      <path d="M207 51l-57 27v65l57-28Z" fill="#f58430" />
      <path d="M116 40l57 27v19l13-6V61l-57-27" fill="#fff4df" />
      <path d="M104 87l28 13v18l-28-14Z" fill="white" />
      <path d="M110 96l15 7m-15-2 9 4" strokeWidth="1.5" />
      <path d="M69 83h162" stroke="#fff" strokeWidth="6" /><path d="M69 83h162" stroke="#f66409" strokeWidth="3"/>
      <circle cx="218" cy="119" r="21" fill="white" /><path d="M208 119l7 7 13-15" stroke="#dd5505" strokeWidth="4"/>
    </>}
    {scene === 'sample' && <>
      <g transform="rotate(-12 140 80)"><rect x="68" y="23" width="141" height="108" rx="10" fill="#ffb875" /></g>
      <g transform="rotate(6 150 90)">
        <rect x="88" y="31" width="140" height="109" rx="10" fill="white"/>
        <rect x="99" y="42" width="118" height="79" rx="5" fill="#fff0da"/>
        <circle cx="183" cy="65" r="11" fill="#ff932e" stroke="none"/>
        <path d="M99 102l33-31 31 32 17-14 37 27v5H99Z" fill="#ffc487"/>
      </g>
      <circle cx="195" cy="100" r="31" fill="#fff" fillOpacity=".7" strokeWidth="5"/>
      <path d="M218 122l23 25" strokeWidth="12"/><path d="M218 122l23 25" stroke="#f48936" strokeWidth="7"/>
      <path d="M182 96v-9h9m8 0h9v9m0 8v9h-9m-8 0h-9v-9" stroke="#e96710" strokeWidth="3"/>
    </>}
    {scene === 'run' && <>
      <rect x="41" y="113" width="218" height="31" rx="15" fill="#ffe2bf"/>
      {[58,95,132,169,206,243].map(x => <circle key={x} cx={x} cy="128" r="7" fill="white"/>)}
      <rect x="54" y="70" width="50" height="43" rx="3" fill="#ffc17a"/>
      <rect x="124" y="70" width="50" height="43" rx="3" fill="#ff9137"/>
      <path d="M75 71v16h9V71m60 0v16h10V71" fill="white"/>
      <path d="M207 113V26h-56" strokeWidth="12"/><path d="M207 113V26h-56" stroke="#ffb062" strokeWidth="7"/>
      <rect x="125" y="15" width="48" height="29" rx="6" fill="white"/>
      <path d="M135 44v9h28v-9Z" fill="#f88a32"/><path d="M136 55l-22 49h70l-22-49" fill="#ff7917" opacity=".2" stroke="none"/>
      <path d="M221 80h30m-9-9 10 9-10 9" stroke="#ee6812" strokeWidth="4"/>
    </>}
    {scene === 'results' && <>
      <rect x="98" y="23" width="104" height="122" rx="10" fill="#ffa555"/>
      <rect x="107" y="32" width="86" height="104" rx="6" fill="white"/>
      <rect x="127" y="15" width="46" height="26" rx="7" fill="#ffdfaf"/>
      {[62,86,110].map(y => <g key={y} transform={`translate(121 ${y})`}><path d="M0 0l5 5 10-12" stroke="#ec6510" strokeWidth="4"/><path d="M24 0h32"/></g>)}
    </>}
  </svg>;
}
