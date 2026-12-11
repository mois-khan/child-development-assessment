-- ═══════════════════════════════════════════════════════════════════════════
-- 0041: reports are immutable once frozen.
--
-- A report used to be re-scored and re-worded from live data every time it was
-- opened, so a change to scoring, CMS text, the video/course cards or even the
-- child's profile silently rewrote old reports. Completing an assessment now
-- freezes a complete record of the report:
--
--   report_snapshot     the child as reported, the scored result, the CMS text,
--                       the video and course cards — everything the report is
--                       drawn from (built server-side, see lib/report-snapshot)
--   report_snapshot_at  when it was frozen
--
-- The database enforces it, so no code path (app, admin, service role) can
-- change a frozen report by accident:
--   * report_snapshot and report_pdf_url are write-once;
--   * only the server (no end-user identity) may write either, so a parent
--     cannot forge their own scores;
--   * a frozen assessment's date, answers, stages and details are locked;
--   * only a completed assessment can be frozen.
-- Deleting the child still cascades.
-- ═══════════════════════════════════════════════════════════════════════════

alter table public.assessments
  add column if not exists report_snapshot jsonb,
  add column if not exists report_snapshot_at timestamptz;

comment on column public.assessments.report_snapshot is
  'Write-once frozen record of the report (child as reported, scored result, CMS text, cards). Built by the server at completion; never edited.';

create or replace function public.guard_report_freeze()
returns trigger
language plpgsql
as $$
begin
  -- Only the server freezes: end users carry an auth.uid(), the service role does not.
  if (new.report_snapshot is distinct from old.report_snapshot
      or new.report_pdf_url is distinct from old.report_pdf_url)
     and auth.uid() is not null then
    raise exception 'Only the server can freeze a report' using errcode = '42501';
  end if;

  if old.report_snapshot is not null then
    if new.report_snapshot is distinct from old.report_snapshot
       or new.report_snapshot_at is distinct from old.report_snapshot_at then
      raise exception 'This report is frozen and cannot be changed' using errcode = '42501';
    end if;
    if new.assessed_on is distinct from old.assessed_on
       or new.details is distinct from old.details
       or new.stages_by_domain is distinct from old.stages_by_domain
       or new.status is distinct from old.status
       or new.completed_at is distinct from old.completed_at then
      raise exception 'This report is frozen and its assessment cannot be changed' using errcode = '42501';
    end if;
  elsif new.report_snapshot is not null then
    if new.status <> 'complete' then
      raise exception 'Only a completed assessment can be frozen' using errcode = '42501';
    end if;
    new.report_snapshot_at := now();
  end if;

  -- The archived PDF is write-once as well (0027 promised it; now it is enforced).
  if old.report_pdf_url is not null and new.report_pdf_url is distinct from old.report_pdf_url then
    raise exception 'The archived PDF cannot be replaced' using errcode = '42501';
  end if;

  return new;
end $$;

drop trigger if exists assessments_guard_report_freeze on public.assessments;
create trigger assessments_guard_report_freeze
  before update on public.assessments
  for each row execute function public.guard_report_freeze();

-- A frozen assessment's answers are part of the record.
create or replace function public.guard_frozen_responses()
returns trigger
language plpgsql
as $$
declare
  v_id uuid := coalesce(new.assessment_id, old.assessment_id);
begin
  if exists (select 1 from public.assessments where id = v_id and report_snapshot is not null) then
    raise exception 'This report is frozen and its answers cannot be changed' using errcode = '42501';
  end if;
  return coalesce(new, old);
end $$;

drop trigger if exists responses_guard_frozen on public.responses;
create trigger responses_guard_frozen
  before insert or update or delete on public.responses
  for each row execute function public.guard_frozen_responses();
