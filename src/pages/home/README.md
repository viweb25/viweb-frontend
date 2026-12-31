# Home operations dashboard

Home loads the dashboard on demand. The page makes read-only requests using the existing session. Creating a project or following a link opens the existing product workflow. No dashboard endpoint, credentials, storage format or permission grants were added.

## Data sources

All paths below are GET requests relative to `/api/v1/organisations/{org_id}`, except the global module catalogue. A change of user, role or workspace remounts the dashboard and cancels outstanding reads.

| Existing endpoint | Display and interpretation |
| --- | --- |
| `/inspection-programs` | Published inspection shortcuts, camera schedule names and pending counts from current programs. |
| `/inspection-runs?review_status=pending` | All-date queue, including archived program history. The queue uses cursor pagination. If the queue is empty but current programs still report pending work, the summary count is retained with a link to the queue. |
| `/inspection-runs?from_at=…&until_at=…` | Program outcomes, recorded defect labels, reviews and recent activity. Pages contain up to 200 records and advance using `before_at` and `before_id`. |
| `/panels` | Panel status, name, latest save, linked datasets, area count, marked areas and passing test for the current revision. Draft tasks distinguish incomplete marking, validation and activation. |
| `/panels/{id}/scans` | Completed panel outcomes by finish time. The service returns at most the latest 100 starts per panel. At the cap the UI flags partial coverage even if all records happen to fit. |
| `/panels/{id}/scans/{scan}` | For non-passing scans, resolve failed checks against the saved template. Show explicit lighting, glare or exposure messages from check reasons. No photo analysis. |
| `/cameras` | Online count among registered cameras, last heartbeat, availability, current error messages and configured inspection intervals. A configured interval does not guarantee capture. |
| `/training-datasets` and `/training-datasets/{id}/jobs/latest` | Training queue, latest job outcome, recent job activity and reported mAP50–95 if available. Project summaries refresh every ten seconds during active training. |
| `/api/v1/modules` | Available and planned modules. Planned modules open product information only. |

## Interpretation and limits

- Status cards show a workspace snapshot across all dates. Refresh reloads the snapshot and analytics. Dates use browser-local calendar days with an exclusive upper bound at the following midnight. Trends group single days by hour and long ranges into at most 31 buckets.
- Each saved program run and completed panel scan counts once. Panel test scans are included. Pass rate is PASS divided by all returned results including REVIEW. REVIEW is the recorded outcome. Only program runs have a persisted review queue. Home does not change decisions.
- Defect frequencies count inspections per distinct failed part name or program defect label. Missing or extra counts alone do not identify a defective component. Repeated failure means the two latest results for the same panel or program within the selected dates both failed.
- Owners and administrators can switch between operations and engineering. The deployed role set has no independent engineer membership. Operators see published programs, active panel scans, workspace reviews and alerts. The dashboard does not request training data for operators or viewers. Viewers have no create, configure or run controls.
- Multi-request summaries are snapshots without transactional consistency. A failed read or capped history is indicated. Program history is paginated client-side. Panel and job requests run with bounded concurrency. Large workspaces would benefit from server-side summary queries.

## Backend requirements and integration

- Complete panel analytics need paginated, date-filterable scan history or aggregates and an explicit test/production flag. Persisted panel review status would be needed to add panel reviews to the queue.
- Editor-only unnamed parts and unaccepted AI suggestions need a workspace draft summary. Scheduling needs assignments, calibration, maintenance, retraining and next execution times.
- A durable alert stream is needed for service-wide incidents, structured lighting warnings, read receipts and acknowledgements. Camera messages and recorded check reasons provide limited evidence only. There is no general health indicator inferred from successful requests.
- A user audit stream and panel creation/version events are required for a full timeline. Release and roadmap dates require a release feed. Module availability alone cannot establish recency.
- The parallel setup work also edits `src/pages/Home.tsx`. Reconcile that entry point when integrating. The dashboard uses existing panel and scan routes. The query flags `setup=1`, `test=1`, `reports=1` and `all=1` select enhanced modes where implemented. On the base branch the corresponding routes open their default views, including the review tab on Results. New panel summary fields are optional in the dashboard to accommodate older servers.
