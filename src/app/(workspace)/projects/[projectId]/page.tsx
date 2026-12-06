import { ProjectWorkspace } from "@/components/projects/project-workspace";

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<{ assistant?: string | string[] }>;
}) {
  const [{ projectId }, query] = await Promise.all([params, searchParams]);
  return (
    <ProjectWorkspace
      key={projectId}
      projectId={projectId}
      initialAssistantOpen={query.assistant === "open"}
    />
  );
}
