import { NextResponse } from 'next/server';
import { db } from '@/firebase/admin';

// POST { id?: string, userId, role?, type?, questions?, finalized?: boolean, createdAt? }
export async function POST(request: Request) {
  try {
    const body = await request.json();

    const {
      id,
      userId,
      role = 'Interview',
      type = 'Technical',
      questions = [],
      finalized = true,
      createdAt,
    } = body || {};

    const created = createdAt || new Date().toISOString();

    try {
      let docRef;
      if (id) {
        docRef = db.collection('interviews').doc(String(id));
      } else {
        docRef = db.collection('interviews').doc();
      }

      const payload = {
        userId: userId || null,
        role,
        type,
        questions,
        finalized: Boolean(finalized),
        createdAt: created,
      } as Record<string, unknown>;

      await docRef.set(payload, { merge: true });

      return NextResponse.json({ success: true, id: docRef.id });
    } catch (e) {
      console.warn('admin DB not available or write failed in record route:', e);
      // Don't throw - return non-fatal failure so callers can continue.
      return NextResponse.json({ success: false, error: String(e) }, { status: 200 });
    }
  } catch (err) {
    console.error('Error recording interview:', err);
    return NextResponse.json({ success: false, error: String(err) }, { status: 500 });
  }
}
