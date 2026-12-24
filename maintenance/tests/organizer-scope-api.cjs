const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const test = require('node:test');
const uuid = n => '10000000-0000-4000-8000-' + String(n).padStart(12, '0');

function fixture(kind, games, game = 'cs2', own = true) {
 const calls = [];
 const id = uuid(1);
 const client = {
  auth: { getUser: async () => ({ data: { user: kind === 'guest' ? null : { id } } }) },
  rpc: async (name, args) => {
   calls.push({ name, args });
   return name === 'hub_my_organizer_access' ? { data: { kind, games } } : { data: { saved: true } };
  },
  from(name) {
   calls.push({ name });
   const query = { select: () => query, eq: () => query, maybeSingle: async () => (
    { data: name === 'hub_tournaments' ? { game, organizer_id: own ? id : uuid(99) } : null }
   ) };
   return query;
  },
 };
 const imports = {
  'next/server': { NextResponse: { json: (body, options) => Response.json(body, options) } },
  '@/lib/supabase/server': { createClient: async () => client },
  '@/lib/supabase/admin': { createAdminClient: () => ({}) },
  '@/lib/request-body': require('../test-support/request-body.cjs'),
  '@/lib/tournament/engine': {},
  '@/lib/tournament/fc-groups': {},
 };
 function load(path) {
  const scope = { exports: {}, require: name => imports[name] ?? require(name) };
  const compiled = ts.transpileModule(fs.readFileSync(path, 'utf8'), {
   compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  vm.runInNewContext(compiled.outputText, scope);
  return scope.exports;
 }
 imports['@/lib/organizer-access'] = load('lib/organizer-access.ts');
 function request(path, payload, origin = 'https://fixture.invalid') {
  const nextUrl = new URL(path, 'https://fixture.invalid');
  const headers = new Headers({ origin, 'content-type': 'application/json' });
  return { nextUrl, headers, body: Response.json(payload).body };
 }
 return { calls, request, load };
}

test('assignment API denies all non-owners before calling the mutation', async () => {
 for (const [kind, games, status] of [['guest', [], 401], ['none', [], 403], ['legacy', ['dota2'], 403], ['scoped', ['dota2'], 403]]) {
  const { calls, request, load } = fixture(kind, games);
  const route = load('app/api/organizer-assignment/route.ts');
  const response = await route.POST(request('/api/organizer-assignment', { email: 'player@example.test', game: 'dota2' }));
  assert.equal(response.status, status);
  assert.ok(calls.every(call => call.name === 'hub_my_organizer_access'));
 }
});

test('owner assignment rejects cross-origin requests, forged actor and invalid game', async () => {
 const { calls, request, load } = fixture('owner', ['dota2', 'cs2', 'fc']);
 const route = load('app/api/organizer-assignment/route.ts');
 const path = '/api/organizer-assignment';
 const data = { email: 'player@example.test', game: 'dota2' };
 assert.equal((await route.POST(request(path, data, 'https://elsewhere.invalid'))).status, 403);
 assert.equal((await route.POST(request(path, { ...data, game: 'owner' }))).status, 400);
 assert.equal((await route.POST(request(path, { ...data, actor: uuid(2) }))).status, 400);
 assert.equal((await route.POST(request(path, data))).status, 200);
 const mutations = calls.filter(call => call.name === 'hub_assign_scoped_organizer');
 assert.equal(mutations.length, 1);
 assert.equal(JSON.stringify(mutations[0].args), JSON.stringify({ confirmed_email: data.email, target_game: data.game }));
});

test('engine write rejects a foreign game before loading revision and audit records', async () => {
 const { calls, request, load } = fixture('scoped', ['dota2']);
 const route = load('app/api/tournament-engine/route.ts');
 const response = await route.POST(request('/api/tournament-engine', {
  tournament_id: uuid(2), revision: 0, request_id: uuid(3),
  command: { type: 'schedule', match: 'sample', scheduledAt: null, reason: 'fixture' },
 }));
 assert.equal(response.status, 403);
 assert.deepEqual(calls.map(call => call.name), ['hub_tournaments', 'hub_my_organizer_access']);
});

test('only site owner reaches revision checks on another organizer’s tournament in every game', async () => {
 for (const game of ['dota2', 'cs2', 'fc']) {
  for (const kind of ['owner', 'legacy', 'scoped']) {
   const { calls, request, load } = fixture(kind, [game], game, false);
   const route = load('app/api/tournament-engine/route.ts');
   const response = await route.POST(request('/api/tournament-engine', {
    tournament_id: uuid(2), revision: 1, request_id: uuid(3),
    command: { type: 'schedule', match: 'sample', scheduledAt: null, reason: 'fixture' },
   }));
   assert.equal(response.status, kind === 'owner' ? 409 : 403);
   assert.equal(calls.some(call => call.name === 'hub_engine_audit'), kind === 'owner');
  }
 }
});
