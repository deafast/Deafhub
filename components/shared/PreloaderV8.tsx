'use client';

import {useEffect,useState,type ReactNode} from 'react';
import styles from './PreloaderV8.module.css';

export default function PreloaderV8({home,children}:{home:boolean;children:ReactNode}){
 const [show,setShow]=useState(false);

 useEffect(()=>{
  if(!home){setShow(false);return;}
  const preference=window.matchMedia('(prefers-reduced-motion: reduce)');
  if(preference.matches)return;
  try{
   if(sessionStorage.getItem('dh_intro_seen'))return;
   sessionStorage.setItem('dh_intro_seen','true');
  }catch{
   return;
  }
  const close=()=>setShow(false);
  setShow(true);
  const timer=setTimeout(close,180);
  preference.addEventListener('change',close);
  return ()=>{
   clearTimeout(timer);
   preference.removeEventListener('change',close);
  };
 },[home]);

 return <span className={home&&show?styles.intro:undefined} data-brand-intro={home&&show?'':undefined}>{children}</span>;
}
