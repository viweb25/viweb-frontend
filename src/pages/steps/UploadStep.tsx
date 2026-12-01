import { DatasetWorkspace } from '../dataset/DatasetWorkspace';
import type { Project } from '../project/useProject';

/** Step 2: the dataset workspace (add, browse, filter and clean up photos). */
export function UploadStep({ project, orgId, datasetId }: { project: Project; orgId: string; datasetId: string }) {
  return <DatasetWorkspace project={project} orgId={orgId} datasetId={datasetId} />;
}
