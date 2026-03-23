import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

// Simple server route to expose data/builtins.json to client code.
// This avoids client-side dynamic import of project JSON which can
// break Turbopack HMR. The file lives at <project-root>/data/builtins.json
// and is intended to be read server-side and served as JSON.
export async function GET() {
  try {
    const file = path.join(process.cwd(), 'data', 'builtins.json');
    const raw = fs.readFileSync(file, 'utf8');
    const json = JSON.parse(raw);
    return NextResponse.json(json);
  } catch (err) {
    console.error('Failed to read builtins.json:', err);
    return NextResponse.json({ error: 'Failed to read builtins.json' }, { status: 500 });
  }
}
