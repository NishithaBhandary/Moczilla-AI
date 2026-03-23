import Agent from "@/components/Agent";
import { getCurrentUser } from "@/lib/actions/auth.action";

const Page = async ({ searchParams }: { searchParams: Record<string,string> }) => {
  const user = await getCurrentUser();
  const autoStart = searchParams?.autostart === '1' || searchParams?.autostart === 'true';
  const templateId = searchParams?.template ?? null;

  return (
    <>
      <h3>Interview generation</h3>

      <Agent
        userName={user?.name ?? 'User'}
        userId={user?.id}
        type="generate"
        autoStart={autoStart}
        // pass template id via interviewId prop for generate flow
        interviewId={templateId ?? undefined}
      />
    </>
  );
};

export default Page;
