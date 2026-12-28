-- Schema7: sets held for time and the answers that shape training. From here on body weight, body
-- measurements and personal details stay on the person's device, so every version of a library that
-- carries them is refused and copies synced earlier are removed. Also adds a write that returns only the
-- new revision, and account deletion. Replaces the validator from 202611080001_body_log_exercise_notes.sql.
begin;

create or replace function public.gymbro_valid_node(value jsonb, kind text, completed boolean default false)
returns boolean language plpgsql immutable set search_path = '' as $$
declare
  entry jsonb;
  seen text[] := '{}';
  closed text[] := '{}';
  identity text;
  child_kind text;
  required text[];
  run_group text;
  run_size integer := 0;
  group_id text;
  note_name text;
  note_text jsonb;
begin
  if kind = 'library' then
    if not public.gymbro_shape(value, array['version','revision','active','history'],
        case when value->'version' = '7'::jsonb then array['routines','goals','exerciseNotes','training']
          when value->'version' = '6'::jsonb then array['routines','goals','exerciseNotes']
          when value->'version' = '5'::jsonb then array['routines','goals'] else array['routines'] end)
      or value->'version' not in ('2'::jsonb, '3'::jsonb, '4'::jsonb, '5'::jsonb, '6'::jsonb, '7'::jsonb) or value->'revision' <> '0'::jsonb
      or octet_length(value::text) > 4194304
      or jsonb_typeof(value->'history') <> 'array' or jsonb_array_length(value->'history') > 1000 then return false; end if;
    if value->'version' = '2'::jsonb and jsonb_path_exists(value, '$.**.kind') then return false; end if;
    if value->'version' in ('2'::jsonb, '3'::jsonb)
      and (jsonb_path_exists(value, '$.**.note') or jsonb_path_exists(value, '$.**.targetWeight')) then return false; end if;
    if value->'version' <> '7'::jsonb and (jsonb_path_exists(value - 'exerciseNotes', '$.**.timed')
      or jsonb_path_exists(value - 'exerciseNotes', '$.**.seconds') -- note keys are exercise names, which can be any word
      or jsonb_path_exists(value - 'exerciseNotes', '$.**.targetSeconds')) then return false; end if;
    if value->'version' not in ('5'::jsonb, '6'::jsonb, '7'::jsonb) and (jsonb_path_exists(value, '$.**.rpe') or jsonb_path_exists(value, '$.**.superset')
      or jsonb_path_exists(value, '$.**.bodyweight')) then return false; end if;
    if value->'active' <> 'null'::jsonb then
      if not public.gymbro_valid_node(value->'active', 'workout', false) then return false; end if;
      seen := array[value->'active'->>'id'];
    end if;
    for entry in select * from jsonb_array_elements(value->'history') loop
      if not public.gymbro_valid_node(entry, 'workout', true) then return false; end if;
      identity := entry->>'id';
      if identity = any(seen) then return false; end if;
      seen := array_append(seen, identity);
    end loop;
    seen := '{}';
    if value ? 'routines' then
      if jsonb_typeof(value->'routines') <> 'array' or jsonb_array_length(value->'routines') > 100 then return false; end if;
      for entry in select * from jsonb_array_elements(value->'routines') loop
        if not public.gymbro_valid_node(entry, 'routine') then return false; end if;
        identity := entry->>'id';
        if identity = any(seen) then return false; end if;
        seen := array_append(seen, identity);
      end loop;
    end if;
    if value ? 'goals' then
      if jsonb_typeof(value->'goals') <> 'array' or jsonb_array_length(value->'goals') > 100 then return false; end if;
      seen := '{}';
      closed := '{}';
      for entry in select * from jsonb_array_elements(value->'goals') loop
        if not public.gymbro_valid_node(entry, 'goal') then return false; end if;
        identity := entry->>'id';
        if identity = any(seen) then return false; end if;
        seen := array_append(seen, identity);
        -- One goal per exact name, unit and bodyweight setting.
        identity := jsonb_build_array(entry->'name', entry->'unit', entry ? 'bodyweight')::text;
        if identity = any(closed) then return false; end if;
        closed := array_append(closed, identity);
      end loop;
    end if;
    -- Exercise notes are keyed by exact exercise name (1-80 trimmed characters).
    if value ? 'exerciseNotes' then
      if jsonb_typeof(value->'exerciseNotes') <> 'object'
        or (select count(*) from jsonb_object_keys(value->'exerciseNotes')) > 200 then return false; end if;
      for note_name, note_text in select * from jsonb_each(value->'exerciseNotes') loop
        if not public.gymbro_name(to_jsonb(note_name)) or not public.gymbro_valid_node(note_text, 'note-500') then return false; end if;
      end loop;
    end if;
    return not (value ? 'training') or public.gymbro_valid_node(value->'training', 'training');
  end if;

  -- Every answer is optional; a plan has 1-7 days, each with distinct muscles and optional exact exercise names.
  if kind = 'training' then
    if not public.gymbro_shape(value, '{}', array['goal','daysPerWeek','plan','coachVoice'])
      or (value ? 'goal' and coalesce(value->>'goal' not in ('strength','muscle','fitness','event'), true))
      or (value ? 'coachVoice' and coalesce(value->>'coachVoice' not in ('calm','friend','tough','brief'), true))
      or (value ? 'daysPerWeek' and (not public.gymbro_number(value->'daysPerWeek', 7) or (value->>'daysPerWeek')::numeric < 1))
      then return false; end if;
    if not (value ? 'plan') then return true; end if;
    if not public.gymbro_shape(value->'plan', array['name','days']) or not public.gymbro_name(value->'plan'->'name')
      or jsonb_typeof(value->'plan'->'days') <> 'array'
      or jsonb_array_length(value->'plan'->'days') not between 1 and 7 then return false; end if;
    for entry in select * from jsonb_array_elements(value->'plan'->'days') loop
      if not public.gymbro_shape(entry, array['muscles'], array['exercises'])
        or jsonb_typeof(entry->'muscles') <> 'array' or jsonb_array_length(entry->'muscles') = 0
        or not entry->'muscles' <@ '["chest","back","shoulders","arms","core","legs"]'::jsonb
        or (select count(*) <> count(distinct m) from jsonb_array_elements(entry->'muscles') as m) then return false; end if;
      if entry ? 'exercises' and (jsonb_typeof(entry->'exercises') <> 'array'
        or jsonb_array_length(entry->'exercises') not between 1 and 100
        or (select count(*) <> count(distinct e) or not bool_and(public.gymbro_name(e))
          from jsonb_array_elements(entry->'exercises') as e)) then return false; end if;
    end loop;
    return true;
  end if;

  -- Free text of 1-500 trimmed characters; newline and tab are the only control characters.
  if kind = 'note-500' then
    return jsonb_typeof(value) = 'string' and length(value #>> '{}') between 1 and 500
      and (value #>> '{}') !~ '^\s|\s$' and (value #>> '{}') !~ '[\x01-\x08\x0b-\x1f\x7f-\x9f]';
  end if;

  if kind in ('workout', 'routine') then
    required := array['id','name','unit','exercises'];
    if kind = 'workout' then required := required || array['startedAt','finishedAt']; end if;
    if not public.gymbro_shape(value, required, case when kind = 'workout' then array['note'] else '{}'::text[] end)
      or not public.gymbro_id(value->'id')
      or not public.gymbro_name(value->'name') or value->>'unit' is null or value->>'unit' not in ('kg','lb')
      or jsonb_typeof(value->'exercises') <> 'array' or jsonb_array_length(value->'exercises') > 100 then return false; end if;
    if kind = 'workout' then
      if not public.gymbro_number(value->'startedAt', 8640000000000000) then return false; end if;
      -- Notes are trimmed text of 1-1000 characters; newline and tab are the only control characters.
      if value ? 'note' and (jsonb_typeof(value->'note') <> 'string' or length(value->>'note') not between 1 and 1000
        or (value->>'note') ~ '^\s|\s$' or (value->>'note') ~ '[\x01-\x08\x0b-\x1f\x7f-\x9f]') then return false; end if;
      if completed then
        if not public.gymbro_number(value->'finishedAt', 8640000000000000)
          or (value->>'finishedAt')::numeric < (value->>'startedAt')::numeric then return false; end if;
      elsif value->'finishedAt' <> 'null'::jsonb then return false;
      end if;
    end if;
    if (kind = 'routine' or completed) and jsonb_array_length(value->'exercises') = 0 then return false; end if;
    child_kind := case when kind = 'routine' then 'routine-exercise' else 'exercise' end;
    for entry in select * from jsonb_array_elements(value->'exercises') loop
      if not public.gymbro_valid_node(entry, child_kind, completed) then return false; end if;
      identity := entry->>'id';
      if identity = any(seen) then return false; end if;
      seen := array_append(seen, identity);
      if kind = 'workout' then
        for identity in select s->>'id' from jsonb_array_elements(entry->'sets') as s loop
          if identity = any(seen) then return false; end if;
          seen := array_append(seen, identity);
        end loop;
      end if;
      -- A superset ID is shared by two or more neighbouring exercises and never reappears later.
      group_id := entry->>'superset';
      if group_id is not null and group_id = run_group then
        run_size := run_size + 1;
      else
        if run_group is not null then
          if run_size < 2 then return false; end if;
          closed := array_append(closed, run_group);
        end if;
        if group_id = any(closed) then return false; end if;
        run_group := group_id;
        run_size := 1;
      end if;
    end loop;
    if run_group is not null and run_size < 2 then return false; end if;
    return true;
  end if;

  if kind in ('exercise','routine-exercise') then
    required := array['id','name'];
    if kind = 'exercise' then required := required || array['sets']; end if;
    if not public.gymbro_shape(value, required, array['targetSets','targetReps','targetWeight','superset','bodyweight','timed','targetSeconds'])
      or not public.gymbro_id(value->'id') or not public.gymbro_name(value->'name') then return false; end if;
    if value ? 'superset' and not public.gymbro_id(value->'superset') then return false; end if;
    if value ? 'bodyweight' and value->'bodyweight' <> 'true'::jsonb then return false; end if;
    if value ? 'timed' and (value->'timed' <> 'true'::jsonb or value ? 'targetReps') then return false; end if;
    if value ? 'targetSeconds' and (not (value ? 'timed') or not public.gymbro_number(value->'targetSeconds', 36000)
      or (value->>'targetSeconds')::numeric < 1) then return false; end if;
    if value ? 'targetSets' and (not public.gymbro_number(value->'targetSets', 100) or (value->>'targetSets')::numeric < 1) then return false; end if;
    -- A bodyweight target is added load; negative values plan assistance down to -1000.
    if value ? 'targetWeight' and value ? 'bodyweight' and (jsonb_typeof(value->'targetWeight') <> 'number' or (value->>'targetWeight')::numeric not between -1000 and 10000) then return false; end if;
    if value ? 'targetWeight' and not (value ? 'bodyweight') and not public.gymbro_number(value->'targetWeight', 10000, false) then return false; end if;
    if value ? 'targetReps' and (not public.gymbro_number(value->'targetReps', 1000) or (value->>'targetReps')::numeric < 1) then return false; end if;
    if kind = 'exercise' then
      if jsonb_typeof(value->'sets') <> 'array' or jsonb_array_length(value->'sets') > 100
        or (completed and jsonb_array_length(value->'sets') = 0) then return false; end if;
      for entry in select * from jsonb_array_elements(value->'sets') loop
        -- Every set of a timed exercise holds seconds, and every other set holds reps.
        if (entry ? 'seconds') <> (value ? 'timed') then return false; end if;
        if not public.gymbro_valid_node(entry, case when value ? 'bodyweight' then 'bodyweight-set' else 'set' end) then return false; end if;
      end loop;
    end if;
    return true;
  end if;

  if kind in ('set', 'bodyweight-set') then
    return public.gymbro_shape(value, array['id','weight',case when value ? 'seconds' then 'seconds' else 'reps' end], array['kind','rpe'])
      and (not (value ? 'kind') or coalesce(value->>'kind' in ('regular','warmup'), false)) and public.gymbro_id(value->'id')
      and case when value ? 'seconds' then public.gymbro_number(value->'seconds', 36000) and (value->>'seconds')::numeric >= 1
        else public.gymbro_number(value->'reps', 1000) and (value->>'reps')::numeric >= 1 end
      -- RPE is 1-10 in steps of 0.5.
      and (not (value ? 'rpe') or (public.gymbro_number(value->'rpe', 10, false) and (value->>'rpe')::numeric >= 1
        and trunc((value->>'rpe')::numeric * 2) = (value->>'rpe')::numeric * 2))
      -- Bodyweight sets store added load; negative weight down to -1000 records assistance.
      and case when kind = 'bodyweight-set' then jsonb_typeof(value->'weight') = 'number'
        and (value->>'weight')::numeric between -1000 and 10000
        else public.gymbro_number(value->'weight', 10000, false) end;
  end if;

  if kind = 'goal' then
    if not public.gymbro_shape(value, array['id','name','unit','weight','reps','createdAt'], array['bodyweight'])
      or not public.gymbro_id(value->'id') or not public.gymbro_name(value->'name')
      or value->>'unit' is null or value->>'unit' not in ('kg','lb')
      or (value ? 'bodyweight' and value->'bodyweight' <> 'true'::jsonb)
      or not public.gymbro_number(value->'createdAt', 8640000000000000)
      or not public.gymbro_number(value->'reps', 1000) or (value->>'reps')::numeric < 1 then return false; end if;
    return case when value ? 'bodyweight' then jsonb_typeof(value->'weight') = 'number'
      and (value->>'weight')::numeric between -1000 and 10000
      else public.gymbro_number(value->'weight', 10000, false) end;
  end if;
  return false;
exception when others then return false;
end
$$;

-- Copies synced before this decision. The revision stays, because no workout changed.
update public.workout_libraries set data = data - 'bodyLog' where data ? 'bodyLog';

-- The same checked write as sync_workout_library, without sending the whole library back after every save.
create function public.save_workout_library(expected_revision bigint, payload jsonb)
returns bigint language sql security invoker set search_path = '' as $$
  select (public.sync_workout_library(expected_revision, payload)->>'revision')::bigint
$$;

-- Deletes only the caller's own sign-in; the synced library goes with it through its foreign key.
create function public.delete_account() returns void language plpgsql security definer set search_path = '' as $$
declare
  owner_id uuid := auth.uid();
begin
  if owner_id is null then raise exception 'Sign-in required' using errcode = '28000'; end if;
  delete from auth.users where id = owner_id;
end
$$;
revoke all on function public.save_workout_library(bigint,jsonb), public.delete_account() from public, anon, authenticated;
grant execute on function public.save_workout_library(bigint,jsonb), public.delete_account() to authenticated;

commit;
