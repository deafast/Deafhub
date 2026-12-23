import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeDotaAccount, parseDotaMatchId, publicDotaMatch, verifyDotaMatch } from './dota-import.ts';
import { registerHooks } from 'node:module';
registerHooks({resolve(specifier, context, next) {
 return next(specifier === './dota-import' ? './dota-import.ts' : specifier, context);
}});
const { fetchOpenDotaMatch } = await import('./opendota.server.ts');
const { approvedDotaRoster, confirmedDotaSeries } = await import('./dota-series.ts');
const id = '9876543210';
const a = Array.from({length:5}, (_, i) => String(10+i));
const b = Array.from({length:5}, (_, i) => String(20+i));
const context = { matchId:id, a, b, earliestStart:100, latestStart:200, lobbyTypes:[1], leagueId:102 };
const fixture = (radiant=a, dire=b) => ({
 match_id: Number(id), start_time:150, duration:1800, radiant_win:true, radiant_score:21, dire_score:8, lobby_type:1, leagueid:102,
 players:[...radiant,...dire].map((x,i)=>({account_id:Number(x),player_slot:i<5?i:128+i-5,hero_id:1,kills:2,item_0:45, chat:'private'})),
});
test('SteamID64 strings match account IDs; hidden and unsafe numbers fail', () => {
 assert.equal(normalizeDotaAccount('76561197960265738'),'10');
 assert.equal(normalizeDotaAccount(76561197960265738), null);
 assert.equal(normalizeDotaAccount(4294967295), null);
 assert.equal(parseDotaMatchId('0012'),'12');
 for (const value of ['123/456','0','9223372036854775808',123.5]) assert.equal(parseDotaMatchId(value), null);
});
test('swapped sides produce the correct winner and kill totals; public data excludes identity and raw fields', () => {
 const result=verifyDotaMatch(fixture(b,a),{...context,a:a.map(x=>String(76561197960265728n+BigInt(x)))});
 assert.equal(result.status,'verified');
 const card=publicDotaMatch(result.match);
 assert.equal(card.winner,'b'); assert.equal(card.killsA,8); assert.equal(card.killsB,21);
 assert.equal(card.players[0].deaths,null);
 assert.equal(card.players[0].items[0],45);
 assert.equal('accountId' in card.players[0],false); assert.equal('chat' in card.players[0],false);
});
test('a substitution verifies only against updated approved starters', () => {
 const a2=['77',...a.slice(1)];
 assert.equal(verifyDotaMatch(fixture(a2),context).reason,'roster_mismatch');
 const roster=approvedDotaRoster({a,b},[{team:'a',outgoing:a[0],incoming:'77'}]);
 assert.equal(verifyDotaMatch(fixture(a2),{...context,...roster}).status,'verified');
 assert.equal(approvedDotaRoster({a,b},[{team:'a',outgoing:a[0],incoming:b[0]}]),null);
});
test('wrong ID, lobby, date, league and duplicate slots are never verified', () => {
 for (const [field,value,reason] of [['match_id',123,'wrong_match_id'],['lobby_type',7,'wrong_lobby_type'],['start_time',300,'outside_match_window'],['leagueid',500,'wrong_league']]) {
  const data=fixture(); data[field]=value;
  assert.equal(verifyDotaMatch(data,context).reason,reason);
 }
 const data=fixture(); data.players[0].player_slot=1;
 assert.equal(verifyDotaMatch(data,context).reason,'invalid_slots');
});
test('hidden participants need review, and partial result stays pending', () => {
 const data=fixture(); data.players[0].account_id=null;
 assert.equal(verifyDotaMatch(data,context).status,'review');
 assert.equal(verifyDotaMatch({...fixture(),radiant_win:null},context).status,'waiting');
});
test('OpenDota errors are typed and invalid IDs never trigger a request', async () => {
 assert.equal((await fetchOpenDotaMatch('bad',()=>assert.fail())).status,'invalid');
 assert.equal((await fetchOpenDotaMatch(id,async()=>new Response(null,{status:404}))).status,'waiting');
 assert.equal((await fetchOpenDotaMatch(id,async()=>new Response(null,{status:429,headers:{'retry-after':'120'}}))).retryAfter,120);
 assert.equal((await fetchOpenDotaMatch(id,async()=>new Response('not json'))).status,'unavailable');
 const response=await fetchOpenDotaMatch(id,async(url)=>{assert.equal(url,'https://api.opendota.com/api/matches/'+id);return Response.json(fixture());});
 assert.equal(response.status,'ok');
});
test('BO3 closes 2:1 on confirmed cards, not on disputed cards', () => {
 const cards=[{id:'1',winner:'a',confirmed:true},{id:'2',winner:'b',confirmed:true},{id:'3',winner:'a',confirmed:false}];
 assert.deepEqual(confirmedDotaSeries(cards,3),{status:'active',a:1,b:1,winner:null});
 cards[2].confirmed=true;
 assert.deepEqual(confirmedDotaSeries(cards,3),{status:'finished',a:2,b:1,winner:'a'});
 assert.equal(confirmedDotaSeries([...cards.slice(0,2),{...cards[2],id:'1'}],3).status,'invalid');
});

test('OpenDota economy and damage use only valid integers in the public map snapshot',()=>{
 const raw=fixture();
 Object.assign(raw.players[0],{gold_per_min:0,xp_per_min:550,net_worth:15100,hero_damage:20600,tower_damage:0,persona:'PRIVATE'});
 Object.assign(raw.players[1],{gold_per_min:'400',xp_per_min:-1,net_worth:1.5,hero_damage:Number.MAX_SAFE_INTEGER+1,tower_damage:true});
 const result=verifyDotaMatch(raw,context);
 assert.equal(result.status,'verified');
 const card=publicDotaMatch(result.match);
 assert.deepEqual(card.players[0].metrics,{gpm:0,xpm:550,netWorth:15100,heroDamage:20600,towerDamage:0});
 for(const player of card.players.slice(1))assert.deepEqual(player.metrics,{gpm:null,xpm:null,netWorth:null,heroDamage:null,towerDamage:null});
 assert.doesNotMatch(JSON.stringify(card),/accountId|account_id|PRIVATE/);
 const bounded={...card,labels:Array(10).fill('Я'.repeat(60))};
 assert.ok(Buffer.byteLength(JSON.stringify(bounded,null,2))<24_000);
});

test('Rampage counts come only from the explicit OpenDota five-kill bucket', () => {
 const data = fixture();
 const values = [{'5':2,'4':7}, undefined, {'5':0}, {'5':'2'}, {'5':-1}, {'5':1.5},
  [0,0,0,0,0,5], {'4':3}, {'5':Number.MAX_SAFE_INTEGER + 1}, {'5':true}];
 data.players.forEach((player,index) => { player.multi_kills = values[index]; });
 const result = verifyDotaMatch(data,context);
 assert.equal(result.status,'verified');
 const card = publicDotaMatch(result.match);
 assert.deepEqual(card.players.map(p => p.metrics.rampages),[2,undefined,0,...Array(7).fill(undefined)]);
 assert.doesNotMatch(JSON.stringify(card),/accountId|account_id|multi_kills/);
 const sample = {...card,players:card.players.map(p=>({...p,metrics:{...p.metrics,rampages:Number.MAX_SAFE_INTEGER}})),labels:Array(10).fill('Я'.repeat(60))};
 assert.ok(Buffer.byteLength(JSON.stringify(sample,null,2)) < 24_000);
});
