import { NextResponse } from "next/server";

// 문구 초안을 AI로 다듬습니다. 공개 데모 주소에서는 비밀번호·키가 없어 항상 꺼져 있습니다.
//  - ANTHROPIC_API_KEY 와 AGENT_PASSCODE 가 모두 설정된 비공개 배포에서만 동작합니다.
//  - 키는 서버 환경 변수에만 두고, 브라우저로 내려가지 않습니다.
//  - 받은 글만 다듬고 어떤 데이터에도 접근하지 않으며, 발송은 하지 않습니다.

export const runtime = "nodejs";

export async function POST(req: Request) {
  const key = (process.env.ANTHROPIC_API_KEY ?? "").trim();
  const pass = (process.env.AGENT_PASSCODE ?? "").trim();
  if (!key || !pass) {
    return NextResponse.json({ error: "AI 다듬기는 이 배포에서 꺼져 있습니다. (비공개 배포에서 키와 비밀번호를 설정하면 켜집니다)" }, { status: 503 });
  }
  let b: { text?: string; passcode?: string };
  try {
    b = await req.json();
  } catch {
    return NextResponse.json({ error: "요청 형식이 올바르지 않습니다." }, { status: 400 });
  }
  if ((b.passcode ?? "").trim() !== pass) return NextResponse.json({ error: "비밀번호가 다릅니다." }, { status: 401 });
  const text = (b.text ?? "").slice(0, 3000);
  if (!text.trim()) return NextResponse.json({ error: "다듬을 글이 없습니다." }, { status: 400 });

  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: process.env.AGENT_MODEL || "claude-haiku-5-5",
      max_tokens: 800,
      system: "당신은 사회적협동조합 사무 담당자입니다. 받은 업무 메일 초안을 정중하고 간결하게 다듬어 본문만 돌려주세요. 금액·날짜·이름은 바꾸지 마세요.",
      messages: [{ role: "user", content: text }],
    }),
  });
  if (!r.ok) return NextResponse.json({ error: "AI 호출에 실패했습니다." }, { status: 502 });
  const j = (await r.json()) as { content?: { type: string; text?: string }[] };
  const out = j.content?.find((c) => c.type === "text")?.text?.trim();
  return NextResponse.json(out ? { text: out } : { error: "응답이 비어 있습니다." }, { status: out ? 200 : 502 });
}
