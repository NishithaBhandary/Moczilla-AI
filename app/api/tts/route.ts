import { NextResponse } from 'next/server';

// Server-side TTS proxy route
// Accepts POST { text: string, voice?: string, format?: 'mp3'|'wav' } and
// forwards to an OpenAI-compatible TTS endpoint using the OPENAI_API_KEY env var.

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { text, voice = 'default', format = 'mp3' } = body;

    if (!text || typeof text !== 'string') {
      return NextResponse.json({ error: 'Missing `text` in request body' }, { status: 400 });
    }
    // Prefer Google Cloud Text-to-Speech if an API key is configured.
  // Read and trim Google API key to be resilient to accidental spaces/quotes in .env
  const rawGoogleKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GOOGLE_API_KEY || '';
  const GOOGLE_API_KEY = String(rawGoogleKey).trim();

  if (GOOGLE_API_KEY) {
      // Use the Google Cloud Text-to-Speech REST API: https://cloud.google.com/text-to-speech/docs/reference/rest/v1/text/synthesize
      const ttsUrl = `https://texttospeech.googleapis.com/v1/text:synthesize?key=${encodeURIComponent(GOOGLE_API_KEY)}`;

      // Choose a sensible default voice
      const voiceName = typeof voice === 'string' && voice !== 'default' ? voice : 'en-US-Wavenet-D';
      const audioEncoding = String(format).toUpperCase() === 'MP3' || String(format).toLowerCase() === 'mp3' ? 'MP3' : 'LINEAR16';

      const payload = {
        input: { text },
        voice: { languageCode: 'en-US', name: voiceName },
        audioConfig: { audioEncoding },
      };

        // Bound the provider call with a timeout to avoid hanging the server route.
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 6000);
        let resp;
        try {
          resp = await fetch(ttsUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
            signal: controller.signal,
          });
        } finally {
          clearTimeout(timeout);
        }

        if (resp.ok) {
          const json = await resp.json();
          const audioContent = json?.audioContent;
          if (!audioContent) {
            console.error('Google TTS returned OK but no audioContent', JSON.stringify(json).slice(0, 1000));
            return NextResponse.json({ error: 'No audio content returned from Google TTS' }, { status: 502 });
          }

          // audioContent is base64 already per Google API
          const contentType = audioEncoding === 'MP3' ? 'audio/mpeg' : 'audio/wav';
          return NextResponse.json({ audio: audioContent, contentType });
        }

        // Non-OK response from Google TTS - surface helpful details to the caller.
        const textErr = await resp.text().catch(() => 'Could not read error body');
        console.error('Google TTS returned non-OK:', resp.status, String(textErr).slice(0, 2000));
        // Try to parse common Google error payload to provide actionable guidance
        let parsedErr: { error?: { message?: string }; error_description?: string } | null = null;
        try {
          parsedErr = JSON.parse(textErr as string);
        } catch {
          parsedErr = null;
        }

        const googleDetail = parsedErr?.error?.message ?? parsedErr?.error_description ?? String(textErr || '');
        const activationHint = googleDetail && String(googleDetail).includes('SERVICE_DISABLED') ? 'Google Cloud Text-to-Speech API appears to be disabled for the configured project. Visit the Google Cloud console to enable it.' : undefined;

        const OPENAI_API_KEY_FALLBACK = process.env.OPENAI_API_KEY;
        if (!OPENAI_API_KEY_FALLBACK) {
          // Return a special response that tells the client to use browser TTS instead
          return NextResponse.json({ 
            useBrowserTTS: true, 
            error: 'Google TTS not available - use browser speech synthesis',
            text 
          }, { status: 200 });
        }
        console.warn('Google TTS failed, falling back to OpenAI-style TTS because OPENAI_API_KEY is present');
    }

  // Fallback: legacy OpenAI-style TTS proxy
  const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
    const TTS_MODEL = process.env.OPENAI_TTS_MODEL || 'gpt-4o-mini-tts';
    const TTS_URL = process.env.OPENAI_TTS_URL || 'https://api.openai.com/v1/audio/speech';

    if (!OPENAI_API_KEY) {
      return NextResponse.json({
        error: 'No TTS provider configured. Set GOOGLE_GENERATIVE_AI_API_KEY or OPENAI_API_KEY in your environment to enable TTS.',
      }, { status: 501 });
    }

    // Bound OpenAI-style TTS call with timeout as well
    const controller2 = new AbortController();
    const timeout2 = setTimeout(() => controller2.abort(), 6000);
    let resp;
    try {
      resp = await fetch(TTS_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${OPENAI_API_KEY}`,
          'Content-Type': 'application/json',
          Accept: 'application/octet-stream',
        },
        body: JSON.stringify({ model: TTS_MODEL, input: text, voice, format }),
        signal: controller2.signal,
      });
    } finally {
      clearTimeout(timeout2);
    }

    if (!resp.ok) {
      const textErr = await resp.text().catch(() => 'Could not read error body');
      console.error('OpenAI-style TTS returned non-OK:', resp.status, String(textErr).slice(0, 2000));
      // Return a special response that tells the client to use browser TTS instead
      return NextResponse.json({ 
        useBrowserTTS: true, 
        error: 'TTS provider quota exceeded - use browser speech synthesis',
        text 
      }, { status: 200 });
    }

    const arrayBuffer = await resp.arrayBuffer();
    const base64 = Buffer.from(arrayBuffer).toString('base64');
    const contentType = resp.headers.get('content-type') || `audio/${format}`;

    return NextResponse.json({ audio: base64, contentType });
  } catch (err) {
    console.error('TTS route error:', err);
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
