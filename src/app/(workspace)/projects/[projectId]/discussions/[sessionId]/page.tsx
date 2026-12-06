import { ProjectWorkspace } from "@/components/projects/project-workspace";
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string; sessionId: string }>;
  searchParams: Promise<{ assistant?: string | string[] }>;
}) {
  const { projectId, sessionId } = await params;
  const { assistant } = await searchParams;
  return (
    <ProjectWorkspace
      key={`${projectId}:${sessionId}`}
      projectId={projectId}
      sessionId={sessionId}
      initialAssistantOpen={assistant === "open"}
    />
  );
}
