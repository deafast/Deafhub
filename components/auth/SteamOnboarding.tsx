'use client';

import {useEffect,useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import {Dialog,DialogContent,DialogDescription,DialogTitle} from '@/components/ui/dialog';
import {useLanguageStore} from '@/store/useLanguageStore';
import SteamContactEmail from './SteamContactEmail';

export default function SteamOnboarding({target,profile}:{
 target:string;profile:{name:string;avatar:string|null}|null;
}) {
 const ru=useLanguageStore(state=>state.language==='ru');
 const router=useRouter();
 const [avatarFailed,setAvatarFailed]=useState(false);
 const [confirmed,setConfirmed]=useState(false);
 const [open,setOpen]=useState(true);
 const timer=useRef<ReturnType<typeof setTimeout>|null>(null);
 useEffect(()=>()=>{if(timer.current)clearTimeout(timer.current);},[]);

 function close() {
  if(timer.current)clearTimeout(timer.current);
  setOpen(false);
  router.replace(target);
  router.refresh();
 }
 function finish() {
  if(timer.current)return;
  setConfirmed(true);
  timer.current=setTimeout(close,1200);
 }
 return <Dialog open={open} onOpenChange={value=>{if(!value)close();}}>
  <DialogContent showCloseButton={false} className="max-h-[calc(100dvh-2rem)] overflow-y-auto motion-reduce:animate-none">
   <DialogTitle>{ru?'Завершить регистрацию':'Finish registration'}</DialogTitle>
   <DialogDescription>{ru?'Подтвердите контактную почту сейчас или вернитесь к этому позже в настройках профиля.':'Confirm your contact email now, or come back to it later in profile settings.'}</DialogDescription>
   <div className="flex min-w-0 items-center gap-3">
    {profile?.avatar&&!avatarFailed
     // eslint-disable-next-line @next/next/no-img-element
     ?<img src={profile.avatar} alt="" referrerPolicy="no-referrer" onError={()=>setAvatarFailed(true)} className="size-12 shrink-0 rounded-full object-cover"/>
     :<span aria-hidden="true" className="grid size-12 shrink-0 place-items-center rounded-full bg-white/10 font-semibold">S</span>}
    <div className="min-w-0">
     <p className="break-words font-semibold">{profile?.name||(ru?'Игрок Steam':'Steam player')}</p>
     <p className="text-sm text-emerald-300"><span aria-hidden="true">✓ </span>{ru?'Steam привязан':'Steam linked'}</p>
    </div>
   </div>
   <SteamContactEmail onVerified={finish} />
   <button type="button" className="min-h-11 justify-self-end rounded-lg px-3 text-primary focus-visible:outline-2" onClick={close}>
    {confirmed?(ru?'Готово':'Done'):(ru?'Позже':'Later')}
   </button>
  </DialogContent>
 </Dialog>;
}
