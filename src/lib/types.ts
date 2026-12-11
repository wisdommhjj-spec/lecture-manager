export type AccountKind = "corp" | "personal";

export interface StoredFile {
  name: string;
  type: string;
  dataUrl: string;
}

export interface Instructor {
  id: string;
  name: string;
  phone: string;
  email: string;
  birth: string; // 생년월일 (예: 1980.01.01)
  address: string;
  education: string[]; // 학력
  career: string[]; // 주요 경력
  certificates: string[]; // 자격
  bankName: string;
  accountNumber: string;
  accountCopy?: StoredFile; // 개인 통장사본
  unavail?: Unavail[]; // 배정에서 제외할 일정 (개인 사정)
}

/** 강사별 배정 제외 일정: 하루 / 기간 / 매주 요일 */
export interface Unavail {
  id: string;
  kind: "date" | "range" | "weekday";
  from?: string; // date, range 시작 (yyyy-mm-dd)
  to?: string; // range 끝
  weekday?: number; // 0(일)~6(토)
  note: string; // 사유 메모 (담당자에게만 보임)
}

export interface Org {
  id: string;
  name: string;
  area: string;
  contactName: string;
  contactEmail: string;
}

export interface SendLog {
  at: string; // ISO
  to: string;
  cc: string;
  zipName: string;
  files: string[];
  testMode: boolean;
}

export interface Lecture {
  id: string;
  date: string; // yyyy-mm-dd
  orgId: string;
  target: string; // 대상 (예: 3학년)
  subject: string; // 과목명 (예: 성폭력예방교육)
  place: string; // 장소
  sessions: number; // 차시 수
  minutesPerSession: number;
  neededInstructors?: number; // 필요 강사 수 (강의요청 때 입력, 강사 배정의 기본값)
  area?: string; // 지역·구 (비우면 기관의 지역)
  source?: string; // 사업·의뢰처
  period?: string; // 몇 교시·시간 (예: 3~4교시 10:00~11:20)
  leadId: string;
  instructorIds: string[];
  unitPrice: number | null; // 강사 1인 1차시 단가
  account: AccountKind;
  personalAccountId?: string; // 개인계좌 요청 시 대상 강사
  note: string;
  sendLogs: SendLog[];
  /** 정산: 강사별 차시 수(없으면 lecture.sessions). 키는 강사 id */
  units?: Record<string, number>;
  invoiceDate?: string; // 계산서 발행일 yyyy-mm-dd
  depositDate?: string; // 기관 입금일
  noDonation?: boolean; // 단가가 낮아 후원금을 받지 않는 출강
  payouts?: Record<string, string>; // 법인계좌: 조합이 강사에게 지급한 날 (강사 id → 날짜)
  donations?: Record<string, string>; // 개인계좌: 강사가 후원금을 낸 날 (강사 id → 날짜)
}

export interface PlanTopic {
  theme: string; // 교육주제
  content: string; // 교육내용 (줄바꿈으로 구분)
  remark: string; // 비고
}

export interface PlanSession {
  topics: PlanTopic[];
  effects: string; // 기대효과 (줄바꿈으로 구분)
}

export interface Curriculum {
  id: string;
  subject: string;
  label: string; // 예: 초등 3~4학년
  purpose: string;
  sessions: PlanSession[];
}

export interface Settings {
  company: {
    name: string;
    bizNo: string;
    ceo: string;
    address: string;
    phone: string;
    email: string;
    bizType: string;
  };
  mail: {
    senderName: string;
    cc: string;
    subjectTemplate: string;
    bodyTemplate: string;
  };
  donationRate?: number; // 후원금 비율(%), 기본 20
  withholding?: { on: boolean; rate: number }; // 강사료 지급 시 원천징수(기본 3.3%) 제외 여부
  corpBank: { bankName: string; accountNumber: string; holder: string };
  businessRegistration?: StoredFile;
  corpAccountCopy?: StoredFile;
}

/** 강의 활동 보고서 (출강 1건에 1개, id = 일정 ID) */
export interface ReportGrade {
  grade: string; // 학년
  classes: string; // 학급 수
  per: string; // 반 학생 수
  rounds: string; // 차시
  inst: string; // 강사 (쉼표로 구분)
}
export interface Report {
  id: string;
  topic: string; // 강의 주제
  teacher: string; // 담당교사
  teacherTel: string;
  teacherEmail: string;
  content: string; // 강의 내용 (재출강 때 참고)
  notes: string; // 특이사항
  grades: ReportGrade[];
  links: { label: string; url: string }[]; // 강의자료는 파일 대신 링크
  photos: string[]; // 줄인 사진(data URL), 최대 3장
  updatedAt: string;
}

/** 정기회의 안건 (날짜 하나에 회의 하나, id = 날짜) */
export interface Meeting {
  id: string; // yyyy-mm-dd
  date: string;
  time: string; // 예: 10:00
  guide: string; // 모임 안내 문구
  agenda: { title: string; body: string }[];
  notes: string;
}

/** 강사 배정 (출강 1건에 1개, id = 일정 ID) */
export type SlotStatus = "offered" | "accepted" | "declined" | "expired";
export interface AssignSlot {
  id: string;
  instructorId: string;
  locked: boolean; // 담당자가 강제 지정한 강사
  status: SlotStatus;
  offeredAt: string; // 안내를 보낸 시각 (ISO)
  remindedAt?: string; // 재알림 시각
  respondedAt?: string;
  reason?: string; // 거절 사유 (필수)
}
export interface Assignment {
  id: string;
  mode: "auto" | "manual";
  needed: number; // 필요한 강사 수
  slots: AssignSlot[];
  tried: string[]; // 이미 안내했던 강사 (다시 안내하지 않음)
  startedAt?: string;
}
export interface AppNotice {
  id: string;
  at: string;
  to: string; // 강사 id 또는 "operator"(담당자)
  lectureId: string;
  kind: "offer" | "reminder" | "expired" | "accepted" | "declined" | "operator";
  text: string;
}

/** 운영 에이전트 항목에 대한 담당자의 결정 기록 */
export interface AgentLogEntry {
  id: string;
  at: string;
  itemId: string;
  title: string;
  action: "approved" | "snoozed";
  note?: string;
}

export interface AppData {
  version: number;
  instructors: Instructor[];
  orgs: Org[];
  lectures: Lecture[];
  curricula: Curriculum[];
  settings: Settings;
  meetings?: Meeting[];
  reports?: Report[];
  assignOrder?: string; // 강사 배정 순번 (쉼표로 구분한 이름)
  meetingGuide?: string; // 새 회의에 기본으로 넣는 모임 안내
  assignments?: Assignment[];
  notices?: AppNotice[]; // 알림 기록 (데모에서는 실제로 보내지 않고 기록만 남김)
  simNow?: string; // 데모용 가상 시계 (ISO)
  agentLog?: AgentLogEntry[]; // 운영 에이전트 승인·보류 기록
}

/** 서류 패키지 화면에서 확정하는 강의계획서 (일정 + 과목 내용 묶음 + 수정) */
export interface LessonPlan {
  schoolYear: string;
  subject: string;
  place: string;
  instructorsText: string;
  target: string;
  leadPhone: string;
  totalTime: string;
  purpose: string;
  sessions: (PlanSession & { label: string })[];
}
