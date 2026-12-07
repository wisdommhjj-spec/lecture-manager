"use client";

import Link from "next/link";
import { useState } from "react";
import { useStore, uid } from "@/lib/store";
import PageHead from "@/components/PageHead";
import { briefing, decided, monthlyCheck, type AgentItem } from "@/lib/agent";

const todayIso = () => new Date().toISOString().slice(0, 10);
const SEV = { high: ["먼저 확인", "bg-bad/10 text-bad"], mid: ["확인", "bg-warn-soft text-warn"], low: ["참고", "bg-accent-soft text-accent"] } as const;

export default function AgentPage() {
  const { data, update } = useStore();
  const [today, setToday] = useState(todayIso());
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  if (!data) return <p className="muted">불러오는 중…</p>;

  const all = monthlyCheck(data, today);
  const open = all.filter((i) => !decided(data.agentLog, i.id));
  const done = data.agentLog ?? [];

  const log = (i: AgentItem, action: "approved" | "snoozed") =>
    update((d) => ({ ...d, agentLog: [{ id: uid("ag"), at: new Date().toISOString(), itemId: i.id, title: i.title, action }, ...(d.agentLog ?? [])] }));

  async function polish(i: AgentItem) {
    if (!i.draft) return;
    const code = prompt("에이전트 비밀번호(비공개 배포에서만 설정됩니다)") ?? "";
    setBusy(i.id);
    setMsg("");
    try {
      const r = await fetch("/api/agent", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: drafts[i.id] ?? i.draft.body, passcode: code }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "실패");
      setDrafts((x) => ({ ...x, [i.id]: j.text }));
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "AI 다듬기에 실패했습니다.");
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="grid gap-4">
      <PageHead
        title="운영 점검"
        desc="매달 손으로 확인하던 정산·배정·보고서 누락을 에이전트가 먼저 찾아 줍니다. 보내거나 확정하는 일은 담당자가 승인해야만 기록됩니다."
        right={
          <label className="text-sm text-muted">
            기준일{" "}
            <input className="input w-40 py-1" type="date" value={today} onChange={(e) => setToday(e.target.value || todayIso())} />
          </label>
        }
      />

      <section className="card px-4 py-3">
        <b className="block text-[15px]">{briefing(open)}</b>
        <p className="mt-1 text-xs text-muted">
          점검 규칙: 단가 미정 · 계산서 발행 지연 · 입금 14일 경과 · 지급 대기 · 선지급 · 출강 14일 안 강사 미배정 · 보고서 없음. 이 화면은 자동으로 발송하지 않습니다.
        </p>
      </section>

      {msg && <p className="rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">{msg}</p>}

      <section className="grid gap-2.5">
        {open.map((i) => (
          <article key={i.id} className="card grid gap-2 px-4 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${SEV[i.severity][1]}`}>{SEV[i.severity][0]}</span>
              <b>{i.title}</b>
            </div>
            <p className="text-sm text-muted">근거: {i.why}</p>
            <p className="text-sm">제안: {i.action}</p>
            {i.draft && (
              <div className="grid gap-1.5 rounded-lg bg-bg p-3">
                <span className="text-xs text-muted">
                  보낼 문구 초안 · 받는 사람 {i.draft.to || "(기관 이메일 없음)"} · 제목 {i.draft.subject}
                </span>
                <textarea
                  className="input min-h-32 text-sm"
                  value={drafts[i.id] ?? i.draft.body}
                  onChange={(e) => setDrafts((x) => ({ ...x, [i.id]: e.target.value }))}
                />
                <div className="flex flex-wrap gap-2">
                  <button className="btn btn-sm" onClick={() => navigator.clipboard?.writeText(drafts[i.id] ?? i.draft!.body)}>
                    복사
                  </button>
                  <button className="btn btn-sm" disabled={busy === i.id} onClick={() => polish(i)}>
                    {busy === i.id ? "다듬는 중…" : "AI로 다듬기"}
                  </button>
                </div>
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              {i.link && (
                <Link href={i.link} className="btn btn-sm">
                  처리 화면 열기
                </Link>
              )}
              <button className="btn btn-sm btn-primary" onClick={() => log(i, "approved")}>
                확인했고 처리함
              </button>
              <button className="btn btn-sm" onClick={() => log(i, "snoozed")}>
                보류
              </button>
            </div>
          </article>
        ))}
        {!open.length && <p className="muted">확인할 항목이 없습니다.</p>}
      </section>

      {done.length > 0 && (
        <section className="card px-4 py-3">
          <h2 className="h2 mb-2">담당자 결정 기록</h2>
          <ul className="grid gap-1 text-sm">
            {done.slice(0, 20).map((e) => (
              <li key={e.id} className="flex justify-between gap-2">
                <span>{e.title}</span>
                <span className="shrink-0 text-muted">
                  {e.action === "approved" ? "처리함" : "보류"} · {e.at.slice(5, 16).replace("T", " ")}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
