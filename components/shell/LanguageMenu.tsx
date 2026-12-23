'use client';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { Check, ChevronDown, Globe } from 'lucide-react';
import { useLanguageStore } from '@/store/useLanguageStore';
import styles from './LanguageMenu.module.css';

const languages = {ru:'Русский', en:'English'} as const;
const locales = Object.keys(languages) as (keyof typeof languages)[];

export default function LanguageMenu() {
 const {language,setLanguage}=useLanguageStore();
 return <DropdownMenu.Root modal={false}>
  <DropdownMenu.Trigger className={styles.language} aria-label={language==='ru'?'Язык: Русский':'Language: English'}>
   <Globe size={16} className={styles.languageMark} aria-hidden="true"/>
   <span>{language.toUpperCase()}</span>
   <ChevronDown size={12} aria-hidden="true"/>
  </DropdownMenu.Trigger>
  <DropdownMenu.Portal>
   <DropdownMenu.Content className={styles.languageList} align="end" sideOffset={8} collisionPadding={12} aria-label={language==='ru'?'Выбор языка':'Choose language'}>
    <DropdownMenu.RadioGroup value={language}>
     {locales.map(locale=><DropdownMenu.RadioItem key={locale} value={locale} onSelect={()=>setLanguage(locale)} className={styles.languageOption} lang={locale} textValue={languages[locale]}>
      {languages[locale]}
      <DropdownMenu.ItemIndicator className={styles.languageMark} aria-hidden="true"><Check size={16}/></DropdownMenu.ItemIndicator>
     </DropdownMenu.RadioItem>)}
    </DropdownMenu.RadioGroup>
   </DropdownMenu.Content>
  </DropdownMenu.Portal>
 </DropdownMenu.Root>;
}
