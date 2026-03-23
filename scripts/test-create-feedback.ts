(async () => {
  // Simple test runner for createFeedback. This file is intended to be run
  // with ts-node or compiled with tsc; for quick local validation we can run
  // `node --loader ts-node/esm` if available. We'll keep it CommonJS-compatible
  // by using dynamic import.
  try {
    const { createFeedback } = await import('../lib/actions/general.action');
    const sample = [
      { role: 'user', content: 'Hello, I am ready for the interview.' },
      { role: 'assistant', content: 'Tell me about a time you solved a hard problem.' },
      { role: 'user', content: 'I once refactored a legacy system to reduce bugs.' },
    ];

    const res = await createFeedback({ interviewId: 'test-interview-1', userId: 'test-user', transcript: sample });
    console.log('createFeedback result:', res);
  } catch (err) {
    console.error('Error running test-create-feedback:', err);
  }
})();
