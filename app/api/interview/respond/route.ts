import { NextResponse } from 'next/server';
import { generateText } from 'ai';
import { google } from '@ai-sdk/google';
import { vertex } from '@/lib/vertex';

// POST { messages: Array<{role: 'user'|'assistant'|'system', content: string}>, model?, ttsFormat? }
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const messages = body.messages;
    const language = body.language || 'en-US';

    if (!Array.isArray(messages) || messages.length === 0) {
      return NextResponse.json({ error: 'messages must be a non-empty array' }, { status: 400 });
    }

    // Check for Google AI Studio API key (FREE - preferred)
    const googleApiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    // Check for Vertex AI configuration (requires billing)
    const vertexProject = process.env.GOOGLE_VERTEX_PROJECT;
    const vertexConfigured = vertexProject && process.env.GOOGLE_CLIENT_EMAIL && process.env.GOOGLE_PRIVATE_KEY;
    
    const useGoogleAI = !!googleApiKey;
    const useVertexAI = !useGoogleAI && !!vertexConfigured;
    
    console.log('AI Provider check:', { 
      googleApiKeyConfigured: !!googleApiKey, 
      vertexConfigured: !!vertexConfigured,
      using: useGoogleAI ? 'Google AI Studio' : useVertexAI ? 'Vertex AI' : 'fallback'
    });
    
    // Language instruction prefix
    const languagePrompts: Record<string, string> = {
      "en-US": "Respond in English.",
      "hi-IN": "हिंदी में जवाब दें।",
      "es-ES": "Responde en español.",
      "fr-FR": "Répondez en français.",
      "de-DE": "Antworten Sie auf Deutsch.",
      "ja-JP": "日本語で答えてください。",
      "ko-KR": "한국어로 답변하세요.",
      "zh-CN": "用中文回答。",
      "pt-BR": "Responda em português.",
      "ru-RU": "Отвечайте на русском.",
      "ar-SA": "أجب بالعربية.",
      "it-IT": "Rispondi in italiano.",
    };

    // Build a prompt from the messages for Google generative
    const msgs = messages as unknown[];
    
    // Check if this is an early conversation (likely role discovery phase)
    const isEarlyConversation = msgs.length <= 6;
    
    // Add role detection instruction for early conversation
    let roleDetectionPrompt = '';
    if (isEarlyConversation) {
      roleDetectionPrompt = '\n\nIMPORTANT: If the user mentions a job role/position they are preparing for (e.g., "Software Engineer", "Product Manager", "Data Scientist"), extract it and include at the END of your response: [ROLE: <exact role name>]. Only include this marker once when you first identify their role.';
    }
    
    const prompt = (languagePrompts[language] || languagePrompts["en-US"]) + roleDetectionPrompt + "\n\n" + msgs.map((m) => {
      const role = (m as Record<string, unknown>).role as string | undefined;
      const content = (m as Record<string, unknown>).content as string | undefined;
      return `${String(role || 'USER').toUpperCase()}: ${String(content || '')}`;
    }).join('\n');

    // helper to bound AI calls to avoid long waits - increased to 30s for reliability
    const withTimeout = async <T,>(p: Promise<T>, ms = 30000): Promise<T> => {
      return await Promise.race([
        p,
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('AI timeout')), ms)),
      ] as const);
    };

    // Local fallback assistant so the UI still gets a helpful reply when
    // providers time out or are misconfigured. These are more useful fallback responses.
    const interviewFallbackResponses = [
      "That's an interesting approach! Could you elaborate on how you would handle edge cases in that scenario?",
      "Good thinking! Now, let's explore a follow-up: what would you do if the initial solution didn't scale well?",
      "I appreciate your answer. Can you walk me through your thought process step by step?",
      "That's a solid foundation. How would you optimize this solution for better performance?",
      "Great point! What alternative approaches did you consider, and why did you choose this one?",
      "Interesting perspective. How would you test this solution to ensure it works correctly?",
      "Thank you for that explanation. What challenges did you face with similar problems in the past?",
      "Good answer! Can you think of any potential improvements or trade-offs with this approach?",
    ];
    
    const localFallbackAssistant = (promptText: string, msgs?: unknown[]) => {
      try {
        // Prefer the last substantive user message found in the supplied messages
        if (Array.isArray(msgs)) {
          for (let i = msgs.length - 1; i >= 0; --i) {
            const m = msgs[i] as Record<string, unknown> | undefined;
            if (!m) continue;
            const role = (m.role as string | undefined) ?? '';
            const content = String(m.content ?? '').trim();
            if (role.toLowerCase() === 'user' && content.length > 10) {
              const randomResponse = interviewFallbackResponses[Math.floor(Math.random() * interviewFallbackResponses.length)];
              console.warn('Using local fallback response (found substantive user message)');
              return randomResponse;
            }
          }
        }

        // Fallback to inspecting the prompt text if messages array not available
        const lines = promptText.split('\n').map((l) => l.trim()).filter(Boolean);
        const last = lines.length ? lines[lines.length - 1].replace(/^USER:\s*/i, '') : '';
        if (last && last.length > 10) {
          const randomResponse = interviewFallbackResponses[Math.floor(Math.random() * interviewFallbackResponses.length)];
          console.warn('Using local fallback response (found substantive prompt last line)');
          return randomResponse;
        }
      } catch (e) {
        console.warn('localFallbackAssistant failed to inspect messages:', e);
      }

      // Generic prompt asking for more detail for short/empty answers
      return "I'd like to hear more about your approach. Could you please elaborate on your answer?";
    };

    // Use Google AI Studio (free) or Vertex AI (requires billing) to produce assistant text
    let assistantText: string | null = null;
    
    if (!useGoogleAI && !useVertexAI) {
      console.warn('No AI provider configured, using fallback. Set GOOGLE_GENERATIVE_AI_API_KEY in .env.local');
      assistantText = localFallbackAssistant(prompt, msgs);
    } else {
      try {
        const provider = useGoogleAI ? 'Google AI Studio' : 'Vertex AI';
        console.log(`Calling ${provider} (gemini-2.0-flash) with prompt length:`, prompt.length);
        console.log('Prompt preview:', prompt.slice(0, 500));
        
        // Choose the appropriate model based on configuration
        const model = useGoogleAI ? google('gemini-2.0-flash') : vertex('gemini-2.0-flash');
        
        const genResult = await withTimeout(generateText({ 
          model, 
          prompt,
          maxRetries: 0, // Disable SDK internal retries to save API quota
        }), 30000);
        assistantText = (genResult as { text?: string })?.text ?? null;
        console.log(`${provider} response received, length:`, assistantText?.length ?? 0);
        if (assistantText) {
          console.log('Response preview:', assistantText.slice(0, 200));
        }
      } catch (e) {
        console.error('generateText failed or timed out in respond route:', e);
        console.error('Error details:', JSON.stringify(e, Object.getOwnPropertyNames(e)));
        assistantText = null;
      }
    }

    if (!assistantText) {
      // as a best-effort, try a plain text local fallback. Pass along the
      // original messages array so the fallback can inspect the last
      // substantive user message rather than the trimmed prompt tail.
      assistantText = localFallbackAssistant(prompt, msgs);
      console.warn('Respond route: using local fallback assistantText');
    }

    // Extract role if present in the response
    let detectedRole: string | null = null;
    const roleMatch = assistantText.match(/\[ROLE:\s*([^\]]+)\]/i);
    if (roleMatch) {
      detectedRole = roleMatch[1].trim();
      // Remove the marker from the assistant text before returning
      assistantText = assistantText.replace(/\[ROLE:\s*[^\]]+\]/gi, '').trim();
      console.log('Detected job role:', detectedRole);
    }

    // Return assistant text with detected role; client uses browser TTS (no server TTS call to save API quota)
    return NextResponse.json({ assistantText, audio: null, contentType: null, detectedRole });
  } catch (err) {
    console.error('Interview respond error:', err);
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
