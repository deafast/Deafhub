const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { PGlite } = require(process.env.DEAFHUB_PGLITE_MODULE || '@electric-sql/pglite');

async function main() {
    const db = new PGlite();
    const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
    const owner = id(1), other = id(2), player = id(3);
    const future = '2099-12-01T10:00:00Z';
    const rules = 'Synthetic tournament rules for the test only';
    const list = game => db.query('select * from public.hub_list_private_tournament_drafts($1)', [game]);
    const save = async (...values) => (await db.query('select public.hub_save_private_tournament_draft($1,$2,$3,$4,$5,$6,$7,$8) as id', values)).rows[0].id;
    const publish = async (...values) => (await db.query('select public.hub_publish_private_tournament_draft($1,$2,$3) as id', values)).rows[0].id;
    const as = async user => db.exec("set role authenticated; set request.jwt.claim.sub='" + user + "'");
    try {
        await db.exec(`
            create role anon; create role authenticated;
            create schema auth;
            create function auth.uid() returns uuid language sql stable as $$
                select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
            $$;
            create table auth.users(id uuid primary key);
            create table public.hub_organizers(user_id uuid primary key references auth.users(id));
            create table public.hub_tournaments(
                id uuid primary key default gen_random_uuid(),
                title text not null check (char_length(title) between 3 and 100),
                game text not null check (game in ('dota2','cs2','fc')),
                organizer_id uuid not null references auth.users(id),
                starts_at timestamptz not null,
                rules text not null check (char_length(rules) between 20 and 12000),
                rules_version uuid not null default gen_random_uuid(),
                roster_size integer not null check (roster_size between 1 and 10),
                status text not null default 'open' check (status in ('open','closed','finished')),
                created_at timestamptz not null default now()
            );
            insert into auth.users values ('${owner}'),('${other}'),('${player}');
            insert into public.hub_organizers values ('${owner}'),('${other}');
        `);
        await db.exec(readFileSync('supabase/migrations/20261224040000_private_tournament_drafts.sql','utf8'));
        await db.exec('set role anon');
        await assert.rejects(list('cs2'), { code:'42501' });
        await as(player);
        await assert.rejects(list('cs2'), { code:'42501' });
        await assert.rejects(save('cs2',id(100),'Synthetic draft',rules,future,5,null,null), { code:'42501' });
        await as(owner);
        await assert.rejects(db.query('select * from hub_tournament_drafts.drafts'), { code:'42501' });
        await assert.rejects(save('fc',id(100),'Synthetic draft',rules,future,5,null,null), { code:'22023' });
        for (const [game, size] of [['cs2',5],['fc',1]]) {
            const create = [game,id(100),'Synthetic draft',rules,future,size,null,null];
            const draft = await save(...create);
            assert.equal(await save(...create),draft);
            assert.equal((await list(game)).rows[0].revision,1);
            await as(other);
            assert.equal((await list(game)).rows.length,0);
            await assert.rejects(publish(game,draft,1), { code:'42501' });
            await assert.rejects(save(game,id(102),'Other edit',rules,future,size,draft,1), { code:'42501' });
            await as(owner);
            await assert.rejects(publish(game==='fc'?'cs2':'fc',draft,1), { code:'42501' });
            const edit = [game,id(101),'Edited title',rules+' updated',future,game==='cs2'?6:1,draft,1];
            assert.equal(await save(...edit),draft);
            assert.equal(await save(...edit),draft);
            assert.equal((await list(game)).rows[0].revision,2);
            await assert.rejects(save(...create), { code:'40001' });
            await assert.rejects(publish(game,draft,1), { code:'40001' });
            await db.exec('reset role');
            assert.equal((await db.query('select id from public.hub_tournaments where game=$1',[game])).rows.length,0);
            await as(owner);
            const tournament = await publish(game,draft,2);
            assert.equal(await publish(game,draft,2),tournament);
            assert.equal((await list(game)).rows.length,0);
            await assert.rejects(save(...edit), { code:'40001' });
            await db.exec('reset role');
            assert.deepEqual((await db.query('select id,title,roster_size,status from public.hub_tournaments where game=$1',[game])).rows,
                [{id:tournament,title:'Edited title',roster_size:edit[5],status:'open'}]);
            await as(owner);
        }
        await db.exec('reset role; delete from public.hub_organizers where user_id=\''+owner+'\'');
        await as(owner);
        await assert.rejects(list('fc'), { code:'42501' });
        console.log('CS2 and FC private draft authorization, revision and publication passed');
    } finally { await db.close(); }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
