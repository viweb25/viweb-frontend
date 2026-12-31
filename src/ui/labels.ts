/**
 * Shared page titles, sidebar labels, step names, statuses, and icons.
 *
 * Naming rules used in this file:
 *  - Use the words an operator or engineer says out loud ("Run inspection", not "Executor").
 *  - Sidebar labels are 1-3 words; page titles may be a little longer.
 *  - Descriptions are one sentence that says what you can do on the page.
 *
 * Some names are checked by the browser tests in `e2e/` — search there before renaming.
 */
import type { IconName } from './Icon';
import type { ShellPage, Step } from './common';

export const APP_NAME = 'Vision Studio';
export const DETECTION_PRODUCT = `${APP_NAME} Detect`;

/* ---------- Pages ---------- */

export type PageInfo = {
  /** Heading at the top of the page and in the browser tab. */
  title: string;
  /** Short name in the sidebar and breadcrumbs. */
  nav: string;
  /** One sentence under the heading. */
  description: string;
  icon: IconName;
  href: string;
};

export const PAGES: Record<ShellPage, PageInfo> = {
  home: {
    title: 'Workspace overview', nav: 'Home', icon: 'studioHome', href: '/',
    description: 'Your projects, models and latest inspection results at a glance.',
  },
  panels: {
    title: 'Panel templates', nav: 'Panels', icon: 'grid', href: '/panels',
    description: 'Map inspection zones on a complete panel and collect a close-up of each area.',
  },
  projects: {
    title: 'Projects', nav: 'Projects', icon: 'projectFiles', href: '/projects',
    description: 'Each project holds the photos, labels and trained models for one thing you want to detect.',
  },
  team: {
    title: 'Workspace and team', nav: 'Team', icon: 'team', href: '/team',
    description: 'Invite teammates, choose their roles and manage your account.',
  },
  teach: {
    title: 'Teach from one photo', nav: 'Teach from one photo', icon: 'bolt', href: '/teach',
    description: 'Use one photo of a good assembly. Vision Studio finds the parts for you to label.',
  },
  roi: {
    title: 'ROI Studio', nav: 'ROI Studio', icon: 'zone', href: '/roi',
    description: 'Draw the regions of interest (zones) where a model should look.',
  },
  inspect: {
    title: 'Quick check', nav: 'Quick check', icon: 'scan', href: '/inspect',
    description: 'Try any trained model on a photo or the live camera, without setting up a program.',
  },
  programs: {
    title: 'Inspection programs', nav: 'Inspection programs', icon: 'layers', href: '/programs',
    description: 'Choose where the model should look and what it should find. Publish a program when it is ready to use.',
  },
  program: {
    title: 'Inspection program', nav: 'Inspection program', icon: 'layers', href: '/programs',
    description: 'Set the zones and expected counts, test a draft and publish it for operators.',
  },
  cameras: {
    title: 'Cameras', nav: 'Cameras', href: '/cameras', icon: 'camera',
    description: 'Connect a factory camera and send snapshots to a published inspection.',
  },
  operator: {
    title: 'Run inspection', nav: 'Run inspection', icon: 'inspectLens', href: '/operator',
    description: 'Check parts on the line with a published program, from a photo or the camera.',
  },
  results: {
    title: 'Results and review', nav: 'Results and review', icon: 'report', href: '/results',
    description: 'Every inspected part with its photo. Check the unsure ones and send mistakes back to retrain.',
  },
  guide: {
    title: 'Getting started', nav: 'Help', icon: 'book', href: '/guide',
    description: 'A short walk through the whole flow, from first photo to live inspection.',
  },
  module: {
    title: 'Module', nav: 'Module', icon: 'grid', href: '/',
    description: '',
  },
};

/** Sidebar groups, top to bottom. Items are `PAGES` keys. */
export const NAV_GROUPS: { id: string; label: string; items: ShellPage[] }[] = [
  { id: 'workspace', label: 'Workspace', items: ['home', 'projects', 'cameras', 'operator', 'results'] },
  { id: 'support', label: 'Support', items: ['team', 'guide'] },
];

/** Which group a page belongs to, for breadcrumbs ("Inspection › Results and review"). */
export function pageGroup(page: ShellPage) {
  return NAV_GROUPS.find(group => group.items.includes(page))?.label;
}

/* ---------- Project steps ---------- */

export type StepInfo = {
  /** Name in the step bar. */
  label: string;
  /** Heading on the step page. */
  title: string;
  /** What the step is for, shown as a tooltip and under headings. */
  tip: string;
  icon: IconName;
};

export const STEP_INFO: Record<Step, StepInfo> = {
  detect: { label: 'Set up', title: 'Set up the project', icon: 'sliders', tip: 'Name the project and what to find, good or bad' },
  upload: { label: 'Photos', title: 'Add photos', icon: 'images', tip: 'Add photos like the ones your camera will see' },
  label: { label: 'Label', title: 'Label photos', icon: 'drawBox', tip: 'Draw a box around each thing in each photo' },
  train: { label: 'Train', title: 'Train a model', icon: 'brain', tip: 'Let the model learn from your boxes' },
  test: { label: 'Test', title: 'Test the model', icon: 'inspect', tip: 'Try the model on new photos' },
  use: { label: 'Use', title: 'Use the model', icon: 'rocket', tip: 'Create an inspection program for this model' },
};

/* ---------- Status words ---------- */

export type Tone = 'neutral' | 'info' | 'ok' | 'bad' | 'warn';

export type StatusInfo = { label: string; icon: IconName; tone: Tone };

/** Every status the UI shows, with one word, one icon and one colour each. */
export const STATUS = {
  pass: { label: 'Pass', icon: 'checkCircle', tone: 'ok' },
  fail: { label: 'Fail', icon: 'xCircle', tone: 'bad' },
  review: { label: 'Needs review', icon: 'alertCircle', tone: 'warn' },
  reviewed: { label: 'Reviewed', icon: 'check', tone: 'ok' },
  live: { label: 'Live', icon: 'live', tone: 'ok' },
  draft: { label: 'Draft', icon: 'edit', tone: 'neutral' },
  ready: { label: 'Ready', icon: 'checkCircle', tone: 'ok' },
  training: { label: 'Training', icon: 'hourglass', tone: 'info' },
  queued: { label: 'Queued', icon: 'clock', tone: 'neutral' },
  failed: { label: 'Failed', icon: 'alert', tone: 'bad' },
  canceled: { label: 'Canceled', icon: 'close', tone: 'neutral' },
  saved: { label: 'Saved', icon: 'check', tone: 'neutral' },
  saving: { label: 'Saving…', icon: 'refresh', tone: 'neutral' },
  unsaved: { label: 'Unsaved changes', icon: 'alertCircle', tone: 'warn' },
  comingSoon: { label: 'Coming soon', icon: 'clock', tone: 'neutral' },
} as const satisfies Record<string, StatusInfo>;

export type StatusKey = keyof typeof STATUS;

/* ---------- Roles ---------- */

export const ROLES: Record<string, { label: string; icon: IconName; description: string }> = {
  owner: { label: 'Owner', icon: 'key', description: 'Full control of the workspace' },
  admin: { label: 'Admin', icon: 'shield', description: 'Manages projects, programs and people' },
  operator: { label: 'Operator', icon: 'camera', description: 'Labels photos, trains models and runs inspections' },
  viewer: { label: 'Viewer', icon: 'eye', description: 'Views projects and results' },
};

/** Human label for a role key ("owner" → "Owner"); unknown roles are capitalised as-is. */
export function roleLabel(role: string) {
  return ROLES[role]?.label ?? role.charAt(0).toUpperCase() + role.slice(1);
}
