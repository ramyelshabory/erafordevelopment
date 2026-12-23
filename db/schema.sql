-- منصة إيرا للكورسات. آمن للتشغيل أكثر من مرة.
create table if not exists members (user_id uuid primary key, name text not null, email text not null, consent_at timestamptz not null default now());
create table if not exists admins (user_id uuid primary key);
create table if not exists courses (
  id uuid primary key default gen_random_uuid(), title text not null check (length(title) between 3 and 140), summary text not null default '' check (length(summary) <= 240),
  about text not null default '' check (length(about) <= 6000), category text not null check (length(category) between 2 and 80), teacher text not null default '' check (length(teacher) <= 100),
  price int not null default 0 check (price between 0 and 1000000), published boolean not null default false, cover bytea check (octet_length(cover) <= 600000), created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table if not exists lessons (
  id uuid primary key default gen_random_uuid(), course_id uuid not null references courses on delete cascade, section text not null default '' check (length(section) <= 120),
  title text not null check (length(title) between 2 and 160), position int not null, minutes int not null default 0 check (minutes between 0 and 1000),
  video_kind text not null check (video_kind in ('bunny','youtube')), video_ref text not null, preview boolean not null default false);
create index if not exists lessons_course on lessons (course_id, position);
create table if not exists enrollments (user_id uuid not null references members on delete cascade, course_id uuid not null references courses on delete cascade, status text not null check (status in ('pending','active')), at timestamptz not null default now(), primary key (user_id, course_id));
create index if not exists enrollments_status on enrollments (status, at);
create table if not exists progress (user_id uuid not null references members on delete cascade, lesson_id uuid not null references lessons on delete cascade, at timestamptz not null default now(), primary key (user_id, lesson_id));
