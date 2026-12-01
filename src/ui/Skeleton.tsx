import type { CSSProperties } from 'react';

/**
 * Grey placeholder shown while content loads. Purely visual: wrap a group of skeletons in an element
 * with `aria-busy="true"` (or use `label`) so screen readers hear that something is loading.
 */
export function Skeleton({ width, height, radius, lines, label, className, style }: {
  width?: number | string;
  height?: number | string;
  radius?: number | string;
  /** Render this many text lines instead of one block; the last line is shorter. */
  lines?: number;
  /** Announced to screen readers (rendered as a status region). */
  label?: string;
  className?: string;
  style?: CSSProperties;
}) {
  const live = label ? { role: 'status' as const, 'aria-label': label } : { 'aria-hidden': true as const };
  if (lines && lines > 0) {
    return <span className={`skeleton-lines${className ? ` ${className}` : ''}`} style={{ width, ...style }} {...live}>
      {Array.from({ length: lines }, (_, index) => <span key={index} className="skeleton text"
        style={{ width: index === lines - 1 && lines > 1 ? '60%' : '100%' }} />)}
    </span>;
  }
  return <span className={`skeleton${className ? ` ${className}` : ''}`}
    style={{ width: width ?? '100%', height: height ?? 16, borderRadius: radius, ...style }} {...live} />;
}

/** A grid of card-shaped skeletons, e.g. while a list of projects loads. */
export function SkeletonCards({ count = 3, height = 180, label = 'Loading…', className = 'projects' }: {
  count?: number;
  height?: number;
  label?: string;
  className?: string;
}) {
  return <div className={className} role="status" aria-label={label} aria-busy="true">
    {Array.from({ length: count }, (_, index) => <Skeleton key={index} height={height} />)}
  </div>;
}
