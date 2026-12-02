import {PGlite} from '@electric-sql/pglite';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const db = new PGlite();
await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
create schema auth; create schema realtime;
create schema extensions; create function extensions.gen_random_bytes(n integer) returns bytea language sql as $$ select decode(left(replace(gen_random_uuid()::text,'-',''), n*2),'hex') $$;
create table auth.users(id uuid primary key,is_anonymous boolean not null);
create table auth.sessions(id uuid primary key,user_id uuid references auth.users on delete cascade,not_after timestamptz);
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb $$;
create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt()->>'sub')::uuid $$;
create table realtime.messages(extension text); alter table realtime.messages enable row level security;
create function realtime.topic() returns text language sql stable as $$select ''::text$$;
grant usage on schema auth,realtime to authenticated,anon,service_role;
create function realtime.send(jsonb,text,text,boolean) returns void language plpgsql as $$begin end$$;`);
for (const f of fs.readdirSync('supabase/migrations').sort()) await db.exec(fs.readFileSync('supabase/migrations/'+f,'utf8'));
try { await db.exec(fs.readFileSync('staging/guest-lifecycle/proposed.sql','utf8')); } catch(e) { console.error(e.message,e.code,e.position); process.exit(1); }
console.log('migration applied');
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const q = async sql => (await db.query(sql)).rows;
const one = async sql => Object.values((await q(sql))[0])[0];
const role = async (name, n) => db.exec(`reset role; select set_config('request.jwt.claims','${n ? JSON.stringify({sub:id(n), session_id:id(n+100)}) : '{}'}',false); set role ${name};`);
const counts = async () => (await q(`select (select count(*)::int from auth.users) auth_users,
 (select count(*)::int from auth.sessions) auth_sessions,(select count(*)::int from public.players) players,
 (select count(*)::int from public.rooms) rooms,(select count(*)::int from public.room_players) room_members,
 (select count(*)::int from public.matches) matches,(select count(*)::int from public.match_results) results`))[0];
try {
  for (let n=1;n<=8;n++) {
    await db.exec(`insert into auth.users values ('${id(n)}',${n!==8}); insert into auth.sessions values ('${id(n+100)}','${id(n)}',null);`);
    if(n===8) continue;
    await role('authenticated',n);
    assert.equal(await one(`insert into public.players(id,display_name) values ('${id(n)}','Fixture ${n}') returning display_name`),`Fixture ${n}`);
    await role('postgres');
  }
  await db.exec(`insert into public.rooms(id,code,game_id,host_id,status) values
    ('${id(21)}','ABCDEF','tic-tac-toe','${id(4)}','COMPLETED'),('${id(22)}','BCDEFG','tic-tac-toe','${id(6)}','PLAYING');
    insert into public.matches(id,room_id,game_id,player_x_id,player_o_id,status,winner_id,ended_at) values
    ('${id(31)}','${id(21)}','tic-tac-toe','${id(4)}','${id(5)}','COMPLETED','${id(4)}',now()),
    ('${id(32)}','${id(22)}','tic-tac-toe','${id(6)}','${id(7)}','ACTIVE',null,null);
    update public.rooms set current_match_id = case when id='${id(21)}' then '${id(31)}'::uuid else '${id(32)}'::uuid end;
    insert into public.room_players(room_id,player_id,role) values ('${id(21)}','${id(4)}','host'),('${id(21)}','${id(5)}','player'),('${id(22)}','${id(6)}','host'),('${id(22)}','${id(7)}','player');
    insert into public.match_results(match_id,player_id,result) values ('${id(31)}','${id(4)}','WIN'),('${id(31)}','${id(5)}','LOSS');
    update public.players set last_seen_at = now() - interval '55 seconds' where id='${id(2)}';
    update public.players set last_seen_at = now() - interval '25 hours' where id in ('${id(3)}','${id(4)}','${id(6)}');
    update public.rooms set last_activity_at=now()-interval '26 hours' where id='${id(22)}';`);
  const before = await counts();
  await role('service_role');
  assert.deepEqual((await q('select player_id from public.guest_cleanup_candidates() order by player_id')).map(r=>r.player_id),[id(3),id(4)]);
  for(const n of [1,2,6,8]) assert.equal(await one(`select public.claim_guest_cleanup('${id(n)}')`),false);
  assert.equal(await one('select public.expire_stale_rooms()'),0);
  await role('postgres'); assert.deepEqual(await counts(),before);
  console.log('PASS dry run, active/recent/active-match/non-guest exclusion, active room protection', before);
  await role('authenticated',2);
  assert.equal(await one('select online from public.current_guest_status()'),false);
  assert.equal(await one('select online from public.record_guest_heartbeat()'),true);
  await role('authenticated',3);
  assert.equal((await q('select id from public.players')).length,0);
  await assert.rejects(q('select * from public.record_guest_heartbeat()'),{code:'42501'});
  await assert.rejects(q(`insert into public.players(id,display_name) values ('${id(3)}','Revived')`));
  await assert.rejects(q(`select public.claim_guest_cleanup('${id(1)}')`),{code:'42501'});
  await role('authenticated',1);
  assert.equal((await q(`update public.players set display_name='Stolen' where id='${id(2)}' returning id`)).length,0);
  const heartbeat = (await q('select * from public.record_guest_heartbeat()'))[0];
  assert.equal(heartbeat.online,true);
  assert.equal(new Date(heartbeat.expires_at)-new Date(heartbeat.last_heartbeat_at),86400000);
  await q(`update public.players set last_seen_at='2099-01-01' where id='${id(1)}'`);
  assert.ok(new Date(await one(`select last_seen_at from public.players where id='${id(1)}'`)).getUTCFullYear()<2099);
  await role('service_role');
  assert.equal(await one(`select public.create_room('${id(3)}', 'tic-tac-toe')->>'code'`),'TEMPORARY_PLAYER_REQUIRED');
  await assert.rejects(q(`select public.create_room_guest_internal('${id(3)}','tic-tac-toe')`),{code:'42501'});
  assert.equal(await one(`select public.create_room('${id(1)}', 'tic-tac-toe')->>'ok'`),'true');
  console.log('PASS offline threshold and reconnect, expired session denial, trusted RPC gate, ownership, server timestamps and live room creation');
  await role('postgres'); const preDelete = await counts();
  await role('service_role');
  for (const n of [3,4]) {
    assert.equal(await one(`select public.claim_guest_cleanup('${id(n)}')`),true);
    assert.equal(await one(`select public.claim_guest_cleanup('${id(n)}')`),true);
  }
  await role('postgres');
  await db.exec(`delete from auth.users where id in ('${id(3)}','${id(4)}')`);
  const after=await counts();
  assert.deepEqual(after,{...preDelete,auth_users:preDelete.auth_users-2,auth_sessions:preDelete.auth_sessions-2,room_members:preDelete.room_members-1});
  for(const n of [3,4]) assert.equal(await one(`select public.claim_guest_cleanup('${id(n)}')`),false);
  await role('authenticated',5);
  const evidence=await q(`select player_x_name,player_o_name,status from public.matches where id='${id(31)}'`);
  assert.deepEqual(evidence,[{player_x_name:'Fixture 4',player_o_name:'Fixture 5',status:'COMPLETED'}]);
  assert.deepEqual((await q(`select result from public.match_results where match_id='${id(31)}' order by result`)).map(r=>r.result),['LOSS','WIN']);
  await role('authenticated',4);
  assert.equal((await q('select id from public.matches')).length,0);
  console.log('PASS claim retry and post-delete no-op; surviving participant retains names and both scores', {preDelete,after,evidence});
} catch(e) { console.error(e.message,e.code,e.detail,e.stack?.split('\n').slice(0,4).join('\n')); process.exitCode=1; }
finally { await db.close(); }
