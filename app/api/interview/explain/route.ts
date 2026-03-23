import { NextResponse } from 'next/server';
import { generateText } from 'ai';
import { google } from '@ai-sdk/google';
import { vertex } from '@/lib/vertex';

// POST { question: string, answer?: string }
export async function POST(request: Request) {
  try {
    const googleApiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    const vertexConfigured = process.env.GOOGLE_VERTEX_PROJECT && process.env.GOOGLE_CLIENT_EMAIL && process.env.GOOGLE_PRIVATE_KEY;
    const useGoogleAI = !!googleApiKey;
    const useVertexAI = !useGoogleAI && !!vertexConfigured;

    const body = await request.json();
    const { question, answer } = body || {};
    if (!question) return NextResponse.json({ success: false, error: 'Missing question' }, { status: 400 });

    const prompt = `You are an experienced technical interviewer and coach. The candidate was asked the following question and gave the provided answer. Produce a short, actionable explanation (2-4 sentences) describing what the candidate did well and 1-2 concrete suggestions to improve the answer. Keep the tone constructive and concise. Return plain text only.\n\nQuestion: ${question}\nAnswer: ${answer || '[no answer provided]'}\n\nExplanation:`;

    try {
      if (!useGoogleAI && !useVertexAI) throw new Error('No AI provider configured');
      const model = useGoogleAI ? google('gemini-2.0-flash') : vertex('gemini-2.0-flash');
      const { text } = await generateText({ model, prompt, maxTokens: 300, maxRetries: 0 });
      const explanation = (typeof text === 'string' ? text.trim() : String(text || '')).slice(0, 2000);
      return NextResponse.json({ success: true, explanation });
    } catch (err) {
      console.error('explain generation failed:', err);
      // Safe deterministic fallback so the client still receives useful guidance
      const fallback = answer
        ? `You answered: "${String(answer).slice(0, 200)}". Focus on structuring your response (e.g. STAR), providing a specific example, and quantifying impact where possible.`
        : 'No answer was provided for this question. When answering, try the STAR method: describe the Situation, Task, Action you took, and the Result with concrete metrics.';
      return NextResponse.json({ success: true, explanation: fallback });
    }
  } catch (err) {
    console.error('explain route error:', err);
    return NextResponse.json({ success: false, error: String(err) }, { status: 500 });
  }
}
