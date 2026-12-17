const test=require('node:test'),assert=require('node:assert/strict');
const {fixtures,now,siteMatchNotices}=require('../test-support/site-match-notices.cjs');
test('the site feed selects one card per event and redacts spectator details',()=>{
 const player=siteMatchNotices(fixtures,now,'player');
 assert.equal(player.length,2);
 assert.ok(player.every(item=>item.opponent==='QA Vector'&&item.time));
 const other=siteMatchNotices(fixtures,now,'spectator');
 assert.equal(other.length,1);
 assert.equal(other[0].event,'started');
 assert.equal(other[0].opponent,undefined);
 assert.equal(other[0].time,undefined);
 assert.equal(JSON.stringify(other),JSON.stringify(siteMatchNotices(fixtures,now,null)));
});
