import { NextResponse } from 'next/server';
import { generateText } from 'ai';
import { google } from '@ai-sdk/google';
import { vertex } from '@/lib/vertex';

// Simple endpoint to test if AI is working
export async function GET() {
  const googleApiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  const vertexProject = process.env.GOOGLE_VERTEX_PROJECT;
  const vertexConfigured = vertexProject && process.env.GOOGLE_CLIENT_EMAIL && process.env.GOOGLE_PRIVATE_KEY;
  
  const useGoogleAI = !!googleApiKey;
  const useVertexAI = !useGoogleAI && !!vertexConfigured;
  
  if (!useGoogleAI && !useVertexAI) {
    return NextResponse.json({ 
      status: 'error', 
      message: 'No AI provider configured. Add GOOGLE_GENERATIVE_AI_API_KEY to .env.local (get free key from https://aistudio.google.com/app/apikey)',
      envCheck: {
        GOOGLE_GENERATIVE_AI_API_KEY: !!googleApiKey,
        GOOGLE_VERTEX_PROJECT: !!vertexProject,
        vertexFullyConfigured: !!vertexConfigured,
      }
    }, { status: 500 });
  }

  try {
    const provider = useGoogleAI ? 'Google AI Studio' : 'Vertex AI';
    console.log(`Testing ${provider}...`);
    
    const model = useGoogleAI ? google('gemini-2.0-flash') : vertex('gemini-2.0-flash');
    
    const result = await generateText({
      model,
      prompt: 'Say "API is working!" in exactly 5 words.',
      maxTokens: 20,
      maxRetries: 0,
    });
    
    console.log(`${provider} test successful:`, result.text);
    return NextResponse.json({ 
      status: 'success', 
      message: `${provider} is working!`,
      response: result.text,
      provider
    });
  } catch (error) {
    const provider = useGoogleAI ? 'Google AI Studio' : 'Vertex AI';
    console.error(`${provider} test failed:`, error);
    return NextResponse.json({ 
      status: 'error', 
      message: String(error),
      errorDetails: JSON.stringify(error, Object.getOwnPropertyNames(error)),
      provider
    }, { status: 500 });
  }
}
