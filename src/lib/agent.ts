import type { AgentLogEntry, AppData, Lecture } from "./types";
import { feeTotal, orgOf, won } from "./package";
import { candidatesFor, ranked } from "./assign";

// 운영 점검 에이전트. 사람이 매달 손으로 확인하던 항목을 규칙으로 훑어서
// '무엇이 문제인지 · 왜 그런지 · 어떤 조치를 제안하는지'를 한 줄씩 만들어 줍니다.
// 확정(승인)은 항상 담당자가 합니다. 이 파일은 화면과 분리된 순수 함수라서 테스트할 수 있습니다.

export type Severity = "high" | "mid" | "low";
export type ItemKind = "noprice" | "invoice" | "deposit" | "payout" | "prepaid" | "unassigned" | "report";

export interface AgentItem {
  id: string; // 같은 문제는 항상 같은 id (승인·보류 기록과 맞추기 위해)
  kind: ItemKind;
  severity: Severity;
  lectureId: string;
  title: string;
  why: string; // 근거 (어떤 규칙에 걸렸는지)
  action: string; // 제안하는 조치
  link?: string; // 처리 화면
  draft?: { to: string; subject: string; body: string }; // 보낼 문구 초안 (자동 발송하지 않음)
}

const DAY = 86400_000;
export const INVOICE_LATE_DAYS = 14; // 계산서 발행 후 이만큼 지나도 입금이 없으면 확인
export const DEPOSIT_URGENT_DAYS = 30;
export const SOON_DAYS = 14; // 이만큼 안에 출강인데 강사가 없으면 알림

const toMs = (iso: string) => new Date(`${iso}T00:00:00`).getTime();
export const daysBetween = (a: string, b: string) => Math.round((toMs(b) - toMs(a)) / DAY);
const md = (iso: string) => iso.slice(5).replace("-", "/");

export function monthlyCheck(d: AppData, today: string): AgentItem[] {
  const out: AgentItem[] = [];
  const sorted = [...d.lectures].sort((a, b) => a.date.localeCompare(b.date));
  for (const l of sorted) {
    const org = orgOf(d, l);
    const label = `${md(l.date)} ${org?.name ?? "기관"} ${l.target}`.trim();
    const past = l.date < today;
    const untilDays = daysBetween(today, l.date);
    const total = feeTotal(l);

    if (l.unitPrice == null && (past || untilDays <= SOON_DAYS)) {
      out.push({
        id: `noprice:${l.id}`, kind: "noprice", severity: past ? "high" : "mid", lectureId: l.id,
        title: `${label} — 단가 미정`,
        why: past ? "출강이 끝났는데 1차시 단가가 비어 있어 정산을 시작할 수 없습니다." : `${untilDays}일 안에 출강인데 단가가 비어 있습니다.`,
        action: "의뢰처에 단가를 확인해 일정에 입력하세요.",
        link: "/schedule",
      });
    }

    if (past && l.unitPrice != null && l.instructorIds.length && !l.invoiceDate) {
      out.push({
        id: `invoice:${l.id}`, kind: "invoice", severity: daysBetween(l.date, today) > 7 ? "high" : "mid", lectureId: l.id,
        title: `${label} — 계산서 발행 전`,
        why: `출강한 지 ${daysBetween(l.date, today)}일이 지났지만 계산서 발행일이 없습니다.`,
        action: "계산서를 발행하고 정산관리에 발행일을 입력하세요.",
        link: "/settlement",
      });
    }

    if (l.invoiceDate && !l.depositDate) {
      const wait = daysBetween(l.invoiceDate, today);
      if (wait >= INVOICE_LATE_DAYS) {
        out.push({
          id: `deposit:${l.id}`, kind: "deposit", severity: wait >= DEPOSIT_URGENT_DAYS ? "high" : "mid", lectureId: l.id,
          title: `${label} — 입금 확인 필요 (${wait}일째)`,
          why: `계산서 발행(${md(l.invoiceDate)}) 후 ${wait}일이 지났는데 입금일이 없습니다. 기준은 ${INVOICE_LATE_DAYS}일입니다.`,
          action: "통장에서 입금을 확인하고, 아직이면 기관 담당자에게 확인 요청을 보내세요.",
          link: "/settlement",
          draft: {
            to: org?.contactEmail ?? "",
            subject: `[바움] ${label} 강사료 입금 확인 요청`,
            body: `${org?.contactName ?? "담당자"}님 안녕하세요.\n바움사회적협동조합입니다.\n\n${l.date} 출강 건의 강사료${total != null ? `(${won(total)})` : ""}에 대해 ${md(l.invoiceDate)}에 계산서를 발행했습니다. 아직 입금이 확인되지 않아 문의드립니다.\n\n혹시 처리 일정이 정해졌다면 알려주시면 감사하겠습니다.\n\n바움사회적협동조합 드림`,
          },
        });
      }
    }

    if (l.depositDate && l.account === "corp") {
      const waiting = l.instructorIds.filter((id) => !l.payouts?.[id]);
      if (waiting.length) {
        const names = waiting.map((id) => d.instructors.find((i) => i.id === id)?.name ?? id).join(", ");
        out.push({
          id: `payout:${l.id}`, kind: "payout", severity: "mid", lectureId: l.id,
          title: `${label} — 강사 지급 대기 (${names})`,
          why: `기관 입금(${md(l.depositDate)})이 끝났고 법인계좌 건인데 지급일이 없는 강사가 ${waiting.length}명입니다.`,
          action: "후원금과 원천징수를 뺀 금액을 지급하고 지급일을 입력하세요.",
          link: "/settlement",
        });
      }
    }

    if (!l.depositDate && l.account === "corp" && l.instructorIds.some((id) => l.payouts?.[id])) {
      out.push({
        id: `prepaid:${l.id}`, kind: "prepaid", severity: "low", lectureId: l.id,
        title: `${label} — 선지급 건 (입금 전)`,
        why: "강사에게 먼저 지급했고 기관 입금은 아직입니다.",
        action: "입금되면 입금일을 입력해 선지급이 정리되도록 하세요. 입금이 늦어지면 위험을 조합이 안고 있는 상태입니다.",
        link: "/settlement",
      });
    }

    if (!past && untilDays <= SOON_DAYS && l.instructorIds.length === 0) {
      out.push({
        id: `unassigned:${l.id}`, kind: "unassigned", severity: untilDays <= 3 ? "high" : "mid", lectureId: l.id,
        title: `${label} — 강사 미배정 (D-${untilDays})`,
        why: `출강까지 ${untilDays}일 남았는데 배정된 강사가 없습니다.`,
        action: adviceLine(d, l),
        link: "/assign",
      });
    }

    if (past && l.instructorIds.length && !(d.reports ?? []).some((r) => r.id === l.id)) {
      out.push({
        id: `report:${l.id}`, kind: "report", severity: "low", lectureId: l.id,
        title: `${label} — 활동 보고서 없음`,
        why: "출강이 끝났지만 강의 활동 보고서가 없습니다. 재출강 때 참고할 기록이 남지 않습니다.",
        action: "팀장 강사에게 보고서 작성을 요청하세요.",
        link: "/schedule",
      });
    }
  }
  const rank = { high: 0, mid: 1, low: 2 } as const;
  return out.sort((a, b) => rank[a.severity] - rank[b.severity]);
}

/** 출강 1건의 배정 추천: 상위 후보와 이유, 제외된 강사와 이유 */
export function assignAdvice(d: AppData, l: Lecture, top = 3) {
  const pick = ranked(d, l).slice(0, top).map((c, i) => ({
    name: c.ins.name,
    reason: `${i + 1}순위 — 최근 출강 ${c.recent}회${c.recent === 0 ? "(가장 적음)" : ""}${c.order < 999 ? `, 배정 순번 ${c.order + 1}번` : ""}`,
  }));
  const excluded = candidatesFor(d, l).filter((c) => c.out && !c.out.startsWith("이미")).map((c) => ({ name: c.ins.name, reason: c.out as string }));
  return { pick, excluded };
}

function adviceLine(d: AppData, l: Lecture) {
  const { pick } = assignAdvice(d, l, 2);
  return pick.length ? `추천 강사: ${pick.map((p) => p.name).join(", ")} (강사 배정 화면에서 안내를 시작하세요)` : "배정 가능한 강사가 없습니다. 제외일을 확인하거나 직접 섭외하세요.";
}

/** 담당자가 한눈에 읽는 요약 문장 */
export function briefing(items: AgentItem[]): string {
  if (!items.length) return "지금 확인할 항목이 없습니다.";
  const n = (k: ItemKind) => items.filter((i) => i.kind === k).length;
  const high = items.filter((i) => i.severity === "high").length;
  const parts = [
    n("noprice") && `단가 미정 ${n("noprice")}건`,
    n("invoice") && `계산서 발행 전 ${n("invoice")}건`,
    n("deposit") && `입금 확인 ${n("deposit")}건`,
    n("payout") && `지급 대기 ${n("payout")}건`,
    n("prepaid") && `선지급 ${n("prepaid")}건`,
    n("unassigned") && `강사 미배정 ${n("unassigned")}건`,
    n("report") && `보고서 없음 ${n("report")}건`,
  ].filter(Boolean);
  return `확인할 항목 ${items.length}건${high ? ` (먼저 볼 것 ${high}건)` : ""}: ${parts.join(" · ")}.`;
}

export function decided(log: AgentLogEntry[] | undefined, itemId: string) {
  return log?.find((e) => e.itemId === itemId);
}
