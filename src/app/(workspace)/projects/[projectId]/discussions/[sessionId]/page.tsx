import { ProjectWorkspace } from "@/components/projects/project-workspace";
export default async function Page({
  params,
}: {
  params: Promise<{ projectId: string; sessionId: string }>;
}) {
  const { projectId, sessionId } = await params;
  return (
    <ProjectWorkspace
      key={`${projectId}:${sessionId}`}
      projectId={projectId}
      sessionId={sessionId}
    />
  );
}
