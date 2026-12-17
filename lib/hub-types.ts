import type { SiteMatchNotice } from './tournament/site-match-notices';
import type { State } from './tournament/engine';
export type HubTeam={id:string;name:string;game:string;captain_id:string};
export type HubTournament={id:string;title:string;game:string;organizer_id:string;starts_at:string;rules:string;rules_version:string;roster_size:number;status:string};
export type HubEntry={id:string;team_id:string|null;tournament_id:string;status:string;player_id?:string|null;player_nickname?:string|null;skill_level?:string|null};
export type HubLiveState={currentMap?:number;bestOf?:1|3|5;seriesScore?:{a:number;b:number}};
export type HubMatch={id:string;tournament_id:string;entry_a:string;entry_b:string;starts_at:string;score_a:number|null;score_b:number|null;status:string;live?:HubLiveState;engine_match?:string;scheduled_at?:string|null;result_kind?:string|null;penalties?:{a:number;b:number}|null};
export type HubData={siteMatchNotices?:SiteMatchNotice[];engines:{tournament_id:string;revision:number;state:State}[];engineIds:string[];userId:string;teams:HubTeam[];members:{team_id:string;user_id:string;nickname:string}[];tournaments:HubTournament[];entries:HubEntry[];matches:HubMatch[];invites:{team_id:string;code:string}[];ownEntryIds:string[];organizer:boolean;siteOwner?:boolean;organizerGames?:string[];steamId:string|null;stats:{matches:number;wins:number;draws:number}};
