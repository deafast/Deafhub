import {NextRequest,NextResponse} from 'next/server';
import {isRetiredDotaTest} from '@/lib/retired-dota-test';
import {createClient} from '@/lib/supabase/server';
import {readHistoryCursor,writeHistoryCursor} from '@/lib/match-history-cursor';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'};
const pageSize=20;
export async function GET(request:NextRequest){
 const client=await createClient();if(!client)return NextResponse.json({error:'Unavailable'},{status:503,headers});
 const {data:{user},error}=await client.auth.getUser();if(error||!user)return NextResponse.json({error:'Sign in required'},{status:401,headers});
 let cursor;try{cursor=readHistoryCursor(request.nextUrl.searchParams.get('cursor'));}catch{return NextResponse.json({error:'Invalid cursor'},{status:400,headers});}
 type HistoryRow={game:string;tournament_title:string;tournament_starts_at?:string;sort_at:string;sort_key:string;[key:string]:unknown};
 const visible:HistoryRow[]=[];
 let lastRead: {at:string;key:string}|null=null;
 let more=false;
 for(let batch=0;batch<5;batch++){
  const {data,error:dbError}=await client.rpc('hub_player_match_history',{before_at:cursor?.at??null,before_key:cursor?.key??null,page_size:pageSize});
  if(dbError)return NextResponse.json({error:'Match history unavailable'},{status:503,headers});
  const rows:HistoryRow[]=data??[];
  const page=rows.slice(0,pageSize), last=page.at(-1);
  more=rows.length>pageSize;
  let filled=false;
  for(let i=0;i<page.length;i++){
   const row=page[i];
   if(isRetiredDotaTest(row.game,row.tournament_title,row.tournament_starts_at))continue;
   visible.push(row);
   if(visible.length===pageSize){
    lastRead={at:row.sort_at,key:row.sort_key};
    more=more||i<page.length-1;
    filled=true;
    break;
   }
  }
  if(filled||!more||!last)break;
  lastRead={at:last.sort_at,key:last.sort_key};
  cursor=lastRead;
 }
 const nextCursor=more&&lastRead?writeHistoryCursor(lastRead):null;
 const items=visible.map(({sort_at:_,sort_key:__,...item})=>{void _;void __;return item;});
 return NextResponse.json({items,nextCursor},{headers});
}
