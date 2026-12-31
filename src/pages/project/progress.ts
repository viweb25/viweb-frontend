import type { ProjectSummary } from '../../services/api/trainingDatasets';
import type { ProgramSummary } from '../../services/api/inspectionPrograms';
import { parseRoute, projectHref, type Step } from '../../ui/common';
import { MIN_PHOTOS_TO_TRAIN } from './useProject';

export function progressKey(user: string, org: string) {
  return `vision-studio.progress.${user}.${org}`;
}

export function readProgress(key: string) {
  try { return localStorage.getItem(key); } catch { return null; }
}

export function remember(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* Server progress still works without storage. */ }
}

export function isReferenceProject(key: string, project: ProjectSummary) {
  return project.photo_count === 1 && readProgress(key + '.teach.' + project.id) === 'yes';
}

export function projectStatus(project: ProjectSummary): {
  label: string; step: Step; tone: 'live' | 'plain' | 'soft' | 'dark';
} {
  if (project.latest_status === 'queued' || project.latest_status === 'running') return { label: 'View training progress', step: 'train', tone: 'live' };
  if (!project.classes.length) return { label: 'Name the parts', step: 'detect', tone: 'plain' };
  if (project.latest_status === 'failed') return { label: 'Review training error', step: 'train', tone: 'soft' };
  if (project.model_count && project.labeled_count === project.photo_count) return { label: 'Test model', step: 'test', tone: 'dark' };
  if (project.photo_count < MIN_PHOTOS_TO_TRAIN) return { label: 'Add photos', step: 'upload', tone: 'soft' };
  if (project.labeled_count < project.photo_count) return { label: 'Label photos', step: 'label', tone: 'soft' };
  return { label: 'Check training readiness', step: 'train', tone: 'soft' };
}

export function nextAction(org: string, projects: ProjectSummary[], programs: ProgramSummary[], key: string, operator: boolean) {
  const route = parseRoute(readProgress(key) ?? '/');
  const live = programs.filter(p => p.published_revision != null);
  const run = (items: ProgramSummary[]) => ({
    title: items.length === 1 ? items[0].published_name || items[0].name : 'Choose a product',
    hint: 'Capture a photo or upload one to check a product and save the result.',
    href: items.length === 1 ? '/operator/' + encodeURIComponent(items[0].id) : '/operator',
    label: 'Start inspection',
  });
  if (route.page === 'operator') {
    const selected = live.find(p => p.id === route.program);
    if (selected) return run([selected]);
  }
  if (operator && live.length) return run(live);
  const draft = route.page === 'program' && programs.find(p => p.id === route.id);
  if (draft && draft.published_revision != null) return run([draft]);
  if (draft) return { title: draft.name, hint: 'Review the inspection zones and rules.', label: 'Continue setup', href: '/programs/' + encodeURIComponent(draft.id) };
  const id = (route.page === 'project' && route.org === org) || route.page === 'teach' || route.page === 'roi' ? route.dataset : undefined;
  const last = projects.find(p => p.id === id);
  const project = last ?? [...projects].sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0];
  if (!project) return live.length ? run(live) : null;
  const title = project.part_name;
  const status = projectStatus(project);
  const hint = status.step === 'upload' ? `Add at least ${MIN_PHOTOS_TO_TRAIN} training photos. You have ${project.photo_count} so far.`
    : status.step === 'detect' ? 'Enter the names of the parts you want the AI to find.'
    : status.tone === 'live' ? 'Training is in progress. You can leave this page and return later.'
    : `${project.labeled_count} of ${project.photo_count} photos reviewed · ${project.model_count} trained ${project.model_count === 1 ? 'model' : 'models'}`;
  if (last && route.page === 'roi') return { title, hint, label: 'Continue editing regions', href: '/roi/' + encodeURIComponent(last.id) };
  if ((last && route.page === 'teach') || (!last && isReferenceProject(key, project))) return { title, hint: 'Review the parts in your reference photo and try another photo.', label: status.tone === 'live' ? status.label : 'Continue teaching', href: '/teach/' + encodeURIComponent(project.id) };
  if (status.step === 'test') {
    const matching = programs.filter(p => p.dataset_id === project.id);
    const published = matching.filter(p => p.published_revision != null);
    if (published.length) return run(published);
    if (matching.length) return { title, hint: 'Test your draft before publishing it.', label: 'Continue inspection setup',
      href: matching.length === 1 ? '/programs/' + encodeURIComponent(matching[0].id) : '/programs' };
    if (readProgress(key + '.tested.' + project.id) === String(project.model_count)) {
      return { title, hint: 'Define what should pass or fail, then test your rules.', label: 'Set up inspection', href: '/programs?project=' + encodeURIComponent(project.id) };
    }
  }
  return { title, hint, label: status.label, href: projectHref(org, project.id, status.step) };
}
