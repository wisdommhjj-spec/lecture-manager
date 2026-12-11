-- 출강매니저 실사용 구조 (Supabase / Postgres)
-- 실행 방법: Supabase 대시보드 → SQL Editor → 이 파일 전체를 붙여넣고 Run.
-- 이 파일에는 키·비밀번호·실제 데이터가 없습니다 (구조와 권한 규칙만).

-- 1) 사용자 프로필: 로그인한 사람마다 역할이 하나 있습니다. 초대는 담당자(마스터)만 합니다.
create type app_role as enum ('master', 'office', 'hr', 'edu', 'instructor');

create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  name text not null default '',
  role app_role not null default 'instructor',
  instructor_id text,            -- 강사 계정이면 앱 데이터의 강사 id
  created_at timestamptz not null default now()
);

create or replace function my_role() returns app_role
language sql stable security definer set search_path = public as
$$ select role from profiles where id = auth.uid() $$;

create or replace function my_instructor_id() returns text
language sql stable security definer set search_path = public as
$$ select instructor_id from profiles where id = auth.uid() $$;

-- 2) 앱 데이터: 일정·기관·강사(계좌 제외)·정산·배정·보고서를 한 덩어리(JSON)로 저장합니다.
--    version 으로 동시에 고치다 덮어쓰는 일을 막습니다 (낙관적 잠금).
create table app_state (
  id text primary key default 'main',
  data jsonb not null,
  version int not null default 1,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id)
);

-- 3) 강사 계좌: 마스터·사무팀만 볼 수 있습니다 (인사·교육팀·다른 강사는 못 봄).
create table instructor_bank (
  instructor_id text primary key,
  bank_name text not null default '',
  account_number text not null default '',
  updated_at timestamptz not null default now()
);

-- 4) 알림 기록: 메일을 보냈는지, 실패했는지 남깁니다.
create table notices (
  id uuid primary key default gen_random_uuid(),
  at timestamptz not null default now(),
  to_email text not null,
  lecture_id text,
  kind text not null,            -- offer / reminder / expired / accepted / declined
  subject text not null,
  status text not null default 'queued',   -- queued / sent / failed
  error text
);

-- 5) 권한 (RLS): 켜 두면 아래 규칙에 맞는 줄만 읽고 쓸 수 있습니다.
alter table profiles enable row level security;
alter table app_state enable row level security;
alter table instructor_bank enable row level security;
alter table notices enable row level security;

-- 자기 프로필은 누구나 읽고, 전체 프로필은 마스터만 읽고 고칩니다.
create policy profiles_self on profiles for select using (id = auth.uid());
create policy profiles_master_all on profiles for all using (my_role() = 'master') with check (my_role() = 'master');

-- 앱 데이터: 담당자 팀(마스터·사무·인사·교육)은 읽기, 쓰기는 앱이 역할별로 막고 DB는 담당자 팀만 허용.
create policy state_read on app_state for select using (my_role() in ('master','office','hr','edu'));
create policy state_write on app_state for update using (my_role() in ('master','office','hr','edu'))
  with check (my_role() in ('master','office','hr','edu'));

-- 계좌: 마스터·사무만.
create policy bank_all on instructor_bank for all using (my_role() in ('master','office'))
  with check (my_role() in ('master','office'));

-- 알림 기록: 마스터·인사·사무만 읽기. 쓰기는 서버(service role)만 합니다.
create policy notices_read on notices for select using (my_role() in ('master','hr','office'));
