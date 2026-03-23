"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "./ui/button";

interface Props {
  interviewId?: string;
  hasFeedback?: boolean;
  feedbackPath?: string;
}

export default function PreStartButton({ interviewId }: Props) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  const handleClick = async () => {
    // Always attempt to (re)start the interview session even if feedback exists.
    // Feedback can still be viewed via the separate "View Feedback" action
    // rendered by the card when feedback is present.

    setLoading(true);
    try {
      const payload = { type: 'builtin', username: undefined, userid: undefined, questions: undefined, templateId: interviewId };
      console.debug('PreStartButton: starting interview, payload=', payload);
      const resp = await fetch('/api/interview/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await resp.json();
      console.debug('PreStartButton: start response=', json);
      // server may return interviewId or session.id
      const id = json?.interviewId ?? json?.session?.id;
      if (json?.success && id) {
        // If the returned id looks like a transient session id (s_<timestamp>), fall back to template generate flow
        if (typeof id === 'string' && id.startsWith('s_') && interviewId) {
          console.debug('PreStartButton: server returned transient session id, falling back to autostart generate flow');
          router.push(`/interview?autostart=1&template=${interviewId}`);
        } else {
          router.push(`/interview/${id}`);
        }
      } else {
        console.error('Failed to pre-start interview', json);
        alert('Failed to start interview; opening generate flow instead. See console for details.');
        router.push(`/interview?autostart=1&template=${interviewId}`);
      }
    } catch (e) {
      console.error('Error pre-starting interview', e);
      alert('Network error starting interview; opening generate flow.');
      router.push(`/interview?autostart=1&template=${interviewId}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Button
      onClick={handleClick}
      variant="secondary"
      size="default"
      disabled={loading}
      aria-busy={loading}
      title={loading ? 'Starting interview...' : 'Start Interview'}
    >
      {loading ? (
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
          Starting…
        </>
      ) : (
        'Start Interview'
      )}
    </Button>
  );
}
