import { NextResponse } from 'next/server';
import { db } from '@/firebase/admin';

// POST { type: 'generate'|'interview', username?, userid?, questions? }
export async function POST(request: Request) {
  try {
    const body = await request.json();
    // For now, return a session object with a system prompt based on type
    const type = body.type || 'interview';
    const language = body.language || 'en-US';

    let systemMessage = 'You are an AI interviewer. Be conversational, friendly, and helpful.';
    if (type === 'generate') {
      systemMessage = 'You are an AI interviewer conducting a mock interview. Start by greeting the candidate warmly, then ask them what job role they are preparing for. Once they tell you the role, acknowledge it and tell them you will prepare relevant interview questions for that position. Be conversational and encouraging.';
    }
    
    // Add language instruction to system message
    const languageInstructions: Record<string, string> = {
      "en-US": "Conduct the interview in English.",
      "hi-IN": "साक्षात्कार हिंदी में आयोजित करें। सभी प्रश्न और प्रतिक्रियाएं हिंदी में दें।",
      "es-ES": "Realiza la entrevista en español.",
      "fr-FR": "Menez l'entretien en français.",
      "de-DE": "Führen Sie das Interview auf Deutsch durch.",
      "ja-JP": "日本語で面接を実施してください।",
      "ko-KR": "한국어로 면접을 진행하세요.",
      "zh-CN": "请用中文进行面试。",
      "pt-BR": "Conduza a entrevista em português.",
      "ru-RU": "Проведите интервью на русском языке.",
      "ar-SA": "أجرِ المقابلة باللغة العربية.",
      "it-IT": "Conduci l'intervista in italiano.",
    };
    
    systemMessage += " " + (languageInstructions[language] || languageInstructions["en-US"]);

  // Try to persist an interview doc so it shows up in past interviews.
  // If admin DB isn't initialized, fall back to a stable generated id.
  try {
    const docRef = db.collection('interviews').doc();
    const interviewPayload: Record<string, unknown> = {
      builtin: false,
      type,
      role: body.role || 'Interview',
      questions: body.questions || [],
      finalized: false,
      createdAt: new Date().toISOString(),
      userId: body.userid || null,
      language: language,
    };

    // If a templateId (builtin) is provided, try to enrich the persisted interview
    // with the built-in metadata (cover/title/questions) so the created interview
    // visually matches the template users selected.
    const templateId = body.templateId || body.interviewId || null;
    if (templateId) {
      try {
        const mod = await import('../../../../data/builtins.json');
        const moduleShape = mod as unknown as { default?: unknown } | undefined;
        const itemsUnknown = moduleShape?.default;
        if (Array.isArray(itemsUnknown)) {
          const match = itemsUnknown.find((it) => {
            if (it && typeof it === 'object') {
              const obj = it as Record<string, unknown>;
              return String(obj.id ?? '') === String(templateId);
            }
            return false;
          }) as Record<string, unknown> | undefined;

          if (match) {
            if (typeof match.title === 'string') interviewPayload.title = match.title;
            if (typeof match.cover === 'string') interviewPayload.cover = match.cover;
            if (Array.isArray(match.questions) && match.questions.length > 0) interviewPayload.questions = match.questions;
          }
        }
      } catch (importErr) {
        // ignore — builtins may be unavailable at runtime
        console.warn('Could not load builtins for template enrichment:', importErr);
      }
    }

    await docRef.set(interviewPayload);
    const interviewId = docRef.id;
    const session = { id: interviewId, systemMessage };
    return NextResponse.json({ success: true, interviewId, session });
  } catch (e) {
    // Admin SDK may not be configured in dev environments. Fall back to
    // returning a transient but stable id that won't crash the client.
    console.warn('Could not persist interview (admin unavailable?), falling back to transient id:', e);
    const fallbackId = `i_${Date.now()}`;
    const session = { id: fallbackId, systemMessage };
    return NextResponse.json({ success: true, interviewId: fallbackId, session });
  }
  } catch (err) {
    console.error('Interview start error:', err);
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
