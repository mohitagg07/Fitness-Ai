-- VYRN v24 — make community group owner departure atomic.
-- Apply after MIGRATION_v19_community_groups.sql.
-- The former API used separate writes for ownership transfer, role promotion
-- and membership deletion. This transaction prevents a partial ownership handoff.

begin;

create or replace function public.leave_community_group_atomic(
    p_group_id uuid,
    p_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_owner_user_id uuid;
    v_member_user_id uuid;
    v_successor_user_id uuid;
    v_deleted integer;
begin
    -- Serialize owner changes and departures for this group.
    select owner_user_id
      into v_owner_user_id
      from public.community_groups
     where id = p_group_id
       and is_active = true
     for update;

    if not found then
        return jsonb_build_object('left', false, 'group_closed', false, 'reason', 'group_not_found');
    end if;

    select user_id
      into v_member_user_id
      from public.community_group_members
     where group_id = p_group_id
       and user_id = p_user_id
     for update;

    if not found then
        return jsonb_build_object('left', false, 'group_closed', false, 'reason', 'not_member');
    end if;

    if v_owner_user_id = p_user_id then
        select user_id
          into v_successor_user_id
          from public.community_group_members
         where group_id = p_group_id
           and user_id <> p_user_id
         order by joined_at asc nulls last, id asc
         limit 1
         for update;

        if v_successor_user_id is null then
            delete from public.community_groups where id = p_group_id;
            return jsonb_build_object('left', true, 'group_closed', true);
        end if;

        update public.community_groups
           set owner_user_id = v_successor_user_id,
               updated_at = now()
         where id = p_group_id;

        -- Normalize ownership role rows within the same transaction.
        update public.community_group_members
           set role = 'member'
         where group_id = p_group_id
           and role = 'owner';

        update public.community_group_members
           set role = 'owner'
         where group_id = p_group_id
           and user_id = v_successor_user_id;

        delete from public.community_group_members
         where group_id = p_group_id
           and user_id = p_user_id;
        get diagnostics v_deleted = row_count;

        return jsonb_build_object(
            'left', (v_deleted = 1),
            'group_closed', false,
            'new_owner_user_id', v_successor_user_id
        );
    end if;

    delete from public.community_group_members
     where group_id = p_group_id
       and user_id = p_user_id;
    get diagnostics v_deleted = row_count;

    return jsonb_build_object(
        'left', (v_deleted = 1),
        'group_closed', false
    );
end;
$$;

revoke all on function public.leave_community_group_atomic(uuid, uuid)
    from public, anon, authenticated;
grant execute on function public.leave_community_group_atomic(uuid, uuid)
    to service_role;

commit;
