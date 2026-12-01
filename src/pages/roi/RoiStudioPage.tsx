/* ROI Studio: golden reference + regions of interest with per-region inspection rules. */
export function RoiStudioPage({ orgId, datasetId }: { orgId: string; datasetId?: string }) {
  return <main className="page workspace-page" data-org={orgId} data-dataset={datasetId}>
    <header className="page-head"><div><h1>ROI Studio</h1><p>Mark regions on a golden reference and set a rule for each.</p></div></header>
  </main>;
}
