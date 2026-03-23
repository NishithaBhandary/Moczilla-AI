import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

import { db } from '@/firebase/admin';

export async function POST(request: Request) {
  try {
    const url = new URL(request.url);
    const provided = url.searchParams.get('secret');
    const expected = process.env.SEED_BUILTINS_SECRET || null;

    // Allow in development without secret for convenience
    if (process.env.NODE_ENV === 'production' && expected && provided !== expected) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const file = path.join(process.cwd(), 'data', 'builtins.json');
    const raw = fs.readFileSync(file, 'utf8');
  const items = JSON.parse(raw) as Array<Record<string, unknown>>;

    // If admin DB `db` is a proxy that throws, catch and return the JSON instead
    const results: string[] = [];

    try {
      for (const item of items) {
        const id = typeof item['id'] === 'string' ? (item['id'] as string) : undefined;
        if (!id) continue;
        const docRef = db.collection('interviews').doc(id);
        await docRef.set({ ...(item as Record<string, unknown>), createdAt: item['createdAt'] ?? new Date().toISOString() }, { merge: true });
        results.push(id);
      }

      return NextResponse.json({ success: true, seeded: results.length });
    } catch (err) {
      console.error('Seed failed with admin DB:', err);
      // If admin not initialized (e.g., missing env vars), return the items so front-end can use them
      return NextResponse.json({ success: false, reason: 'admin-unavailable', items });
    }
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
