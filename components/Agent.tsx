"use client";

import Image from "next/image";
import { useState, useEffect, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import { Button } from "./ui/button";

import { cn } from "@/lib/utils";
// ...existing code...
import { createFeedback } from "@/lib/actions/general.action";
import FaceAnalysis from "./FaceAnalysis";
import { SUPPORTED_LANGUAGES } from "@/constants";

enum CallStatus {
  INACTIVE = "INACTIVE",
  CONNECTING = "CONNECTING",
  ACTIVE = "ACTIVE",
  FINISHED = "FINISHED",
}

interface SavedMessage {
  role: "user" | "system" | "assistant";
  content: string;
}

type MaybeSpeechRecognition = {
  start?: () => void;
  stop?: () => void;
  continuous?: boolean;
  interimResults?: boolean;
  lang?: string;
  onstart?: (() => void) | null;
  onend?: (() => void) | null;
  onerror?: ((ev: Event) => void) | null;
  onresult?: ((ev: Event) => void) | null;
};

const Agent = ({
  userName,
  userId,
  interviewId,
  feedbackId,
  type,
  questions,
  autoStart,
}: AgentProps) => {
  const router = useRouter();
  const [callStatus, setCallStatus] = useState<CallStatus>(CallStatus.INACTIVE);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [messages, setMessages] = useState<SavedMessage[]>([]);
  const messagesRef = useRef<SavedMessage[]>([]);
  const recognitionRef = useRef<MaybeSpeechRecognition | null>(null);
  const [expressionData, setExpressionData] = useState<Array<{
    timestamp: number;
    expressions: Record<string, number>;
    faceDetected: boolean;
    lookingAtCamera: boolean;
  }> | null>(null);
  const inQuestionFlowRef = useRef<boolean>(false);
  const awaitingAnswerResolveRef = useRef<((ans: string) => void) | null>(null);
  // simulatedAnswersRef removed (test helper removed)
  const greetedRef = useRef<boolean>(false);
  const ttsSpeakingRef = useRef<boolean>(false);
  const ttsTextRef = useRef<string>("");
  const pendingUserSpeechRef = useRef<string>("");
  const userSpeechTimerRef = useRef<number | null>(null);
  // Buffer to accumulate multi-part user answers across brief assistant interruptions
  const lastUserAnswerBufferRef = useRef<string>("");
  // Timestamp of last user speech piece (ms)
  const lastUserAnswerTimestampRef = useRef<number | null>(null);
  // Finalize timeout (ms) after silence before treating user answer as complete
  const USER_FINALIZE_MS = 3000;
  // Track the current question being asked during orchestrated flows
  const currentQuestionRef = useRef<string | null>(null);
  const currentQuestionRetryRef = useRef<number>(0);
  const MAX_QUESTION_RETRIES = 2;
  const [activeInterviewId, setActiveInterviewId] = useState<string | null>(null);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [lastMessage, setLastMessage] = useState<string>("");
  const [recognitionActive, setRecognitionActive] = useState<boolean>(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const interviewFinishedRef = useRef<boolean>(false);
  const ttsEnabledRef = useRef<boolean>(true);
  const callStatusRef = useRef<CallStatus>(CallStatus.INACTIVE);
  const [sessionAvatar, setSessionAvatar] = useState<string | null>(null);
  const [templateQuestions, setTemplateQuestions] = useState<string[] | undefined>(undefined);
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoice, setSelectedVoice] = useState<string | null>(null);
  const [ttsRate, setTtsRate] = useState<number>(1.5);
  const restartTimerRef = useRef<number | null>(null);
  const [diagnosticLogs, setDiagnosticLogs] = useState<string[]>([]);
  const restartAttemptsRef = useRef<number>(0);
  const [selectedLanguage, setSelectedLanguage] = useState<string>("en-US");
  const [audioLevel, setAudioLevel] = useState<number>(0);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const animationFrameRef = useRef<number | null>(null);

  const pushLog = useCallback((msg: string) => {
    const ts = new Date().toLocaleTimeString();
    setDiagnosticLogs((prev) => [
      `${ts} ${msg}`,
      ...prev.slice(0, 19), // keep last 20
    ]);
  }, []);

  // Clean text for speech playback: remove markdown asterisks and other
  // characters that speechSynthesis may read aloud (like '*'). Returns a
  // trimmed string with collapsed whitespace.
  const sanitizeForSpeech = useCallback((s: string) => {
    if (!s) return '';
    try {
      // Remove asterisks used for markdown emphasis and backticks; strip
      // invisible/control characters and collapse multiple whitespace.
      let out = String(s).replace(/\*/g, '');
      out = out.replace(/[`_~]/g, '');
      // Remove common markdown link/image brackets but keep text
      out = out.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1');
      // Replace sequences of whitespace/newlines with single space
      out = out.replace(/\s+/g, ' ');
      return out.trim();
    } catch {
      return s;
    }
  }, []);

  // Track if recognition is currently running to avoid duplicate start calls
  const recognitionRunningRef = useRef(false);

  // Start recognition only when it's safe: call is active, TTS is not speaking, and not already running.
  const safeStartRecognition = useCallback(() => {
    try {
      if (!recognitionRef.current) {
        pushLog('safeStartRecognition: no recognition instance available');
        return;
      }
      if (callStatusRef.current !== CallStatus.ACTIVE) {
        pushLog(`safeStartRecognition: call not active (status=${callStatusRef.current})`);
        return;
      }
      if (ttsSpeakingRef.current) {
        pushLog('safeStartRecognition: deferring start because TTS is speaking');
        return;
      }
      // Check if recognition is already running to avoid InvalidStateError
      if (recognitionRunningRef.current) {
        pushLog('safeStartRecognition: recognition already running, skipping');
        return;
      }
      recognitionRunningRef.current = true;
      try {
        recognitionRef.current.start?.();
        pushLog('safeStartRecognition: recognition.start called successfully');
      } catch (startErr) {
        // Reset flag if start fails
        recognitionRunningRef.current = false;
        pushLog(`safeStartRecognition: start() threw error: ${String(startErr)}`);
        // If error is 'already started', keep going
        if (String(startErr).includes('already started')) {
          recognitionRunningRef.current = true;
        }
      }
    } catch (e) {
      recognitionRunningRef.current = false;
      pushLog(`safeStartRecognition error: ${String(e)}`);
    }
  }, [pushLog]);

  // sendMessagesToServer is declared after playTTS to avoid forward reference issues.

  // Helper to play text via TTS endpoint with browser fallback
  const playTTS = useCallback(async (text: string) => {
    // If TTS has been disabled (call ended / navigating to feedback), skip speaking
    if (!ttsEnabledRef.current) return;
    const sanitized = sanitizeForSpeech(text || '');

    // Always attempt to speak immediately using browser speechSynthesis so
    // the user hears the text even if server TTS is unavailable or slow.
    // If browser speechSynthesis exists, speak and WAIT until it finishes.
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        const synth = window.speechSynthesis;
  const utter = new SpeechSynthesisUtterance(sanitized);
        
        // Set the language for the utterance
        utter.lang = selectedLanguage;
        
        if (selectedVoice) {
          const v = availableVoices.find((vv) => vv.name === selectedVoice || vv.voiceURI === selectedVoice);
          if (v) utter.voice = v;
        } else {
          // If no voice selected, find best match for language
          const languageCode = selectedLanguage.split('-')[0];
          const matchingVoice = availableVoices.find(v => 
            v.lang.startsWith(selectedLanguage) || v.lang.startsWith(languageCode)
          );
          if (matchingVoice) utter.voice = matchingVoice;
        }

        // Ensure recognition is stopped while we speak so the assistant doesn't capture its own voice.
        // Also set a global speaking flag so other parts of the app won't restart recognition during speech.
        try {
          ttsSpeakingRef.current = true;
          setIsSpeaking(true);
        } catch {}
        try { recognitionRef.current?.stop?.(); } catch {}

        // Mark the current TTS text so recognition can ignore self-generated speech
  ttsTextRef.current = (sanitized || '').trim().toLowerCase();

    // Apply adjustable speech rate and language
  try { 
    utter.rate = ttsRate;
    utter.lang = selectedLanguage; // Ensure lang is set
  } catch {}

        // Return a promise that resolves when speech finishes (or errors)
        const speakPromise = new Promise<void>((resolve) => {
          utter.onstart = () => {
            // already set before speaking; keep in sync
            ttsSpeakingRef.current = true;
            setIsSpeaking(true);
          };
          utter.onend = () => {
            ttsSpeakingRef.current = false;
            setIsSpeaking(false);
            resolve();
          };
          utter.onerror = () => {
            // On error, proceed so recognition can start
            ttsSpeakingRef.current = false;
            setIsSpeaking(false);
            resolve();
          };

          try {
            synth.speak(utter);
          } catch (err) {
            console.warn('speechSynthesis.speak failed:', err);
            // still resolve so callers don't hang
            resolve();
          }
        });

        // Wait for the utterance to finish before returning control to caller.
        await speakPromise;

        // After TTS finishes, attempt to restart recognition if appropriate.
        try {
          pushLog('playTTS finished; attempting to restart recognition');
          safeStartRecognition();
        } catch (e) {
          pushLog(`playTTS restart recognition error: ${String(e)}`);
        }
      }
    } catch {
      console.warn('Browser speechSynthesis not available or failed');
    }

    // Fire-and-forget: still request server TTS in background so we can cache
    // higher-quality audio or play it later if desired, but don't wait for it
    // (ensures immediate UX is not blocked).
    try {
      void (async () => {
        const resp = await fetch('/api/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          // send sanitized text to server TTS as well to avoid spoken '*' or markdown
          body: JSON.stringify({ text: sanitized, format: 'mp3', voice: selectedVoice ?? undefined }),
        });
        if (!resp.ok) {
          const txt = await resp.text().catch(() => '');
          console.warn('Background server TTS failed:', resp.status, txt.slice?.(0, 500));
          return;
        }
        const j = await resp.json();
        if (j?.audio && j?.contentType) {
          // Optionally: store in sessionStorage for reuse, or play to replace browser TTS.
          try {
            const binary = atob(j.audio);
            const len = binary.length;
            const bytes = new Uint8Array(len);
            for (let i = 0; i < len; i++) bytes[i] = binary.charCodeAt(i);
            const blob = new Blob([bytes], { type: j.contentType });
            const url = URL.createObjectURL(blob);
              if (audioRef.current) {
              audioRef.current.src = url;
              try { audioRef.current.playbackRate = ttsRate; } catch {}
              // mark as TTS playing
              ttsTextRef.current = (text || '').trim().toLowerCase();
              audioRef.current.onplay = () => {
                ttsSpeakingRef.current = true;
                setIsSpeaking(true);
              };
              audioRef.current.onended = () => {
                ttsSpeakingRef.current = false;
                setIsSpeaking(false);
                URL.revokeObjectURL(url);
              };

              // play only if nothing is currently playing to avoid overlap
              audioRef.current.play().catch(() => {});
            }
          } catch {
            console.warn('Failed to decode background server TTS audio:');
          }
        }
      })();
    } catch {
      // ignore background failures
    }
  }, [availableVoices, selectedVoice, ttsRate, pushLog, safeStartRecognition, sanitizeForSpeech, selectedLanguage]);

  // persist/read TTS rate preference
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem('ttsRate');
      if (saved) {
        const n = Number(saved);
        if (!Number.isNaN(n) && n > 0) setTtsRate(n);
      }
    } catch {}
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem('ttsRate', String(ttsRate));
    } catch {}
  }, [ttsRate]);

  // Now that playTTS is defined, define sendMessagesToServer which may call it.
  // Resilient fetch wrapper used for server calls. Retries transient errors and
  // pushes short messages to the diagnostic log to help debugging.
  const safeFetch = useCallback(async (input: RequestInfo, init?: RequestInit, retries = 1) => {
    let lastErr: unknown = null;
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const resp = await fetch(input, init);
        if (!resp.ok) {
          const txt = await resp.text().catch(() => '');
          const errMsg = `HTTP ${resp.status}: ${txt.substring(0, 500)}`;
          lastErr = new Error(errMsg);
          pushLog?.(`Fetch error ${resp.status} ${String(input)}`);
          // if client error, don't retry
          if (resp.status >= 400 && resp.status < 500) throw lastErr;
          // otherwise wait and retry
          await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
          continue;
        }
        const ct = resp.headers.get('content-type') || '';
        if (ct.includes('application/json')) return await resp.json();
        return resp;
      } catch (err) {
        lastErr = err;
        pushLog?.(`Fetch attempt ${attempt + 1} failed for ${String(input)}: ${String(err)}`);
        if (attempt < retries) await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
      }
    }
    throw lastErr;
  }, [pushLog]);
  const [detectedJobRole, setDetectedJobRole] = useState<string | null>(null);
  const roleDetectedRef = useRef<boolean>(false);

  const sendMessagesToServer = useCallback(async () => {
    try {
      try {
        const len = messagesRef.current ? messagesRef.current.length : 0;
        pushLog(`sendMessagesToServer called; messagesRef.length=${len}`);
        // show a short preview of the last 3 messages for debugging
        try {
          const preview = (messagesRef.current || []).slice(-3).map(m => ({ role: m.role, content: (m.content || '').slice(0, 120) }));
          pushLog(`sendMessagesToServer preview: ${JSON.stringify(preview)}`);
        } catch {}
      } catch {}
      if (!messagesRef.current || messagesRef.current.length === 0) {
        const len = messagesRef.current ? messagesRef.current.length : 0;
        pushLog(`Skipping sendMessagesToServer: no messages to send (messagesRef.length=${len})`);
        try { console.debug('[Agent] sendMessagesToServer skipped; messagesRef.current =', messagesRef.current); } catch {}
        return;
      }
      // helper to detect known local fallback responses (matching server)
      const knownFallbacks = [
        "That's an interesting approach! Could you elaborate on how you would handle edge cases in that scenario?",
        "Good thinking! Now, let's explore a follow-up: what would you do if the initial solution didn't scale well?",
        "I appreciate your answer. Can you walk me through your thought process step by step?",
        "That's a solid foundation. How would you optimize this solution for better performance?",
        "Great point! What alternative approaches did you consider, and why did you choose this one?",
        "Interesting perspective. How would you test this solution to ensure it works correctly?",
        "Thank you for that explanation. What challenges did you face with similar problems in the past?",
        "Good answer! Can you think of any potential improvements or trade-offs with this approach?",
        "I'd like to hear more about your approach. Could you please elaborate on your answer?",
      ];

      const payload = { messages: [...messagesRef.current], ttsFormat: 'mp3', language: selectedLanguage };
      const attemptFetch = async () => await safeFetch('/api/interview/respond', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      }, 2);

      let json = await attemptFetch();
      try { pushLog(`sendMessagesToServer response payload: ${typeof json === 'object' ? JSON.stringify(json).slice(0, 500) : String(json)}`); } catch {}
      pushLog('Requested assistant response');
      if (!json) pushLog('No response payload from /api/interview/respond');

      // If the assistantText looks like a local fallback, retry once to give the server another chance
      try {
        const at = String(json?.assistantText ?? '').trim();
        const isFallback = !!knownFallbacks.find(f => f === at);
        if (isFallback) {
          pushLog('Detected fallback assistantText from server; retrying once');
          const json2 = await attemptFetch();
          try { pushLog(`retry response payload: ${typeof json2 === 'object' ? JSON.stringify(json2).slice(0, 500) : String(json2)}`); } catch {}
          // prefer json2 if it looks substantive
          if (json2?.assistantText && !knownFallbacks.find(f => f === String(json2.assistantText))) {
            json = json2;
            pushLog('Retry returned substantive assistantText; using it');
          } else {
            pushLog('Retry did not return a substantive assistantText; keeping original');
          }
        }
      } catch (e) {
        pushLog(`Fallback detection/retry failed: ${String(e)}`);
      }

      if (json?.assistantText) {
        const assistantMsg: SavedMessage = { role: 'assistant', content: json.assistantText };
        setMessages((prev) => {
          const next = [...prev, assistantMsg];
          messagesRef.current = next;
          return next;
        });
        try { void playTTS(json.assistantText).catch((e) => pushLog(`playTTS error: ${String(e)}`)); } catch (e) { pushLog(`playTTS invocation failed: ${String(e)}`); }
        
        // Check if AI detected a job role
        if (json.detectedRole && !roleDetectedRef.current && type === 'generate') {
          roleDetectedRef.current = true;
          setDetectedJobRole(json.detectedRole);
          pushLog(`Job role detected: ${json.detectedRole}`);
          
          // Generate interview questions based on the detected role
          try {
            pushLog(`Generating questions for role: ${json.detectedRole}`);
            const gresp = await fetch('/api/interview/generate-questions', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ 
                role: json.detectedRole, 
                amount: 5, 
                type: 'technical', 
                techstack: '' 
              })
            });
            const gj = await gresp.json();
            if (gj?.success && Array.isArray(gj.questions) && gj.questions.length > 0) {
              pushLog(`Generated ${gj.questions.length} questions`);
              
              // Add a transition message
              const transitionMsg: SavedMessage = {
                role: 'assistant',
                content: `Great! I've prepared ${gj.questions.length} interview questions for the ${json.detectedRole} role. Let's begin with the first question.`
              };
              setMessages((prev) => {
                const next = [...prev, transitionMsg];
                messagesRef.current = next;
                return next;
              });
              await playTTS(transitionMsg.content);
              
              // Switch to question flow mode
              inQuestionFlowRef.current = true;
              await runQuestionFlow(gj.questions);
              inQuestionFlowRef.current = false;
            }
          } catch (e) {
            pushLog(`Failed to generate questions: ${String(e)}`);
          }
        }
      }
    } catch (err) {
      console.error('Interview respond failed:', err);
      pushLog(`Interview respond failed: ${String(err)}`);
    }
  }, [playTTS, safeFetch, pushLog, selectedLanguage, type]);
  

  useEffect(() => {
    try {
      const img = sessionStorage.getItem('interviewProfileImage');
      if (img) setSessionAvatar(img);
    } catch {
      // ignore
    }
    // If in generate mode and interviewId is provided as a template id, try to load
    // questions from the bundled JSON served by our server route. Using a fetch
    // avoids a client-side dynamic import of project files which causes Turbopack
    // HMR errors in dev.
    if (type === 'generate' && interviewId) {
      try {
        void (async () => {
          try {
            const base = window.location.origin || (process.env.NEXT_PUBLIC_BASE_URL ?? '');
            const resp = await fetch(`${base}/api/builtins`);
            if (!resp.ok) return;
            const items = await resp.json();
            if (!Array.isArray(items)) return;
            type BuiltinItem = { id?: string; questions?: unknown };
            const arr = items as Array<BuiltinItem>;
            const match = arr.find((it) => String(it?.id ?? '') === String(interviewId));
            if (match && Array.isArray(match.questions)) setTemplateQuestions(match.questions as string[]);
          } catch {
            // ignore
          }
        })();
      } catch {
        // ignore
      }
    }
    // Use browser SpeechRecognition for STT (fallbacks included)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const globalAny: any = window as any;
    const SpeechRecognition = globalAny.SpeechRecognition || globalAny.webkitSpeechRecognition;

    if (SpeechRecognition) {
      try {
        const r = new SpeechRecognition();
        r.continuous = true;
        r.interimResults = true;
        r.lang = selectedLanguage;

        r.onstart = () => {
          console.log('[Agent] SpeechRecognition onstart');
          pushLog('[Agent] SpeechRecognition onstart - listening');
          // recognition has started listening
          setRecognitionActive(true);
          // ensure speaking flag is false while listening
          setIsSpeaking(false);
          // Note: Do NOT set callStatus here - it's managed by handleCall
        };

        r.onend = () => {
          console.log('[Agent] SpeechRecognition onend');
          pushLog('[Agent] SpeechRecognition onend');
          setRecognitionActive(false);
          // Reset the running flag so safeStartRecognition can start again
          recognitionRunningRef.current = false;
          // do not assume speaking state; keep false
          setIsSpeaking(false);
          // Only restart recognition automatically if the call is still active.
          if (callStatusRef.current === CallStatus.ACTIVE) {
            try {
              // If TTS is currently speaking, defer restart until TTS finishes.
              if (ttsSpeakingRef.current) {
                pushLog('Recognition ended during TTS; deferring restart until TTS completes');
                // poll periodically until TTS stops, then restart recognition via safeStartRecognition
                try {
                  if (restartTimerRef.current) {
                    window.clearInterval(restartTimerRef.current as unknown as number);
                    restartTimerRef.current = null;
                  }
                } catch {}
                restartTimerRef.current = window.setInterval(() => {
                  try {
                    if (!ttsSpeakingRef.current && callStatusRef.current === CallStatus.ACTIVE) {
                      safeStartRecognition();
                      pushLog('Recognition restarted after TTS finished');
                      if (restartTimerRef.current) {
                        window.clearInterval(restartTimerRef.current as unknown as number);
                        restartTimerRef.current = null;
                      }
                    }
                  } catch (e) {
                    pushLog(`Deferred recognition restart failed: ${String(e)}`);
                  }
                }, 300) as unknown as number;
                return;
              }

              const attempts = (restartAttemptsRef.current ?? 0) + 1;
              restartAttemptsRef.current = attempts;
              const delay = Math.min(5000, 500 * attempts);
              pushLog(`Recognition ended; scheduling restart in ${delay}ms (attempt ${attempts})`);
              // store timer so we can clear it when call ends
              restartTimerRef.current = window.setTimeout(() => {
                try {
                  safeStartRecognition();
                  pushLog('Recognition restart attempted');
                } catch (e) {
                  pushLog(`Recognition restart failed: ${String(e)}`);
                }
              }, delay) as unknown as number;
            } catch {
              // ignore
            }
          } else {
            pushLog('Recognition ended and call is not active; not restarting');
          }
        };

        r.onerror = (ev: unknown) => {
          // Reset the running flag on error
          recognitionRunningRef.current = false;
          // Avoid passing the raw event object to console.error (some error
          // collectors stringify it poorly). Normalize to a short message and
          // surface it to the UI and diagnostic log.
          try {
            type SRV = { error?: string; message?: string };
            const e = ev as SRV;
            const errStr = e?.error ?? e?.message ?? String(ev);
            const isNoSpeech = String(errStr).toLowerCase().includes('no-speech');
            
            // "no-speech" is normal browser behavior (timeout when user hasn't spoken)
            // Don't show it as an error - just silently restart recognition
            if (isNoSpeech) {
              pushLog('Recognition timeout (no-speech) - restarting silently');
              
              // Handle question flow reprompting only after multiple silent timeouts
              if (inQuestionFlowRef.current && currentQuestionRef.current) {
                const attempts = currentQuestionRetryRef.current ?? 0;
                if (attempts >= MAX_QUESTION_RETRIES) {
                  // Give up after retries: mark no answer and resolve awaiting promise (if any)
                  const giveUpMsg: SavedMessage = { role: 'assistant', content: 'No answer detected. Moving to next question.' };
                  setMessages((prev) => {
                    const next = [...prev, giveUpMsg];
                    messagesRef.current = next;
                    return next;
                  });
                  try {
                    if (awaitingAnswerResolveRef.current) {
                      try { awaitingAnswerResolveRef.current(''); } catch {}
                      awaitingAnswerResolveRef.current = null;
                    }
                  } catch {}
                  // clear question tracking
                  currentQuestionRef.current = null;
                  currentQuestionRetryRef.current = 0;
                } else {
                  currentQuestionRetryRef.current = attempts + 1;
                }
              }
              
              // Silently restart recognition after a short delay
              setTimeout(() => {
                try { safeStartRecognition(); } catch {}
              }, 100);
              return; // Don't show error to user
            }
            
            // For real errors, log and show to user
            console.warn('[Agent] SpeechRecognition error:', errStr);
            const msg = e?.error ? `Speech recognition error: ${e.error}` : `Speech recognition error: ${errStr}`;
            try { setErrorMessage(msg); } catch {}
            try { pushLog(msg); } catch {}
          } catch (handlerErr) {
            console.warn('[Agent] SpeechRecognition onerror handler failed', handlerErr);
          }
        };

        r.onresult = (event: Event) => {
          pushLog('onresult fired');
          let interim = '';
          let finalTranscript = '';
          type RecResult = { isFinal: boolean; 0: { transcript: string } };
          const evAny = event as unknown as { resultIndex: number; results?: Array<RecResult> };
          for (let i = evAny.resultIndex; i < (evAny.results || []).length; ++i) {
            const result = (evAny.results as Array<RecResult>)[i];
            if (result.isFinal) {
              finalTranscript += result[0].transcript;
            } else {
              interim += result[0].transcript;
            }
          }

          if (interim) {
            // show interim but don't send
            pushLog(`Interim transcript: ${interim.slice(0, 50)}`);
            setLastMessage(interim);
          }

          if (finalTranscript) {
            const trimmed = finalTranscript.trim();
            pushLog(`Final transcript: ${trimmed.slice(0, 50)}`);
            console.debug('[Agent] onresult finalTranscript:', trimmed);

            // If recognition picked up our own TTS, ignore it by comparing
            // against the last TTS text (lowercased). This prevents the
            // assistant speaking from being recorded as user input.
            const lower = trimmed.toLowerCase();
            console.debug('[Agent] ttsSpeakingRef:', ttsSpeakingRef.current, 'ttsTextRef:', ttsTextRef.current);
            if (ttsSpeakingRef.current && ttsTextRef.current && lower.includes(ttsTextRef.current)) {
              console.debug('[Agent] Ignoring transcript because it matches last TTS text');
              // It's likely our own TTS; ignore.
              return;
            }

            // If any TTS is playing, stop it immediately since the user started speaking
            try {
              if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
                const synth = window.speechSynthesis;
                if (synth && synth.speaking) {
                  try {
                    synth.cancel();
                  } catch {}
                }
              }
              // also stop playing audio element if used
              if (audioRef.current && !audioRef.current.paused) {
                try { audioRef.current.pause(); } catch {}
              }
            } catch {}

            // Accumulate final transcripts into a buffer and finalize the
            // user's answer after 2 seconds of silence. This allows brief
            // assistant interruptions (e.g. short TTS confirmations) while
            // treating resumed user speech as a continuation of the same answer.
            try {
              // append to an accumulating buffer
              if (!lastUserAnswerBufferRef.current) {
                lastUserAnswerBufferRef.current = trimmed;
              } else {
                lastUserAnswerBufferRef.current = `${lastUserAnswerBufferRef.current} ${trimmed}`;
              }

              // mirror into pendingUserSpeech for any UI interim display
              pendingUserSpeechRef.current = lastUserAnswerBufferRef.current;
              lastUserAnswerTimestampRef.current = Date.now();

              // clear any existing finalize timer
              if (userSpeechTimerRef.current) {
                window.clearTimeout(userSpeechTimerRef.current as number);
              }

              const finalizeUserAnswer = () => {
                const userText = (lastUserAnswerBufferRef.current || '').trim();
                if (userText) {
                  const newMessage: SavedMessage = { role: 'user', content: userText };
                  setMessages((prev) => {
                    const next = [...prev, newMessage];
                    messagesRef.current = next;
                    return next;
                  });

                  // Resolve any awaiting question flow resolver, otherwise
                  // send the messages to the server normally.
                  if (inQuestionFlowRef.current && awaitingAnswerResolveRef.current) {
                    try {
                      awaitingAnswerResolveRef.current(userText);
                    } catch {
                      // ignore
                    }
                    awaitingAnswerResolveRef.current = null;
                  } else {
                    void sendMessagesToServer();
                  }
                }

                // clear buffers and timer
                try { currentQuestionRef.current = null; currentQuestionRetryRef.current = 0; } catch {}
                lastUserAnswerBufferRef.current = '';
                pendingUserSpeechRef.current = '';
                lastUserAnswerTimestampRef.current = null;
                if (userSpeechTimerRef.current) {
                  window.clearTimeout(userSpeechTimerRef.current as number);
                  userSpeechTimerRef.current = null;
                }
              };

              // Wait configured silence before finalizing (previously 2s)
              userSpeechTimerRef.current = window.setTimeout(finalizeUserAnswer, USER_FINALIZE_MS) as unknown as number;
            } catch (err) {
              console.warn('Failed to schedule finalizeUserAnswer:', err);
            }
          }
        };

        recognitionRef.current = r;
      } catch {
        console.warn('SpeechRecognition init failed:');
      }
    }

  // voice loading is handled in a separate mount-only effect

    return () => {
      try {
        recognitionRef.current?.stop?.();
        // clear any pending user speech finalize timer and buffer
        try {
          if (userSpeechTimerRef.current) {
            window.clearTimeout(userSpeechTimerRef.current as number);
            userSpeechTimerRef.current = null;
          }
        } catch {}
        try { lastUserAnswerBufferRef.current = ''; lastUserAnswerTimestampRef.current = null; } catch {}
      } catch (err) {
        console.error('Error stopping recognition on unmount:', err);
      }
    };
  }, [interviewId, type, sendMessagesToServer, playTTS, templateQuestions, selectedVoice, pushLog, safeStartRecognition, selectedLanguage]);

  // runQuestionFlow needs to be defined before it's used in sendMessagesToServer
  const runQuestionFlow = useCallback(async (questionList: string[]) => {
    // Greet the user once at the start of the interview flow
    try {
      if (!greetedRef.current) {
        const name = userName || 'there';
        const greeting = `Hi ${name}, let's begin the interview.`;
        const assistantMsg: SavedMessage = { role: 'assistant', content: greeting };
        setMessages((prev) => {
          const next = [...prev, assistantMsg];
          messagesRef.current = next;
          return next;
        });
        try { await playTTS(greeting); } catch { console.warn('[Agent] playTTS greeting failed'); }
        greetedRef.current = true;
      }
    } catch {}

    for (let i = 0; i < questionList.length; i++) {
      const q = questionList[i];
      const assistantMsg: SavedMessage = { role: 'assistant', content: q };
      setMessages((prev) => {
        const next = [...prev, assistantMsg];
        messagesRef.current = next;
        return next;
      });

      try { currentQuestionRef.current = q; currentQuestionRetryRef.current = 0; } catch {}
      await playTTS(q);

      try {
        safeStartRecognition();
        console.log('[Agent] safeStartRecognition() called');
      } catch (err) {
        console.warn('Could not start recognition for answer capture:', err);
      }

      const answer = await (new Promise<string>((resolve) => {
        let resolved = false;
        awaitingAnswerResolveRef.current = (ans: string) => {
          if (resolved) return;
          resolved = true;
          resolve(ans);
        };

        try {
          const buffered = (lastUserAnswerBufferRef.current || '').trim();
          if (buffered) {
            if (!resolved && awaitingAnswerResolveRef.current) {
              awaitingAnswerResolveRef.current(buffered);
              awaitingAnswerResolveRef.current = null;
            }
          }
        } catch {}

        setTimeout(() => {
          if (resolved) return;
          resolved = true;
          awaitingAnswerResolveRef.current = null;
          resolve('');
        }, 30000);
      }));

      if (answer && answer.trim().length > 0) {
        pushLog(`User answered Q${i + 1}: "${answer.slice(0, 50)}..."`);
        try {
          await sendMessagesToServer();
          pushLog(`AI response generated for Q${i + 1}`);
          await new Promise(r => setTimeout(r, 500));
        } catch (e) {
          pushLog(`Failed to get AI response for Q${i + 1}: ${String(e)}`);
        }
      } else {
        const noAnswerMsg: SavedMessage = { role: 'assistant', content: 'No answer detected. Moving to next question.' };
        setMessages((prev) => {
          const next = [...prev, noAnswerMsg];
          messagesRef.current = next;
          return next;
        });
        await playTTS(noAnswerMsg.content);
      }
    }

    const closingMsg: SavedMessage = { role: 'assistant', content: 'That completes all the questions. Thank you for your time! I will now save the transcript and generate your feedback.' };
    setMessages((prev) => {
      const next = [...prev, closingMsg];
      messagesRef.current = next;
      return next;
    });
    await playTTS(closingMsg.content);

    try { interviewFinishedRef.current = true; } catch {}
    setCallStatus(CallStatus.FINISHED);
  }, [userName, playTTS, safeStartRecognition, sendMessagesToServer, pushLog]);

    // Mount-only: load available speechSynthesis voices once and set a default
    useEffect(() => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
      const loadVoicesOnce = () => {
        const vs = window.speechSynthesis.getVoices() || [];
        
        // Filter voices by selected language
        const languageCode = selectedLanguage.split('-')[0]; // e.g., 'en' from 'en-US'
        const filteredVoices = vs.filter(v => v.lang.startsWith(languageCode) || v.lang.startsWith(selectedLanguage));
        
        // If no voices for selected language, show all
        const voicesToShow = filteredVoices.length > 0 ? filteredVoices : vs;
        
        // compare by length and names to avoid triggering updates repeatedly
        const currentNames = availableVoices.map((v) => v.name).join('|');
        const newNames = voicesToShow.map((v) => v.name).join('|');
        if (currentNames !== newNames) {
          setAvailableVoices(voicesToShow);
        }
        
        // Always update voice when language changes or if no voice is selected
        if (voicesToShow.length > 0) {
          // Check if current voice matches the language
          const currentVoiceObj = voicesToShow.find(v => v.name === selectedVoice);
          const currentVoiceMatchesLang = currentVoiceObj && 
            (currentVoiceObj.lang.startsWith(selectedLanguage) || currentVoiceObj.lang.startsWith(languageCode));
          
          if (!currentVoiceMatchesLang) {
            // Try to find a voice matching the language, prefer Google voices
            const googleVoice = voicesToShow.find(v => v.name.includes('Google') && v.lang.startsWith(languageCode));
            const exactMatch = voicesToShow.find(v => v.lang === selectedLanguage);
            const matchingLangVoice = voicesToShow.find(v => v.lang.startsWith(selectedLanguage) || v.lang.startsWith(languageCode));
            const bestVoice = googleVoice || exactMatch || matchingLangVoice || voicesToShow[0];
            setSelectedVoice(bestVoice.name);
            console.log(`Auto-selected voice for ${selectedLanguage}: ${bestVoice.name} (${bestVoice.lang})`);
          }
        }
      };

      loadVoicesOnce();
      window.speechSynthesis.onvoiceschanged = loadVoicesOnce;
      return () => {
        try {
          // clear handler
          // eslint-disable-next-line @typescript-eslint/ban-ts-comment
          // @ts-ignore
          window.speechSynthesis.onvoiceschanged = null;
        } catch {}
      };
      // Re-run when language changes to filter voices
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [selectedLanguage]);

    // When the user adjusts the TTS rate while the assistant is speaking, cancel
    // the current utterance and re-speak the current TTS text at the new rate so
    // the change takes effect immediately.
    useEffect(() => {
      try {
        if (typeof window === 'undefined') return;
        // If the browser speaking is active, cancel and re-speak with new rate
        if (ttsSpeakingRef.current) {
          try {
            if ('speechSynthesis' in window) {
              window.speechSynthesis.cancel();
            }
          } catch {}
          // Re-speak the same text using playTTS which respects ttsRate
          try {
            const txt = ttsTextRef.current || '';
            if (txt) {
              void playTTS(txt);
            }
          } catch {}
        }

        // If audioRef is playing server audio, update its playbackRate immediately
        try {
          if (audioRef.current && audioRef.current.src) {
            audioRef.current.playbackRate = ttsRate;
          }
        } catch {}
      } catch {}
    }, [ttsRate, playTTS]);

  useEffect(() => {
    if (messages.length > 0) {
      setLastMessage(messages[messages.length - 1].content);
    }

    const handleGenerateFeedback = async (messages: SavedMessage[]) => {
      console.log("handleGenerateFeedback");

      const interviewIdToUse = activeInterviewId ?? interviewId;

      // If we have expression data, send it to be analyzed first
      let expressionFeedback = null;
      if (expressionData && expressionData.length > 0) {
        try {
          const resp = await fetch('/api/interview/analyze-expressions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ expressionData, language: selectedLanguage }),
          });
          if (resp.ok) {
            const data = await resp.json();
            expressionFeedback = data.feedback;
          }
        } catch (e) {
          console.warn('Failed to analyze expressions:', e);
        }
      }

      const { success, feedbackId: id } = await createFeedback({
        interviewId: interviewIdToUse!,
        userId: userId!,
        transcript: messages,
        feedbackId,
        expressionFeedback,
      });

      if (success && id) {
        try {
          // Record the interview as finalized so it shows up in past interviews
          await fetch('/api/interview/record', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: interviewIdToUse, userId, finalized: true, createdAt: new Date().toISOString() }),
          });
        } catch (e) {
          console.warn('Failed to record interview:', e);
        }

        // Disable any further TTS before navigating to feedback
        try { ttsEnabledRef.current = false; } catch {}
        try {
          if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel();
        } catch {}
        try { if (audioRef.current) { audioRef.current.pause(); audioRef.current.src = ''; } } catch {}

        router.push(`/interview/${interviewIdToUse}/feedback`);
      } else {
        console.log("Error saving feedback");
        router.push("/");
      }
    };

    if (callStatus === CallStatus.FINISHED) {
      if (type === "generate") {
        router.push("/");
      } else {
        // Only generate feedback/navigate when the interview flow actually completed
        // (avoid triggering when start failed or call was aborted early).
        if (interviewFinishedRef.current) {
          // call GenerateFeedback asynchronously; reset flag when done
          handleGenerateFeedback(messages).finally(() => { interviewFinishedRef.current = false; });
        } else {
          // no-op: call finished without a completed interview flow (e.g. error or abort)
        }
      }
    }
  }, [messages, callStatus, feedbackId, interviewId, router, type, userId, activeInterviewId, expressionData, selectedLanguage]);

  const handleCall = useCallback(async (overrideQuestions?: string[]) => {
    setErrorMessage(null);
    setCallStatus(CallStatus.CONNECTING);

    try {
      // prompt for microphone permission and set up audio monitoring
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        micStreamRef.current = stream;
        pushLog('Microphone access granted');
        
        // Set up audio level monitoring
        try {
          // Create AudioContext - may need to be resumed due to autoplay policy
          const audioContext = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
          audioContextRef.current = audioContext;
          
          // Resume if suspended (required by Chrome autoplay policy)
          if (audioContext.state === 'suspended') {
            await audioContext.resume();
            pushLog('AudioContext resumed from suspended state');
          }
          
          const analyser = audioContext.createAnalyser();
          analyser.fftSize = 256;
          analyser.smoothingTimeConstant = 0.8;
          analyserRef.current = analyser;
          
          const source = audioContext.createMediaStreamSource(stream);
          source.connect(analyser);
          pushLog(`Audio stream connected: ${stream.getAudioTracks().length} audio tracks`);
          
          // Check if tracks are enabled
          const audioTrack = stream.getAudioTracks()[0];
          if (audioTrack) {
            pushLog(`Audio track: ${audioTrack.label}, enabled: ${audioTrack.enabled}, muted: ${audioTrack.muted}`);
          }
          
          const dataArray = new Uint8Array(analyser.frequencyBinCount);
          
          const updateLevel = () => {
            if (!analyserRef.current || !audioContextRef.current) {
              pushLog('Audio monitoring stopped - refs cleared');
              return;
            }
            analyserRef.current.getByteFrequencyData(dataArray);
            // Calculate RMS (root mean square) for better level detection
            let sum = 0;
            for (let i = 0; i < dataArray.length; i++) {
              sum += dataArray[i] * dataArray[i];
            }
            const rms = Math.sqrt(sum / dataArray.length);
            // Scale to 0-100 range
            const level = Math.min(100, rms * 1.5);
            setAudioLevel(level);
            animationFrameRef.current = requestAnimationFrame(updateLevel);
          };
          updateLevel();
          pushLog('Audio level monitoring started successfully');
        } catch (audioErr) {
          console.error('Audio monitoring setup failed:', audioErr);
          pushLog(`Audio monitoring setup failed: ${String(audioErr)}`);
        }
      } catch (permErr) {
        console.warn('Microphone permission denied or unavailable:', permErr);
        setErrorMessage('Microphone access denied. Please allow microphone permission and try again.');
        setCallStatus(CallStatus.INACTIVE);
        return;
      }

      const resp = await fetch('/api/interview/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          type, 
          username: userName, 
          userid: userId, 
          questions: overrideQuestions ?? questions,
          language: selectedLanguage 
        }),
      });

      const json = await resp.json();
      if (json?.success) {
        const returnedId = json?.interviewId ?? json?.session?.id ?? null;
        if (returnedId) setActiveInterviewId(String(returnedId));
        // Update ref synchronously BEFORE state so safeStartRecognition sees the correct status
        callStatusRef.current = CallStatus.ACTIVE;
        setCallStatus(CallStatus.ACTIVE);
        // If the server returned a system message, synthesize it and play TTS
        try {
          const sysMsg = json?.session?.systemMessage;
          if (sysMsg && typeof sysMsg === 'string') {
            // append to messages as assistant/system
            const assistantMsg: SavedMessage = { role: 'assistant', content: sysMsg };
            setMessages((prev) => {
              const next = [...prev, assistantMsg];
              messagesRef.current = next;
              return next;
            });

              // Trigger a server respond to let the assistant generate initial content
              try {
                void sendMessagesToServer();
              } catch {
                console.warn('Failed to request assistant initial response:');
              }

              // Determine questions: prefer overrideQuestions (sent by caller), then templateQuestions, then questions prop
              // For 'generate' mode without predefined questions, DON'T immediately generate - let the conversation flow naturally first
              (async () => {
                let qList: string[] = overrideQuestions ?? templateQuestions ?? questions ?? [];
                
                // If we have predefined questions, start the structured interview flow immediately
                if (qList && qList.length > 0) {
                  // mark that we're in the orchestrated question flow so
                  // recognition handler doesn't auto-send messages to server
                  inQuestionFlowRef.current = true;
                  void (async () => {
                    try {
                      await runQuestionFlow(qList);
                    } finally {
                      inQuestionFlowRef.current = false;
                    }
                  })();
                } else if (type === 'generate') {
                  // For generate mode without questions, start in conversational mode
                  // The AI will ask about the role, then we'll generate questions dynamically
                  // Keep inQuestionFlowRef.current = false so sendMessagesToServer is called for each exchange
                  pushLog('Starting in conversational mode - AI will ask for job role');
                  
                  // The system message already introduced the AI, now let it naturally ask for the role
                  // This happens through the normal message flow when user speaks
                }
              })();

            // Use the unified playTTS helper which will use server TTS and
            // fall back to browser speechSynthesis if needed.
            try {
              await playTTS(sysMsg);
            } catch {
              console.warn('playTTS failed for system message:');
            }
          }
        } catch {
          console.warn('Error handling system message TTS:');
        }
      } else {
        console.error('Failed to start interview session', json);
        setCallStatus(CallStatus.FINISHED);
        setErrorMessage('Failed to start interview session. Please try again.');
      }
    } catch {
      console.error('Error starting interview:');
      setCallStatus(CallStatus.FINISHED);
      setErrorMessage('Network error starting interview. Check your connection and try again.');
    }
  }, [type, userName, userId, questions, sendMessagesToServer, playTTS, templateQuestions, safeStartRecognition, selectedLanguage]);

  // Start/stop microphone recognition when call status changes
  useEffect(() => {
    if (!recognitionRef.current) return;
    try {
      if (callStatus === CallStatus.ACTIVE) {
        safeStartRecognition();
      }
      if (callStatus === CallStatus.FINISHED) {
        recognitionRef.current.stop?.();
      }
    } catch (err) {
      console.warn('Could not start/stop recognition:', err);
    }
  }, [callStatus, safeStartRecognition]);

  // keep a ref in sync so handlers defined in effects can observe latest callStatus
  useEffect(() => {
    callStatusRef.current = callStatus;
    if (callStatus === CallStatus.FINISHED) {
      try {
        if (restartTimerRef.current) {
          window.clearTimeout(restartTimerRef.current as number);
          restartTimerRef.current = null;
        }
      } catch {}
    }
  }, [callStatus]);

  // Ensure speech and audio stop when call finishes
  useEffect(() => {
    if (callStatus !== CallStatus.FINISHED) return;
    // stop SpeechSynthesis
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    } catch {
      // ignore
    }

    // pause/clear any playing audio
    try {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.src = '';
      }
    } catch {
      // ignore
    }

    // Stop audio level monitoring
    try {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
        animationFrameRef.current = null;
      }
      if (audioContextRef.current) {
        audioContextRef.current.close();
        audioContextRef.current = null;
      }
      if (micStreamRef.current) {
        micStreamRef.current.getTracks().forEach(t => t.stop());
        micStreamRef.current = null;
      }
      analyserRef.current = null;
      setAudioLevel(0);
    } catch {
      // ignore
    }

    // ensure recognition is stopped
    try {
      recognitionRef.current?.stop?.();
    } catch {
      // ignore
    }
    // disable any future TTS calls
    try { ttsEnabledRef.current = false; } catch {}
    // clear any pending user speech finalize timer and buffer
    try {
      if (userSpeechTimerRef.current) {
        window.clearTimeout(userSpeechTimerRef.current as number);
        userSpeechTimerRef.current = null;
      }
    } catch {}
    try { lastUserAnswerBufferRef.current = ''; lastUserAnswerTimestampRef.current = null; } catch {}
  }, [callStatus]);

  // Auto-start interview when requested
  useEffect(() => {
    if (autoStart) {
      // small timeout to allow component mount and any router updates
      const t = setTimeout(() => {
        // If we have template questions for a generate flow, pass them through
        if (type === 'generate' && templateQuestions && templateQuestions.length > 0) {
          void handleCall(templateQuestions);
        } else {
          void handleCall();
        }
      }, 250);
      return () => clearTimeout(t);
    }
    return;
  }, [autoStart, handleCall, templateQuestions, type]);


  const handleDisconnect = () => {
    // Stop the call and ensure recognition/audio/speech are halted and restart timers cleared
    // Mark the interview as finished so feedback will be generated when we set FINISHED
    try { interviewFinishedRef.current = true; } catch {}
    setCallStatus(CallStatus.FINISHED);
    try {
      // stop recognition immediately
      recognitionRef.current?.stop?.();
    } catch {}
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel();
    } catch {}
    try {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.src = '';
      }
    } catch {}
    try {
      if (restartTimerRef.current) {
        window.clearTimeout(restartTimerRef.current as number);
        restartTimerRef.current = null;
      }
    } catch {}
    // clear pending user speech finalize timer and buffer
    try {
      if (userSpeechTimerRef.current) {
        window.clearTimeout(userSpeechTimerRef.current as number);
        userSpeechTimerRef.current = null;
      }
    } catch {}
    try { lastUserAnswerBufferRef.current = ''; lastUserAnswerTimestampRef.current = null; } catch {}
  };

  // simulateInterview helper removed (testing UI removed in production build)

  return (
    <>
      <div className="call-view">
        {/* AI Interviewer Card */}
        <div className="card-interviewer">
          <div className="avatar">
            <Image
              src="/ai-avatar.png"
              alt="profile-image"
              width={65}
              height={54}
              className="object-cover"
            />
            {isSpeaking && <span className="animate-speak" />}
          </div>
          <h3>AI Interviewer</h3>
          {/* Recognition indicator */}
          <div className="ml-3">
            {recognitionActive ? (
              <div className="inline-flex items-center gap-2 text-sm text-emerald-400" aria-live="polite">
                <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse inline-block" />
                <span>Listening</span>
                {/* Audio level indicator */}
                <div className="flex items-center gap-0.5 ml-2">
                  {[...Array(5)].map((_, i) => (
                    <div
                      key={i}
                      className={`w-1 rounded-full transition-all duration-75 ${
                        audioLevel > i * 20 ? 'bg-emerald-400' : 'bg-gray-600'
                      }`}
                      style={{ height: `${8 + i * 3}px` }}
                    />
                  ))}
                </div>
              </div>
            ) : (
              <div className="inline-flex items-center gap-2 text-sm text-muted-foreground" aria-live="polite">
                <span className="w-2 h-2 rounded-full bg-gray-400 inline-block" />
                <span>Idle</span>
              </div>
            )}
          </div>
        </div>

        {/* User Profile Card */}
        <div className="card-border">
          <div className="card-content">
            {callStatus === CallStatus.ACTIVE ? (
              /* Show camera feed during active call */
              <div className="w-full h-full flex flex-col gap-2 items-center justify-center">
                <div className="w-full h-[300px]">
                  <FaceAnalysis
                    isActive={callStatus === CallStatus.ACTIVE}
                    onDataCollected={(data) => setExpressionData(data)}
                  />
                </div>
                <h3 className="text-center">{userName}</h3>
              </div>
            ) : (
              /* Show profile picture when not in call */
              <>
                <Image
                  src={sessionAvatar || '/user-avatar.png'}
                  alt="profile-image"
                  width={120}
                  height={120}
                  className="rounded-full object-cover"
                />
                <h3>{userName}</h3>
              </>
            )}
          </div>
        </div>
      </div>

      {messages.length > 0 && (
        <div className="transcript-border">
          <div className="transcript">
              <p
                key={lastMessage}
                className={cn(
                  "transition-opacity duration-500 opacity-0",
                  "animate-fadeIn opacity-100"
                )}
              >
                {lastMessage}
              </p>

              {/* Inline countdown so it's visible inside transcript area */}
                {/* countdown removed per user request */}
            </div>
        </div>
      )}

      <div className="w-full flex justify-center flex-wrap gap-2">
          {/* countdown removed per user request */}
        {/* Language Selector */}
        <div className="mr-4 flex items-center">
          <label htmlFor="language-select" className="mr-2 text-sm">🌐 Language:</label>
          <select
            id="language-select"
            value={selectedLanguage}
            onChange={(e) => setSelectedLanguage(e.target.value)}
            className="rounded border px-3 py-1 text-sm bg-dark-200 text-white"
            disabled={callStatus === CallStatus.ACTIVE}
          >
            {SUPPORTED_LANGUAGES.map((lang) => (
              <option key={lang.code} value={lang.code}>
                {lang.nativeName} ({lang.name})
              </option>
            ))}
          </select>
        </div>
        
        {availableVoices && availableVoices.length > 0 && (
          <div className="mr-4 flex items-center">
            <label htmlFor="voice-select" className="mr-2 text-sm">Voice:</label>
            <select
              id="voice-select"
              value={selectedVoice ?? ''}
              onChange={(e) => setSelectedVoice(e.target.value || null)}
              className="rounded border px-2 py-1 text-sm bg-dark-200 text-white"
            >
              {availableVoices.map((v) => (
                <option key={v.voiceURI || v.name} value={v.name}>{v.name} ({v.lang})</option>
              ))}
            </select>
          </div>
        )}
        <div className="mr-4 flex items-center">
          <label htmlFor="tts-rate" className="mr-2 text-sm">Speech rate:</label>
          <input
            id="tts-rate"
            type="range"
            min={0.8}
            max={4.0}
            step={0.1}
            value={ttsRate}
            onChange={(e) => setTtsRate(Number(e.target.value))}
            className="mr-2"
            aria-label="Text to speech rate"
          />
          <div className="text-sm w-12">{ttsRate.toFixed(1)}x</div>
        </div>
        {callStatus !== CallStatus.ACTIVE ? (
          <Button
            onClick={() => handleCall()}
            variant="default"
            size="lg"
            disabled={callStatus === CallStatus.CONNECTING}
            aria-busy={callStatus === CallStatus.CONNECTING}
          >
            {callStatus === CallStatus.CONNECTING ? (
              <>
                <svg
                  aria-hidden
                  className="animate-spin -ml-1 mr-2 h-4 w-4 text-current"
                  xmlns="http://www.w3.org/2000/svg"
                  fill="none"
                  viewBox="0 0 24 24"
                >
                  <circle
                    className="opacity-25"
                    cx="12"
                    cy="12"
                    r="10"
                    stroke="currentColor"
                    strokeWidth="4"
                  />
                  <path
                    className="opacity-75"
                    fill="currentColor"
                    d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"
                  />
                </svg>
                Connecting…
              </>
            ) : (
              'Start Call'
            )}
          </Button>
        ) : (
          <Button variant="destructive" size="default" onClick={() => handleDisconnect()}>
            End
          </Button>
        )}
        {/* simulateInterview testing button removed */}
      </div>

      {errorMessage && (
        <div className="mt-4 text-center text-sm text-destructive">
          {errorMessage}
        </div>
      )}
      {/* Diagnostic logs for debugging recognition / network issues (visible during dev) */}
      {diagnosticLogs && diagnosticLogs.length > 0 && (
        <div className="mt-4 p-2 bg-gray-800 text-xs text-white rounded max-h-40 overflow-y-auto">
          <div className="font-medium mb-1">Diagnostics</div>
          <ul className="list-disc ml-4 space-y-1">
            {diagnosticLogs.map((l, idx) => (
              <li key={idx}>{l}</li>
            ))}
          </ul>
        </div>
      )}
      {/* Hidden audio player for TTS */}
      <audio ref={audioRef} style={{ display: 'none' }} />
    </>
  );
};

export default Agent;
