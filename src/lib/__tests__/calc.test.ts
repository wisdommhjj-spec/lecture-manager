import { describe, expect, it } from "vitest";
import { demoData } from "../seed";
import { donationOf, feeTotal, payCalc, settleStatus, withholdingOf } from "../package";
import { candidatesFor, ranked, unavailHit } from "../assign";
import { assignAdvice, briefing, monthlyCheck } from "../agent";

describe("정산 계산", () => {
  it("후원금은 강사료의 비율을 반올림한다", () => {
    expect(donationOf(100000, 20)).toBe(20000);
    expect(donationOf(33333, 20)).toBe(6667);
  });
  it("원천징수 3.3% = 소득세(원 미만 절사) + 지방소득세(10원 미만 절사)", () => {
    expect(withholdingOf(100000, 3.3)).toBe(3300);
    expect(withholdingOf(120000, 3.3)).toBe(3960);
    expect(withholdingOf(0, 3.3)).toBe(0);
  });
  it("법인계좌만 원천징수하고 후원금 제외 출강은 후원금이 0이다", () => {
    const d = demoData();
    const l = d.lectures.find((x) => x.unitPrice != null && x.instructorIds.length)!;
    const id = l.instructorIds[0];
    const corp = payCalc(d, { ...l, account: "corp", noDonation: false }, id);
    const personal = payCalc(d, { ...l, account: "personal", noDonation: false }, id);
    expect(corp.tax).toBeGreaterThan(0);
    expect(personal.tax).toBe(0);
    expect(corp.net).toBe(corp.fee! - corp.don! - corp.tax!);
    expect(payCalc(d, { ...l, noDonation: true }, id).don).toBe(0);
  });
  it("단가가 없으면 금액을 계산하지 않는다", () => {
    const d = demoData();
    const l = { ...d.lectures[0], unitPrice: null };
    expect(feeTotal(l)).toBeNull();
    expect(payCalc(d, l, l.instructorIds[0]).net).toBeNull();
    expect(settleStatus(l)).toBe("nopay");
  });
  it("정산 상태는 발행일·입금일로 정해진다", () => {
    const base = { ...demoData().lectures[0], unitPrice: 50000, invoiceDate: undefined, depositDate: undefined };
    expect(settleStatus(base)).toBe("pre");
    expect(settleStatus({ ...base, invoiceDate: "2026-11-01" })).toBe("wait");
    expect(settleStatus({ ...base, invoiceDate: "2026-11-01", depositDate: "2026-11-10" })).toBe("paid");
  });
});

describe("강사 배정 규칙", () => {
  it("제외일(하루·기간·요일)에 걸리면 후보에서 빠진다", () => {
    const d = demoData();
    const ins = { ...d.instructors[0], unavail: [{ id: "a", kind: "weekday" as const, weekday: 3, note: "" }] };
    expect(unavailHit(ins, "2026-11-25")).not.toBeNull(); // 수요일
    expect(unavailHit(ins, "2026-11-26")).toBeNull();
    const r = { ...d.instructors[0], unavail: [{ id: "b", kind: "range" as const, from: "2026-11-23", to: "2026-11-27", note: "" }] };
    expect(unavailHit(r, "2026-11-25")).not.toBeNull();
    expect(unavailHit(r, "2026-11-28")).toBeNull();
  });
  it("추천 순위는 최근 출강이 적은 순이고 제외된 강사는 들어가지 않는다", () => {
    const d = demoData();
    const l = d.lectures.find((x) => x.id === "lec-8")!;
    const r = ranked(d, l);
    for (let i = 1; i < r.length; i++) expect(r[i].recent).toBeGreaterThanOrEqual(r[i - 1].recent);
    const out = candidatesFor(d, l).filter((c) => c.out).map((c) => c.ins.id);
    expect(r.some((c) => out.includes(c.ins.id))).toBe(false);
  });
});

describe("운영 에이전트", () => {
  it("입금이 14일 넘게 없으면 확인 항목과 문구 초안을 만든다", () => {
    const d = demoData();
    const l = { ...d.lectures[0], unitPrice: 50000, invoiceDate: "2026-11-01", depositDate: undefined };
    const items = monthlyCheck({ ...d, lectures: [l] }, "2026-11-20");
    const it = items.find((x) => x.kind === "deposit");
    expect(it).toBeTruthy();
    expect(it!.draft?.body).toContain("강사료");
    expect(monthlyCheck({ ...d, lectures: [l] }, "2026-11-10").some((x) => x.kind === "deposit")).toBe(false);
  });
  it("입금 전에 지급일이 있으면 선지급으로 알린다", () => {
    const d = demoData();
    const base = d.lectures[0];
    const l = { ...base, account: "corp" as const, unitPrice: 50000, invoiceDate: "2026-11-05", depositDate: undefined, payouts: { [base.instructorIds[0]]: "2026-11-06" } };
    expect(monthlyCheck({ ...d, lectures: [l] }, "2026-11-08").some((x) => x.kind === "prepaid")).toBe(true);
  });
  it("임박한 출강에 강사가 없으면 추천 강사를 붙여 알린다", () => {
    const d = demoData();
    const l = d.lectures.find((x) => x.id === "lec-8")!;
    const items = monthlyCheck(d, "2026-11-20");
    const it = items.find((x) => x.id === `unassigned:${l.id}`);
    expect(it).toBeTruthy();
    expect(it!.action).toContain("추천 강사");
    expect(assignAdvice(d, l).pick.length).toBeGreaterThan(0);
  });
  it("요약 문장은 항목 수를 센다", () => {
    expect(briefing([])).toContain("없습니다");
  });
});

describe("후원 비율 설정", () => {
  it("설정이 없으면 20%, 바꾸면 그 비율로 계산하고 원천징수를 끄면 지급액이 달라진다", async () => {
    const { donationRateOf, DEFAULT_DONATION_RATE } = await import("../package");
    const d = demoData();
    expect(donationRateOf(d)).toBe(DEFAULT_DONATION_RATE);
    const l = { ...d.lectures[0], account: "corp" as const, unitPrice: 50000, sessions: 4, units: undefined, noDonation: false };
    const id = l.instructorIds[0];
    const base = payCalc(d, l, id);
    expect([base.fee, base.don, base.tax, base.net]).toEqual([200000, 40000, 6600, 153400]);
    const d2 = { ...d, settings: { ...d.settings, donationRate: 10, withholding: { on: false, rate: 3.3 } } };
    const other = payCalc(d2, l, id);
    expect([other.don, other.tax, other.net]).toEqual([20000, 0, 180000]);
  });
});
