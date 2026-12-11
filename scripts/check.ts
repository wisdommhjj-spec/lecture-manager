// 운영 점검을 터미널에서 실행합니다. (에이전트가 도구로 실행하는 용도)
//   npm run check                      → 데모 데이터를 오늘 날짜로 점검
//   npm run check -- --date 2026-11-30 → 기준일 지정
//   npm run check -- --file 백업.json  → 설정 화면에서 내려받은 백업 파일을 점검
//   npm run check -- --json            → 기계가 읽기 쉬운 JSON으로 출력
// 읽기만 합니다. 데이터를 고치거나 메일·문자를 보내지 않습니다.
import { readFileSync } from "node:fs";

const args = process.argv.slice(2);
const opt = (k: string) => {
  const i = args.indexOf(`--${k}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const asJson = args.includes("--json");

async function main() {
  const { monthlyCheck, briefing } = await import("../src/lib/agent");
  const file = opt("file");
  let data;
  if (file) {
    data = JSON.parse(readFileSync(file, "utf8"));
    if (!Array.isArray(data.lectures) || !data.settings) throw new Error("출강매니저 백업 파일이 아닙니다.");
  } else {
    // 데모 데이터는 샘플 서류 이미지를 canvas로 그리므로, 터미널에서는 아무것도 그리지 않는 가짜 canvas를 씁니다.
    const ctx = new Proxy({}, { get: () => () => ({ width: 0 }), set: () => true });
    (globalThis as unknown as { document: unknown }).document = {
      createElement: () => ({ getContext: () => ctx, toDataURL: () => "data:image/png;base64,", width: 0, height: 0 }),
    };
    const { demoData } = await import("../src/lib/seed");
    data = demoData();
  }
  const date = opt("date") ?? new Date().toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("--date 는 2026-11-30 같은 형식으로 써 주세요.");
  const items = monthlyCheck(data, date);

  if (asJson) {
    console.log(JSON.stringify({ date, summary: briefing(items), items }, null, 2));
    return;
  }
  console.log(`운영 점검 (기준일 ${date})`);
  console.log(briefing(items));
  const mark = { high: "[먼저 확인]", mid: "[확인]", low: "[참고]" } as const;
  for (const i of items) {
    console.log(`\n${mark[i.severity]} ${i.title}\n  근거: ${i.why}\n  제안: ${i.action}`);
    if (i.draft) console.log(`  문구 초안(자동 발송 안 함):\n${i.draft.body.split("\n").map((l) => "    " + l).join("\n")}`);
  }
  console.log("\n※ 이 결과는 제안입니다. 처리·발송은 담당자가 앱의 '운영 점검' 화면에서 승인합니다.");
}

main().catch((e) => {
  console.error("점검 실패:", e instanceof Error ? e.message : e);
  process.exit(1);
});
