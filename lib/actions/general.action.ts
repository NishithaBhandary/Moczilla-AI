"use server";

import { generateObject, generateText } from "ai";
import { vertex } from "@/lib/vertex";

import { db } from "@/firebase/admin";
import { feedbackSchema } from "@/constants";

export async function createFeedback(params: CreateFeedbackParams) {
  const { interviewId, userId, transcript, feedbackId, expressionFeedback } = params;

  try {
    const formattedTranscript = transcript
      .map(
        (sentence: { role: string; content: string }) =>
          `- ${sentence.role}: ${sentence.content}\n`
      )
      .join("");

  let feedbackObj: unknown | null = null;

    // helper to bound AI calls to avoid long waits. Increased to 30s for reliability.
    const withTimeout = async <T,>(p: Promise<T>, ms = 30000): Promise<T> => {
      return await Promise.race([
        p,
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('AI timeout')), ms)),
      ] as const);
    };

    // Local deterministic fallback generator to provide a useful feedback
    // object when AI providers are unavailable. This prevents empty UIs and
    // gives the user actionable hints until the AI provider is fixed.
    const localFallbackFeedback = (transcriptText: string) => {
      // Basic heuristics: short transcript -> low scores; mention of keywords
      // could bump technical score (very naive but useful as a stopgap).
      const len = String(transcriptText ?? '').length;
      const base = Math.min(70, Math.max(20, Math.floor(len / 20)));
      const categoryScores = [
        { name: 'Communication Skills', score: Math.max(10, Math.min(100, base + 5)), comment: 'Could not analyze deeply because AI provider was unavailable. This is a best-effort fallback.' },
        { name: 'Technical Knowledge', score: Math.max(10, Math.min(100, base)), comment: 'Technical evaluation unavailable; please regenerate feedback when the AI provider is reachable.' },
        { name: 'Problem-Solving', score: Math.max(10, Math.min(100, Math.floor(base * 0.8))), comment: 'Problem-solving assessment unavailable; try again later.' },
        { name: 'Cultural & Role Fit', score: Math.max(10, Math.min(100, Math.floor(base * 0.9))), comment: 'Role fit could not be assessed fully.' },
        { name: 'Confidence & Clarity', score: Math.max(10, Math.min(100, base + 2)), comment: 'Confidence assessment unavailable; please retry.' },
      ];

      const strengths = ['Engaged during the interview (fallback).'];
      const areasForImprovement = ['Full feedback unavailable — AI provider timed out or is misconfigured. Please regenerate when services are healthy.'];

      const totalScore = Math.round(categoryScores.reduce((s, c) => s + c.score, 0) / categoryScores.length);

      return {
        totalScore,
        categoryScores,
        strengths,
        areasForImprovement,
        finalAssessment: 'Partial feedback generated using a local fallback because AI providers were unavailable. Please regenerate feedback when your AI provider is configured.',
        generationFallback: true,
      } as const;
    };

    try {
      // attempt structured generation - single attempt, no retries to save API quota
      console.log('Calling Vertex AI for feedback generation...');
      const objectRes = await withTimeout(
        generateObject({
          model: vertex("gemini-2.0-flash"),
          schema: feedbackSchema,
          maxRetries: 0, // Disable SDK internal retries to save API quota
          prompt: `
        You are an AI interviewer analyzing a mock interview. Your task is to evaluate the candidate based on structured categories. Be thorough and detailed in your analysis. Don't be lenient with the candidate. If there are mistakes or areas for improvement, point them out.
        Transcript:
        ${formattedTranscript}

        Please score the candidate from 0 to 100 in the following areas. Return exactly these 5 categories:
        - **Communication Skills**: Clarity, articulation, structured responses.
        - **Technical Knowledge**: Understanding of key concepts for the role.
        - **Problem Solving**: Ability to analyze problems and propose solutions.
        - **Cultural Fit**: Alignment with company values and job role.
        - **Confidence and Clarity**: Confidence in responses, engagement, and clarity.
        `,
        })
      );
      console.log('Vertex AI feedback response received');

      feedbackObj = (objectRes as { object?: unknown })?.object ?? null;
    } catch (err) {
      console.error('generateObject failed or timed out, using local fallback:', err);
      // If AI fails, generate a deterministic local fallback so
      // the UI shows helpful content rather than empty lists.
      feedbackObj = localFallbackFeedback(formattedTranscript);
    }

    const fb = (feedbackObj ?? {}) as Record<string, unknown>;

    // Normalize category scores: accept several shapes produced by different
    // providers and convert to a stable shape the UI expects: { name, score, comment }
    const rawCats = (fb.categoryScores as unknown[]) ?? [];
    const categoryScores = rawCats.map((c) => {
      const obj = c as Record<string, unknown>;
      // common provider keys: 'category' or 'name' for the title; 'feedback' or
      // 'comment' for explanatory text; 'score' numeric value
      const name = (obj["name"] ?? obj["category"] ?? obj["title"] ?? "") as string;
      const score = typeof obj["score"] === "number" ? (obj["score"] as number) : Number(obj["score"] ?? 0);
      const comment = (obj["comment"] ?? obj["feedback"] ?? obj["explanation"] ?? "") as string;
      return { name, score, comment };
    });

    // Ensure strengths and areas are arrays of strings even if provider returned a single string or nested objects
    const toStringArray = (v: unknown): string[] => {
      if (!v) return [];
      if (Array.isArray(v)) return v.map((x) => (typeof x === "string" ? x : JSON.stringify(x)));
      if (typeof v === "string") {
        try {
          // sometimes providers return JSON stringified arrays
          const parsed = JSON.parse(v);
          if (Array.isArray(parsed)) return parsed.map((x) => (typeof x === "string" ? x : JSON.stringify(x)));
        } catch {
          // ignore parse error
        }
        return [v];
      }
      // fallback: stringify whatever it is
      return [JSON.stringify(v)];
    };

    const strengths = toStringArray(fb.strengths ?? fb.strengthsList ?? fb.strongPoints);
    const areasForImprovement = toStringArray(fb.areasForImprovement ?? fb.improvementAreas ?? fb.weaknesses);

    let finalAssessment =
      typeof fb.finalAssessment === "string"
        ? (fb.finalAssessment as string)
        : typeof fb.finalAssessment === "object"
        ? JSON.stringify(fb.finalAssessment)
        : String(fb.finalAssessment ?? "");

    // If the model returned a JSON-like string (sometimes prefixed with
    // 'json ' or containing an embedded JSON object), try to extract and
    // pretty-print it so the UI shows readable content instead of a raw
    // single-line blob.
    const tryExtractJson = (s: string): string => {
      if (!s || typeof s !== 'string') return s;

      // Remove common markdown code fences and language tags (```json ... ```)
      // and also remove single backtick fences. This helps when models
      // return outputs wrapped in Markdown.
      const stripCodeFences = (input: string) => {
        let out = input.trim();
        // remove leading ```lang or ```
        out = out.replace(/^```[a-zA-Z0-9-_]*\n?/, "");
        // remove trailing ```
        out = out.replace(/\n?```$/, "");
        // remove single backtick fencing
        out = out.replace(/^`/, "").replace(/`$/, "");
        return out.trim();
      };

      const stripped = stripCodeFences(s);

      // some models prefix with the word 'json' before the object
      const maybe = stripped.replace(/^json\s+/i, "");

      // Attempt to parse JSON if it looks like JSON
      const trimmed = maybe.trim();
      if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
        try {
          const parsed = JSON.parse(trimmed);
          return JSON.stringify(parsed, null, 2);
        } catch {
          // fallthrough to try finding the first brace
        }
      }

      // If there's embedded JSON after some words (e.g. 'json { ... }') try to
      // find the first brace and parse from there.
      const firstBrace = maybe.indexOf('{');
      const firstBracket = maybe.indexOf('[');
      const start = firstBrace >= 0 ? firstBrace : firstBracket;
      if (start >= 0) {
        const sub = maybe.slice(start).trim();
        try {
          const parsed = JSON.parse(sub);
          return JSON.stringify(parsed, null, 2);
        } catch {}
      }

      // Nothing parseable — return the stripped text so we at least remove
      // markdown fences and language tags from the UI output.
      return stripped;
    };

    finalAssessment = tryExtractJson(finalAssessment);

    const generationTimedOut = Boolean(fb.generationTimedOut ?? false);

    const feedback = {
      interviewId: interviewId,
      userId: userId,
      totalScore: (fb.totalScore as number) ?? 0,
      categoryScores,
      strengths,
      areasForImprovement,
      finalAssessment,
      generationTimedOut,
      createdAt: new Date().toISOString(),
      ...(expressionFeedback && { expressionFeedback }),
    };

    let feedbackRef;

    if (feedbackId) {
      feedbackRef = db.collection("feedback").doc(feedbackId);
    } else {
      feedbackRef = db.collection("feedback").doc();
    }

    await feedbackRef.set(feedback);

    return { success: true, feedbackId: feedbackRef.id };
  } catch (error) {
    console.error("Error saving feedback:", error);
    return { success: false };
  }
}

export async function getInterviewById(id: string): Promise<Interview | null> {
  const interview = await db.collection("interviews").doc(id).get();

  return interview.data() as Interview | null;
}

export async function getFeedbackByInterviewId(
  params: GetFeedbackByInterviewIdParams
): Promise<Feedback | null> {
  const { interviewId, userId } = params;

  const querySnapshot = await db
    .collection("feedback")
    .where("interviewId", "==", interviewId)
    .where("userId", "==", userId)
    .limit(1)
    .get();

  if (querySnapshot.empty) return null;

  const feedbackDoc = querySnapshot.docs[0];
  return { id: feedbackDoc.id, ...feedbackDoc.data() } as Feedback;
}

export async function getLatestInterviews(
  params: GetLatestInterviewsParams
): Promise<Interview[] | null> {
  const { userId, limit = 20 } = params;

  // If userId is not provided, return an empty list instead of
  // passing undefined into a Firestore query which would throw.
  if (!userId) return [];

  try {
    const interviews = await db
      .collection("interviews")
      .orderBy("createdAt", "desc")
      .where("finalized", "==", true)
      .where("userId", "!=", userId)
      .limit(limit)
      .get();

    return interviews.docs.map((doc) => ({
      id: doc.id,
      ...doc.data(),
    })) as Interview[];
  } catch (error: unknown) {
    // Firestore may require a composite index for the above query. Fallback to
    // fetching finalized interviews ordered by createdAt and filter out the
    // current user on the server side. This avoids crashing the app while the
    // composite index is being created in the Firebase console.
    const getErrorInfo = (e: unknown) => {
      if (typeof e === "object" && e !== null) {
        const obj = e as Record<string, unknown>;
        return {
          code: typeof obj.code === "string" ? obj.code : undefined,
          message: typeof obj.message === "string" ? obj.message : undefined,
        };
      }

      return { code: undefined, message: undefined };
    };

    const { code, message } = getErrorInfo(error);

    if (code === "FAILED_PRECONDITION" || String(message || "").toLowerCase().includes("requires an index")) {
      const fallbackLimit = Math.max(limit * 2, limit + 10);
      // Avoid orderBy here to prevent requiring a composite index. Fetch a
      // larger set of finalized interviews and then filter/sort in memory.
      const fallbackSnap = await db
        .collection("interviews")
        .where("finalized", "==", true)
        .limit(fallbackLimit)
        .get();

      const mapped = fallbackSnap.docs.map((doc) => ({
        id: doc.id,
        ...(doc.data() as Record<string, unknown>),
      }));

      const filtered = (mapped
        .filter((i) => {
          const uid = (i as Record<string, unknown>)["userId"] as unknown;
          return String(uid ?? "") !== String(userId);
        })
        .sort((a, b) => {
          const aCreated = String((a as Record<string, unknown>)["createdAt"] ?? "");
          const bCreated = String((b as Record<string, unknown>)["createdAt"] ?? "");
          return bCreated.localeCompare(aCreated);
        }) as unknown) as Interview[];

      return filtered.slice(0, limit);
    }

    // Re-throw unexpected errors so they can be handled upstream
    throw error;
  }
}

export async function getInterviewsByUserId(
  userId: string
): Promise<Interview[] | null> {
  if (!userId) return [];

  try {
    const interviews = await db
      .collection("interviews")
      .where("userId", "==", userId)
      .orderBy("createdAt", "desc")
      .get();

    return interviews.docs.map((doc) => ({
      id: doc.id,
      ...doc.data(),
    })) as Interview[];
  } catch (error: unknown) {
    const getErrorInfo = (e: unknown) => {
      if (typeof e === "object" && e !== null) {
        const obj = e as Record<string, unknown>;
        return {
          code: typeof obj.code === "string" ? obj.code : undefined,
          message: typeof obj.message === "string" ? obj.message : undefined,
        };
      }

      return { code: undefined, message: undefined };
    };

    const { code, message } = getErrorInfo(error);
    // If Firestore complains about a missing composite index, fall back to a
    // simple equality query without ordering and sort the results in memory.
    if (code === "FAILED_PRECONDITION" || String(message || "").toLowerCase().includes("requires an index")) {
      const snap = await db
        .collection("interviews")
        .where("userId", "==", userId)
        .get();

      const results = snap.docs
        .map((doc) => ({ id: doc.id, ...(doc.data() as Record<string, unknown>) }))
        .sort((a, b) => {
          // createdAt stored as ISO string — compare as strings (descending)
          const aCreated = String((a as Record<string, unknown>).createdAt ?? "");
          const bCreated = String((b as Record<string, unknown>).createdAt ?? "");
          return bCreated.localeCompare(aCreated);
        }) as Interview[];

      return results;
    }

    throw error;
  }
}
