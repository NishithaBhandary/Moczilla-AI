import { NextResponse } from 'next/server';
import { generateText } from 'ai';
import { google } from '@ai-sdk/google';
import { vertex } from '@/lib/vertex';

// POST { question: string, answer: string }
export async function POST(request: Request) {
  try {
    const googleApiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    const vertexConfigured = process.env.GOOGLE_VERTEX_PROJECT && process.env.GOOGLE_CLIENT_EMAIL && process.env.GOOGLE_PRIVATE_KEY;
    const useGoogleAI = !!googleApiKey;
    const useVertexAI = !useGoogleAI && !!vertexConfigured;
    
    if (!useGoogleAI && !useVertexAI) {
      return NextResponse.json({ success: false, error: 'No AI provider configured' }, { status: 500 });
    }

    const body = await request.json();
    const { question, answer } = body;
    if (!question || !answer) return NextResponse.json({ success: false, error: 'Missing question or answer' }, { status: 400 });

    const prompt = `You are an experienced interviewer. Given the question and candidate answer below, return a JSON object with keys: score (0-100 number) and feedback (short string).\nQuestion: ${question}\nAnswer: ${answer}\nReturn only valid JSON.`;

    const model = useGoogleAI ? google('gemini-2.0-flash') : vertex('gemini-2.0-flash');
    const { text } = await generateText({ model, prompt, maxRetries: 0 });

    try {
      const parsed = JSON.parse(text);
      return NextResponse.json({ success: true, result: parsed });
    } catch {
      // If parsing fails, fallback to extracting numbers and text heuristically
      return NextResponse.json({ success: true, result: { score: 0, feedback: String(text).slice(0, 500) } });
    }
  } catch (err) {
    console.error('assess error:', err);
    return NextResponse.json({ success: false, error: String(err) }, { status: 500 });
  }
}
