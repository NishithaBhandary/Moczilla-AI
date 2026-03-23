export async function fetchTTS(text: string, opts?: { voice?: string; format?: 'mp3'|'wav' }) {
  const res = await fetch('/api/tts', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ text, voice: opts?.voice, format: opts?.format ?? 'mp3' }),
  });

  if (!res.ok) {
    const json = await res.json().catch(() => ({}));
    throw new Error(json?.error || 'TTS request failed');
  }

  const json = await res.json();
  // json.audio is base64
  return { audioBase64: json.audio as string, contentType: json.contentType as string };
}
