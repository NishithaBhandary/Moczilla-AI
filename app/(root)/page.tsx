import Link from "next/link";
import Image from "next/image";

import { Button } from "@/components/ui/button";
import InterviewCard from "@/components/InterviewCard";
import { getFeedbackByInterviewId } from '@/lib/actions/general.action';

import { getCurrentUser } from "@/lib/actions/auth.action";
import { redirect } from 'next/navigation';
import {
  getInterviewsByUserId,
  getLatestInterviews,
} from "@/lib/actions/general.action";
import { db } from '@/firebase/admin';
import builtinsData from '../../data/builtins.json';
// `types/index.d.ts` declares global interfaces (Interview, User, etc.).
// No import is necessary.

async function Home() {
  let user: User | null = null;
  try {
    user = await getCurrentUser();
  } catch (err) {
    console.warn('getCurrentUser failed in Home, continuing as anonymous:', err);
    user = null;
  }

  // If not signed in, send them to the sign-in page first
  if (!user) {
    redirect('/sign-in');
  }

  // If no user is signed in, avoid calling server actions that require a userId
  let userInterviews: Interview[] | null = [];
  let allInterview: Interview[] | null = [];

  // Helper to normalize tech arrays from different interview shapes (some builtins use `tags`)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const normalizeTech = (it: any): string[] => {
    if (Array.isArray(it?.techstack)) return it.techstack as string[];
    if (Array.isArray(it?.tags)) return it.tags as string[];
    return [];
  };

  if (user?.id) {
    const results = await Promise.all([
      getInterviewsByUserId(user.id),
      getLatestInterviews({ userId: user.id }),
    ]);

    userInterviews = results[0] ?? [];
    allInterview = results[1] ?? [];
  }

  // Load built-in interviews (from Firestore if available, otherwise from data/builtins.json)
  let builtins: Interview[] = [];
  try {
    // try Firestore first
    const snap = await db.collection('interviews').where('builtin', '==', true).limit(20).get();
    if (snap && snap.docs && snap.docs.length > 0) {
      builtins = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) })) as Interview[];
    } else {
      // No docs found in Firestore — fall back to bundled JSON so the UI still has content
      builtins = (builtinsData as unknown) as Interview[];
    }
  } catch (err) {
    // If Firestore/admin isn't available or query fails, fall back to the bundled JSON
    // Use a static import so we don't rely on process.cwd() at runtime.
    try {
      builtins = (builtinsData as unknown) as Interview[];
    } catch (loadErr) {
      console.error('Failed to load builtins fallback:', loadErr, err);
      builtins = [];
    }
  }

  const hasPastInterviews = (userInterviews?.length ?? 0) > 0;
  const hasUpcomingInterviews = (allInterview?.length ?? 0) > 0;

  // Helper to fetch feedback for a list of interviews in parallel
  const fetchFeedbackFor = async (list: Interview[] | null) => {
    if (!list || list.length === 0) return {} as Record<string, Feedback | null>;
    const entries = await Promise.all(
      list.map(async (it) => {
        try {
          const fb = await getFeedbackByInterviewId({ interviewId: it.id, userId: user?.id });
          return [it.id, fb ?? null] as const;
        } catch (e) {
          console.warn('Failed to fetch feedback for', it.id, e);
          return [it.id, null] as const;
        }
      })
    );
    return Object.fromEntries(entries) as Record<string, Feedback | null>;
  };

  // Resolve feedback maps for both lists so we can pass them into InterviewCard synchronously
  const [userFeedbackMap, builtinFeedbackMap] = await Promise.all([
    fetchFeedbackFor(userInterviews),
    fetchFeedbackFor(builtins),
  ]);

  return (
    <>
      <section className="card-cta">
        <div className="flex flex-col gap-6 max-w-lg">
          <h2>Get Interview-Ready with AI-Powered Practice & Feedback</h2>
          <p className="text-lg">
            Practice real interview questions & get instant feedback
          </p>

          <Button asChild className="btn-primary max-sm:w-full">
            <Link href="/interview">Start an Interview</Link>
          </Button>
        </div>

        <Image
          src="/robot.png"
          alt="robo-dude"
          width={400}
          height={400}
          className="max-sm:hidden"
        />
      </section>

      <section className="flex flex-col gap-6 mt-8">
        <h2 className="text-3xl font-bold">Your Past Interviews</h2>

        <div className="interviews-section grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {hasPastInterviews ? (
            userInterviews?.map((interview) => (
              <InterviewCard
                key={interview.id}
                userId={user?.id}
                interviewId={interview.id}
                role={interview.role}
                type={interview.type}
                techstack={normalizeTech(interview)}
                createdAt={interview.createdAt}
                feedback={userFeedbackMap?.[interview.id] ?? null}
              />
            ))
          ) : (
            <p>You haven&apos;t taken any interviews yet</p>
          )}
        </div>
      </section>

      <section className="flex flex-col gap-6 mt-12">
        <h2 className="text-3xl font-bold">Pick Your Interview</h2>

        <div className="interviews-section grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
          {/* Render built-in interviews first */}
          {builtins.length > 0 ? (
            builtins.map((interview) => (
              <InterviewCard
                key={interview.id}
                userId={user?.id}
                interviewId={interview.id}
                role={interview.role}
                type={interview.type}
                techstack={normalizeTech(interview)}
                createdAt={interview.createdAt}
                title={interview.title}
                cover={interview.cover}
                description={interview.description}
                feedback={builtinFeedbackMap?.[interview.id] ?? null}
              />
            ))
          ) : hasUpcomingInterviews ? (
            allInterview?.map((interview) => (
              <InterviewCard
                key={interview.id}
                userId={user?.id}
                interviewId={interview.id}
                role={interview.role}
                type={interview.type}
                techstack={normalizeTech(interview)}
                createdAt={interview.createdAt}
              />
            ))
          ) : (
            <p>There are no interviews available</p>
          )}
        </div>
      </section>
    </>
  );
}

export default Home;
