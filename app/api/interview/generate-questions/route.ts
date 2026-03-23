import { NextResponse } from 'next/server';
import { generateText } from 'ai';
import { google } from '@ai-sdk/google';
import { vertex } from '@/lib/vertex';

export async function POST(req: Request) {
  try {
    // Check for Google AI Studio API key (FREE - preferred)
    const googleApiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    // Check for Vertex AI configuration (requires billing)
    const vertexProject = process.env.GOOGLE_VERTEX_PROJECT;
    const vertexConfigured = vertexProject && process.env.GOOGLE_CLIENT_EMAIL && process.env.GOOGLE_PRIVATE_KEY;
    
    const useGoogleAI = !!googleApiKey;
    const useVertexAI = !useGoogleAI && !!vertexConfigured;
    
    if (!useGoogleAI && !useVertexAI) {
      console.error('No AI provider configured');
      // Return fallback questions
      const fallbackQuestions = [
        `Tell me about a challenging technical problem you've solved and how you approached it.`,
        `Walk me through a recent project you worked on and the architecture decisions you made.`,
        `How do you debug a performance issue in a production system?`,
        `Describe a time you disagreed with a teammate. How did you resolve it?`,
        `Explain the difference between processes and threads.`,
      ];
      return NextResponse.json({ success: true, questions: fallbackQuestions.slice(0, 5) });
    }

    const body = await req.json();
    const { role = 'Software Engineer', level = 'mid', techstack = '', amount = 5, type = 'technical' } = body;

    const prompt = `Prepare ${amount} interview questions for a ${level} ${role}. Focus on ${type} questions. Tech stack: ${techstack}. Return the questions as a JSON array of strings like: ["Question 1", "Question 2"] and nothing else.`;

    // Bound the generative call and fall back to a small canned list if the
    // provider is slow/unavailable. This prevents the UI from stalling when
    // the model returns 500s or long latencies.
    let text: string | null = null;
    try {
      console.log('Generating questions with Gemini API');
      console.log('API Key present:', !!apiKey);
      
      const model = useGoogleAI ? google('gemini-2.0-flash') : vertex('gemini-2.0-flash');
      
      const genPromise = generateText({ 
        model, 
        prompt, 
        maxRetries: 0 
      });
      const timeout = new Promise<{ text?: string }>((resolve) => setTimeout(() => resolve({ text: undefined }), 15000));
      const result = (await Promise.race([genPromise, timeout])) as { text?: string } | undefined;
      text = result?.text ?? null;
      
      console.log('Question generation result received, length:', text?.length ?? 0);
    } catch (err) {
      console.warn('generateText failed or timed out for questions:', err);
      console.error('Error details:', JSON.stringify(err, Object.getOwnPropertyNames(err)));
      text = null;
    }

    // If provider failed or timed out, return a small set of sensible fallback questions
    if (!text) {
      const fallbackQuestions = [
        `Tell me about a challenging technical problem you've solved and how you approached it.`,
        `Walk me through a recent project you worked on and the architecture decisions you made.`,
        `How do you debug a performance issue in a production system?`,
        `Describe a time you disagreed with a teammate. How did you resolve it?`,
        `Explain the difference between processes and threads.`,
      ];
      return NextResponse.json({ success: true, questions: fallbackQuestions.slice(0, Number(amount)) });
    }

    // The model should return a JSON array; attempt to parse it.
    try {
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) {
        return NextResponse.json({ success: true, questions: parsed });
      }
    } catch {
      // fallthrough
    }

    // Fallback: try to extract lines
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length > 0) return NextResponse.json({ success: true, questions: lines.slice(0, Number(amount)) });

    // final fallback: canned questions
    const finalFallback = [
      `Tell me about a challenging technical problem you've solved and how you approached it.`,
      `Walk me through a recent project you worked on and the architecture decisions you made.`,
      `How do you debug a performance issue in a production system?`,
      `Describe a time you disagreed with a teammate. How did you resolve it?`,
      `Explain the difference between processes and threads.`,
    ];
    return NextResponse.json({ success: true, questions: finalFallback.slice(0, Number(amount)) });
  } catch (err) {
    console.error('generate-questions error:', err);
    return NextResponse.json({ success: false, error: String(err) }, { status: 500 });
  }
}
