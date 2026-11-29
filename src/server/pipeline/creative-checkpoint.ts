import "server-only";

import { db, setJobProgress, updateProject } from "@/lib/database";
import { creativeCheckpoints, type CreativeCheckpoint } from "@/lib/creative-workflow";

export function saveCreativeCheckpoint(
  projectId: string,
  jobId: string,
  stage: CreativeCheckpoint,
) {
  const save = db.transaction(() => {
    updateProject(projectId, { status: "draft" });
    setJobProgress(jobId, {
      status: "completed",
      stage,
      progress: 100,
      message: creativeCheckpoints[stage].title,
      detail: creativeCheckpoints[stage].description,
    });
  });
  save.immediate();
}
