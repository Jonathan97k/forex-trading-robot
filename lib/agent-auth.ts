import { NextRequest, NextResponse } from "next/server";

export function authorizeAgent(request: NextRequest) {
  const expected = process.env.AI_AGENT_TOKEN;
  if (!expected) {
    return NextResponse.json({ error: "AI agent API is not configured. Set AI_AGENT_TOKEN." }, { status: 503 });
  }
  const header = request.headers.get("authorization") ?? "";
  const supplied = header.startsWith("Bearer ") ? header.slice(7) : "";
  let mismatch = supplied.length ^ expected.length;
  const length = Math.max(supplied.length, expected.length);
  for (let i = 0; i < length; i++) mismatch |= (supplied.charCodeAt(i) || 0) ^ (expected.charCodeAt(i) || 0);
  if (mismatch !== 0) return NextResponse.json({ error: "Unauthorized agent request." }, { status: 401 });
  return null;
}
