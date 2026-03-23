"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "./ui/button";

export default function StartButton({ interviewId, hasFeedback, feedbackPath }: { interviewId: string; hasFeedback: boolean; feedbackPath?: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  const handleClick = async () => {
    if (hasFeedback) {
      router.push(feedbackPath || `/interview/${interviewId}/feedback`);
      return;
    }
    // For workflow consistency route to the generate workflow and pass the template id.
    setLoading(true);
    try {
      router.push(`/interview?autostart=1&template=${encodeURIComponent(interviewId)}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Button className="btn-primary text-sm h-9 px-3" onClick={handleClick}>
      {loading ? 'Starting...' : hasFeedback ? 'Check Feedback' : 'Start Interview'}
    </Button>
  );
}
