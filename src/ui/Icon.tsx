/**
 * SVG icon library. Every icon is one stroked path on a 24×24 grid (1.8px stroke, round caps),
 * so they all share the same weight and line up with text.
 *
 * To add an icon: add a `name: 'path data'` entry below (keep the group order), then use
 * `<Icon name="name" />`. Names describe the picture, not the place it is used — page and
 * step icons are chosen in `src/ui/labels.ts`.
 */
const paths = {
  /* ---- Brand and navigation ---- */
  logo: 'M5 5h14v14H5z',
  studioHome: 'M3 10 12 3l9 7v9q0 2-2 2h-4v-8H9v8H5q-2 0-2-2Z',
  projectFiles: 'M2 7q0-2 2-2h5l3 3h8q2 0 2 2v8q0 2-2 2H4q-2 0-2-2ZM7 13h10M7 16h6',
  inspectLens: 'M3 8V5q0-2 2-2h3m8 0h3q2 0 2 2v3m0 8v3q0 2-2 2h-3M8 21H5q-2 0-2-2v-3M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M10 12l1.5 1.5 2.5-3',
  report: 'M8 5H5v16h14V5h-3M8 3h8v4H8ZM8 12l1 1 2-2m2 1h3m-8 5 1 1 2-2m2 1h3',
  home: 'M3 10l9-7 9 7v10H3zM9 20v-6h6v6',
  grid: 'M4 5h6v6H4zM14 5h6v6h-6zM4 15h6v5H4zM14 15h6v5h-6z',
  layers: 'M12 3l9 5-9 5-9-5 9-5zM3 12l9 5 9-5M3 16l9 5 9-5',
  team: 'M9 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0M1 20v-1a4 4 0 0 1 4-4h2a4 4 0 0 1 4 4v1m10-13a3 3 0 1 1-6 0 3 3 0 0 1 6 0m-4 8h2a4 4 0 0 1 4 4v1',
  user: 'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2',
  userPlus: 'M14 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M2 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2M19 8v6m-3-3h6',
  building: 'M4 21V4h10v17M14 9h6v12M8 8h2m-2 4h2m-2 4h2M3 21h18',
  menu: 'M4 6h16M4 12h16M4 18h16',
  sidebar: 'M4 4h16v16H4zM9 4v16',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  help: 'M12 22a10 10 0 1 1 0-20 10 10 0 0 1 0 20zM9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6m0 3.5h.01',
  book: 'M4 4h6a2 2 0 0 1 2 2v14a2 2 0 0 0-2-2H4zM20 4h-6a2 2 0 0 0-2 2v14a2 2 0 0 1 2-2h6z',
  compass: 'M12 22a10 10 0 1 1 0-20 10 10 0 0 1 0 20zM15.5 8.5l-2 5-5 2 2-5z',
  logout: 'M10 4H4v16h6m3-12 4 4-4 4m-5-4h13',
  login: 'M14 4h6v16h-6M3 12h12m-4-4 4 4-4 4',

  /* ---- Arrows and chevrons ---- */
  arrow: 'M5 12h14m-6-6 6 6-6 6',
  back: 'M19 12H5m6-6-6 6 6 6',
  arrowUp: 'M12 19V5m-6 6 6-6 6 6',
  arrowDown: 'M12 5v14m-6-6 6 6 6-6',
  chevron: 'M9 6l6 6-6 6',
  chevronLeft: 'M15 6l-6 6 6 6',
  chevronDown: 'M6 9l6 6 6-6',
  chevronUp: 'M6 15l6-6 6 6',
  selector: 'M8 9l4-4 4 4M8 15l4 4 4-4',
  external: 'M14 4h6v6m0-6-9 9M10 6H4v14h14v-6',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',

  /* ---- Actions ---- */
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  check: 'M5 12l4 4L19 6',
  close: 'M6 6l12 12M18 6 6 18',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
  trash: 'M4 7h16M10 11v6m4-6v6M6 7l1 13h10l1-13M9 7V4h6v3',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  save: 'M5 4h11l3 3v13H5zM8 4v5h8V4M8 20v-6h8v6',
  undo: 'M9 14 4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3',
  redo: 'M15 14l5-5-5-5M20 9H9a5 5 0 0 0 0 10h3',
  refresh: 'M20 11a8 8 0 0 0-14.9-3M4 4v4h4m-4 5a8 8 0 0 0 14.9 3M20 20v-4h-4',
  upload: 'M12 16V4m-4 4 4-4 4 4M4 15v5h16v-5',
  download: 'M12 4v12m-4-4 4 4 4-4M4 15v5h16v-5',
  search: 'M11 18a7 7 0 1 1 0-14 7 7 0 0 1 0 14zm10 3-5-5',
  filter: 'M3 5h18l-7 8v6l-4 2v-8z',
  sort: 'M7 4v16m-3-3 3 3 3-3M17 20V4m-3 3 3-3 3 3',
  zoomIn: 'M11 18a7 7 0 1 1 0-14 7 7 0 0 1 0 14zm10 3-5-5M11 8v6m-3-3h6',
  zoomOut: 'M11 18a7 7 0 1 1 0-14 7 7 0 0 1 0 14zm10 3-5-5M8 11h6',
  maximize: 'M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5',
  send: 'M22 2 11 13M22 2l-7 20-4-9-9-4z',
  share: 'M12 15V3m-4 4 4-4 4 4M5 11H4v10h16V11h-1',
  publish: 'M12 20V8m-5 5 5-5 5 5M4 4h16',
  play: 'M8 4l13 8-13 8z',
  pause: 'M7 4h3v16H7zM14 4h3v16h-3z',
  stop: 'M6 6h12v12H6z',
  next: 'M5 4l10 8-10 8zM19 5v14',
  prev: 'M19 20 9 12l10-8zM5 19V5',
  dots: 'M5 12h.01M12 12h.01M19 12h.01',
  dotsVertical: 'M12 5h.01M12 12h.01M12 19h.01',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zm13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  eyeOff: 'M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6 0 10 7 10 7a17 17 0 0 1-3.2 3.9M6.6 6.6C3.8 8.4 2 12 2 12s4 7 10 7a9.6 9.6 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2',

  /* ---- Status ---- */
  checkCircle: 'M12 22a10 10 0 1 1 0-20 10 10 0 0 1 0 20zM8 12l3 3 5-6',
  xCircle: 'M12 22a10 10 0 1 1 0-20 10 10 0 0 1 0 20zM9 9l6 6m0-6-6 6',
  alert: 'M12 3l10 18H2zm0 6v4m0 4h.01',
  alertCircle: 'M12 22a10 10 0 1 1 0-20 10 10 0 0 1 0 20zm0-14v5m0 3.5h.01',
  info: 'M12 22a10 10 0 1 1 0-20 10 10 0 0 1 0 20zm0-11v6m0-9h.01',
  clock: 'M12 22a10 10 0 1 1 0-20 10 10 0 0 1 0 20zm0-15v5l3 3',
  hourglass: 'M6 3h12M6 21h12M7 3c0 5 10 5 10 9s-10 4-10 9M17 3c0 5-10 5-10 9s10 4 10 9',
  lock: 'M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4m-4 4v2',
  unlock: 'M6 11h12v10H6zM8 11V7a4 4 0 0 1 7.5-2m-3.5 10v2',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
  shieldCheck: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 12l2 2 4-4',
  flag: 'M5 21V4m0 0h11l-2 4 2 4H5',
  bell: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4',
  star: 'm12 3 2.8 5.7 6.3.9-4.5 4.4 1 6.3-5.6-3-5.6 3 1-6.3L3 9.6l6.2-.9z',
  circle: 'M12 21a9 9 0 1 1 0-18 9 9 0 0 1 0 18z',
  live: 'M12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM7.8 7.8a6 6 0 0 0 0 8.4m8.4 0a6 6 0 0 0 0-8.4M4.9 4.9a10 10 0 0 0 0 14.2m14.2 0a10 10 0 0 0 0-14.2',

  /* ---- Objects and data ---- */
  box: 'M4 4h16v16H4zM2 2h4v4H2zm16 16h4v4h-4z',
  cube: 'M12 2l9 5v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10',
  camera: 'M3 7h5l2-3h4l2 3h5v13H3zM16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
  video: 'M3 6h12v12H3zM15 10l6-3v10l-6-3',
  image: 'M3 5h18v14H3zM3 16l5-5 4 4 4-5 5 6M15 8h.01',
  images: 'M7 3h14v12H7zM3 7v14h14M7 12l4-4 3 3 2-2 5 5',
  folder: 'M3 6h6l2 2h10v11H3z',
  file: 'M6 3h9l4 4v14H6zM14 3v5h5',
  fileText: 'M6 3h9l4 4v14H6zM14 3v5h5M9 13h6m-6 4h6',
  database: 'M12 8c4.4 0 8-1.3 8-3s-3.6-3-8-3-8 1.3-8 3 3.6 3 8 3zM4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3',
  tag: 'M3 12V3h9l9 9-9 9zM8 8h.01',
  list: 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01',
  table: 'M3 5h18v14H3zM3 10h18M9 10v9',
  calendar: 'M4 5h16v16H4zM4 10h16M9 3v4m6-4v4',
  history: 'M3 12a9 9 0 1 0 3-6.7L3 8m0-5v5h5m4-1v5l3 3',
  hash: 'M5 9h14M5 15h14M10 3 8 21m8-18-2 18',
  percent: 'M19 5 5 19M7 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zm10 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  chart: 'M4 20V4m0 16h16M8 16v-5m4 5V8m4 8v-3',
  trend: 'M3 17l6-6 4 4 8-8M15 7h6v6',
  gauge: 'M12 21a9 9 0 1 1 9-9M12 12l4-4M3 12h2m7-9v2m7 7h2',
  activity: 'M3 12h4l3-8 4 16 3-8h4',
  mail: 'M3 5h18v14H3zm0 1 9 7 9-7',
  key: 'M14 10a4 4 0 1 0-3.5 4L4 20.5V22h3v-2h2v-2h2l1.5-1.5A4 4 0 0 0 14 10zm1.5-2h.01',
  palette: 'M12 22a10 10 0 1 1 10-10c0 2.5-2 3-4 3h-2a2 2 0 0 0-1 3.7c.5.4.6 1.2.2 1.8-.5.8-1.6 1.5-3.2 1.5zM7.5 11h.01M10 7h.01M15 7h.01',

  /* ---- Vision and inspection ---- */
  inspect: 'M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4M8 12l3 3 5-6',
  scan: 'M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4M4 12h16',
  target: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zm-6 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  crosshair: 'M12 21a9 9 0 1 1 0-18 9 9 0 0 1 0 18zM12 3v4m0 10v4M3 12h4m10 0h4',
  zone: 'M4 4h6M14 4h6v6M20 14v6h-6M10 20H4v-6M4 10V4',
  drawBox: 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M9 9h6v6H9z',
  crop: 'M6 2v14h14M2 6h14v14',
  move: 'M12 3v18M3 12h18M12 3l-3 3m3-3 3 3M12 21l-3-3m3 3 3-3M3 12l3-3m-3 3 3 3M21 12l-3-3m3 3-3 3',
  hand: 'M8 13V5.5a1.5 1.5 0 0 1 3 0V12m0-7.5a1.5 1.5 0 0 1 3 0V12m0-5.5a1.5 1.5 0 0 1 3 0V14a7 7 0 0 1-7 7 6 6 0 0 1-5-2.7L3.3 15a1.5 1.5 0 0 1 2.5-1.7L8 16',
  pointer: 'M5 3l14 7-6 2-2 6z',
  focus: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 8V5a2 2 0 0 1 2-2h3m8 0h3a2 2 0 0 1 2 2v3m0 8v3a2 2 0 0 1-2 2h-3m-8 0H5a2 2 0 0 1-2-2v-3',
  model: 'M12 2l9 5v10l-9 5-9-5V7zM12 12l9-5M12 12v10M12 12 3 7M7.5 4.5l9 5',
  cpu: 'M7 7h10v10H7zM10 3v4m4-4v4m-4 10v4m4-4v4M3 10h4m-4 4h4m10-4h4m-4 4h4',
  brain: 'M9 4a3 3 0 0 0-3 3 3 3 0 0 0-2 5 3 3 0 0 0 2 5 3 3 0 0 0 3 3 3 3 0 0 0 3-3V7a3 3 0 0 0-3-3zM15 4a3 3 0 0 1 3 3 3 3 0 0 1 2 5 3 3 0 0 1-2 5 3 3 0 0 1-3 3 3 3 0 0 1-3-3',
  bolt: 'M13 2 4 14h7l-1 8 10-12h-7z',
  sparkle: 'M12 3v4m0 10v4M3 12h4m10 0h4M6 6l2.5 2.5m7 7L18 18M6 18l2.5-2.5m7-7L18 6',
  wand: 'M4 20 15 9m-2-2 2-2 4 4-2 2M17 3v2m4 4h-2M19 5l1-1',
  rocket: 'M5 15c-1.5 1.5-2 5-2 5s3.5-.5 5-2M9 15l-3-3a12 12 0 0 1 12-8 12 12 0 0 1-8 12zm6-6h.01',
  sliders: 'M4 7h10m4 0h2M4 17h4m4 0h8M14 4v6M8 14v6',
  terminal: 'M3 5h18v14H3zM7 10l3 2-3 2m5 0h5',
  keyboard: 'M3 6h18v12H3zM7 10h.01M11 10h.01M15 10h.01M7 14h10',
  lightbulb: 'M9 18h6m-5 3h4M12 3a6 6 0 0 0-3.5 10.9c.6.4 1 1.1 1 1.8V16h5v-.3c0-.7.4-1.4 1-1.8A6 6 0 0 0 12 3z',
  factory: 'M3 21V10l6 4V10l6 4V6l6 3v12zM3 21h18M7 17h2m4 0h2',

  /* ---- Theme ---- */
  sun: 'M12 16a4 4 0 1 1 0-8 4 4 0 0 1 0 8zm0-14v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4m11.4-11.4 1.4-1.4',
  moon: 'M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z',
  monitor: 'M3 4h18v12H3zM8 20h8m-4-4v4',
} as const;

export type IconName = keyof typeof paths;

export function isIconName(name: string): name is IconName {
  return Object.prototype.hasOwnProperty.call(paths, name);
}

/**
 * Stroked SVG icon. Decorative by default (hidden from screen readers);
 * pass `label` when the icon is the only thing that carries meaning.
 */
export function Icon({ name, size, label, className }: {
  name: IconName;
  size?: number;
  /** Accessible name, for icons shown without visible text. */
  label?: string;
  className?: string;
}) {
  return <svg className={`icon${className ? ` ${className}` : ''}`} viewBox="0 0 24 24" width={size} height={size}
    fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"
    {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}>
    {label && <title>{label}</title>}
    <path d={paths[name] ?? paths.circle} />
  </svg>;
}

export function Logo() {
  return <span className="logo" aria-hidden="true">
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4" />
      <path d="m7 9 5-3 5 3v6l-5 3-5-3Zm0 0 5 3 5-3m-5 3v6" strokeWidth="1.6" />
    </svg>
  </span>;
}
