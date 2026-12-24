import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';

export type AppLanguage = 'mr' | 'hi' | 'en';
type Dictionary = Record<string, string>;

const dictionaries: Record<AppLanguage, Dictionary> = {
  mr: {},
  hi: {
    'डॅशबोर्ड':'डैशबोर्ड','जमा व्यवस्थापन':'आय प्रबंधन','खर्च व्यवस्थापन':'व्यय प्रबंधन','कार्यक्रम व उत्सव':'कार्यक्रम और उत्सव','सभासद व्यवस्थापन':'सदस्य प्रबंधन','आर्थिक अहवाल':'वित्तीय रिपोर्ट','मासिक नोंदी व अहवाल':'मासिक रिकॉर्ड और रिपोर्ट','सेटिंग्ज':'सेटिंग्स','माझा PIN':'मेरा PIN','माझा सुरक्षा PIN':'मेरा सुरक्षा PIN','मेनू':'मेन्यू','संगीत':'संगीत','भजन संग्रह':'भजन संग्रह','डॅशबोर्डवर परत जा':'डैशबोर्ड पर वापस जाएँ','प्रवेश प्रतिबंधित':'प्रवेश प्रतिबंधित','प्रवेश तपासत आहे…':'प्रवेश जाँचा जा रहा है…','पृष्ठ लोड होत आहे…':'पृष्ठ लोड हो रहा है…','पृष्ठ सापडले नाही':'पृष्ठ नहीं मिला','श्री सुंदरकांड मंडळ':'श्री सुंदरकांड मंडल','भक्ती, सेवा आणि पारदर्शक व्यवस्थापन':'भक्ति, सेवा और पारदर्शी प्रबंधन','हिशोब व्यवस्थापन':'लेखा प्रबंधन','मंडळ व अहवाल सेटिंग्ज':'मंडल और रिपोर्ट सेटिंग्स','मंडळाचे नाव':'मंडल का नाम','नोंदणी क्रमांक':'पंजीकरण क्रमांक','पत्ता / ठिकाण':'पता / स्थान','डीफॉल्ट पेमेंट मोड':'डिफ़ॉल्ट भुगतान माध्यम','डीफॉल्ट खाते प्रकार':'डिफ़ॉल्ट खाता प्रकार','अहवाल व Export पर्याय':'रिपोर्ट और Export विकल्प','सेटिंग्ज जतन करा':'सेटिंग्स सहेजें','डीफॉल्ट पुनर्संचयित करा':'डिफ़ॉल्ट पुनर्स्थापित करें','भाषा':'भाषा','अॅपची भाषा':'ऐप की भाषा','मराठी':'मराठी','हिंदी':'हिंदी','इंग्रजी':'अंग्रेज़ी','भाषा निवडा':'भाषा चुनें','भाषा बदलल्यावर अॅपमधील मजकूर लगेच बदलेल.':'भाषा बदलने पर ऐप का टेक्स्ट तुरंत बदल जाएगा।','भाषा जतन झाली.':'भाषा सहेजी गई।','भाषा जतन करता आली नाही.':'भाषा सहेजी नहीं जा सकी।','सेटिंग्ज लोड होत आहेत…':'सेटिंग्स लोड हो रही हैं…','ही सेटिंग्ज फक्त प्रशासक बदलू शकतात. आपण सध्याची माहिती पाहू शकता.':'यह सेटिंग केवल प्रशासक बदल सकते हैं। आप वर्तमान जानकारी देख सकते हैं।','मंडळ सेटिंग्ज Supabase मध्ये जतन केल्या गेल्या.':'मंडल सेटिंग्स Supabase में सहेजी गईं।','सेटिंग्ज लोड करता आल्या नाहीत.':'सेटिंग्स लोड नहीं हो सकीं।','सेटिंग्ज जतन करता आल्या नाहीत.':'सेटिंग्स सहेजी नहीं जा सकीं।','रोख (CASH)':'नकद (CASH)','बँक (BANK)':'बैंक (BANK)','नियमित मंडळ (REGULAR)':'नियमित मंडल (REGULAR)','कार्यक्रम (PROGRAM)':'कार्यक्रम (PROGRAM)','साइन आउट':'साइन आउट','Sign out':'साइन आउट','Admin Data Management':'प्रशासक डेटा प्रबंधन','Cloud Backup व इतिहास':'Cloud Backup और इतिहास','प्रलंबित खर्च मंजुरी':'लंबित व्यय अनुमोदन'
  },
  en: {
    'डॅशबोर्ड':'Dashboard','जमा व्यवस्थापन':'Income Management','खर्च व्यवस्थापन':'Expense Management','कार्यक्रम व उत्सव':'Programs & Events','सभासद व्यवस्थापन':'Member Management','आर्थिक अहवाल':'Financial Reports','मासिक नोंदी व अहवाल':'Monthly Records & Reports','सेटिंग्ज':'Settings','माझा PIN':'My PIN','माझा सुरक्षा PIN':'My Security PIN','मेनू':'Menu','संगीत':'Music','भजन संग्रह':'Bhajan Collection','डॅशबोर्डवर परत जा':'Return to Dashboard','प्रवेश प्रतिबंधित':'Access Restricted','प्रवेश तपासत आहे…':'Checking access…','पृष्ठ लोड होत आहे…':'Loading page…','पृष्ठ सापडले नाही':'Page not found','श्री सुंदरकांड मंडळ':'Shri Sundarkand Mandal','भक्ती, सेवा आणि पारदर्शक व्यवस्थापन':'Devotion, Service & Transparent Management','हिशोब व्यवस्थापन':'Accounts Management','मंडळ व अहवाल सेटिंग्ज':'Mandal & Report Settings','मंडळाचे नाव':'Mandal Name','नोंदणी क्रमांक':'Registration Number','पत्ता / ठिकाण':'Address / Location','डीफॉल्ट पेमेंट मोड':'Default Payment Mode','डीफॉल्ट खाते प्रकार':'Default Account Type','अहवाल व Export पर्याय':'Report & Export Options','सेटिंग्ज जतन करा':'Save Settings','डीफॉल्ट पुनर्संचयित करा':'Restore Defaults','भाषा':'Language','अॅपची भाषा':'App Language','मराठी':'Marathi','हिंदी':'Hindi','इंग्रजी':'English','भाषा निवडा':'Select Language','भाषा बदलल्यावर अॅपमधील मजकूर लगेच बदलेल.':'Changing the language updates app text instantly.','भाषा जतन झाली.':'Language saved.','भाषा जतन करता आली नाही.':'Could not save language.','सेटिंग्ज लोड होत आहेत…':'Loading settings…','ही सेटिंग्ज फक्त प्रशासक बदलू शकतात. आपण सध्याची माहिती पाहू शकता.':'Only administrators can change these settings. You can view the current information.','मंडळ सेटिंग्ज Supabase मध्ये जतन केल्या गेल्या.':'Mandal settings saved to Supabase.','सेटिंग्ज लोड करता आल्या नाहीत.':'Could not load settings.','सेटिंग्ज जतन करता आल्या नाहीत.':'Could not save settings.','रोख (CASH)':'Cash (CASH)','बँक (BANK)':'Bank (BANK)','नियमित मंडळ (REGULAR)':'Regular Mandal (REGULAR)','कार्यक्रम (PROGRAM)':'Program (PROGRAM)','Sign out':'Sign out','Admin Data Management':'Admin Data Management','Cloud Backup व इतिहास':'Cloud Backup & History','प्रलंबित खर्च मंजुरी':'Pending Expense Approval'
  }
};

const LanguageContext = createContext<{language:AppLanguage; setLanguage:(language:AppLanguage)=>Promise<void>; t:(value:string)=>string}>({
  language:'mr', setLanguage:async()=>{}, t:(value)=>value
});

function translateText(value: string, language: AppLanguage): string {
  const trimmed = value.trim();
  let sourceKey = trimmed;
  for (const dictionary of [dictionaries.hi, dictionaries.en]) {
    const original = Object.entries(dictionary).find(([, translated]) => translated === trimmed)?.[0];
    if (original) { sourceKey = original; break; }
  }
  const translated = dictionaries[language][sourceKey];
  if (!translated) return value.replace(trimmed, sourceKey);
  return value.replace(trimmed, translated);
}

export const LanguageProvider: React.FC<{children:React.ReactNode}> = ({children}) => {
  const [language,setLanguageState] = useState<AppLanguage>('mr');

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    const load = async () => {
      const {data} = await supabase.auth.getUser();
      const saved = data.user?.user_metadata?.preferred_language;
      if (active && (saved === 'mr' || saved === 'hi' || saved === 'en')) setLanguageState(saved);
      else if (active) setLanguageState('mr');
    };
    void load();
    const {data:{subscription}} = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'USER_UPDATED') void load();
    });
    return () => { active = false; subscription.unsubscribe(); };
  }, []);

  useEffect(() => {
    document.documentElement.lang = language === 'mr' ? 'mr' : language === 'hi' ? 'hi' : 'en';
    const apply = (root: Node) => {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      const nodes: Text[] = root.nodeType === Node.TEXT_NODE ? [root as Text] : [];
      while (walker.nextNode()) nodes.push(walker.currentNode as Text);
      nodes.forEach(node => {
        const parent = node.parentElement;
        if (!parent || parent.closest('script,style,textarea,input,[contenteditable="true"]')) return;
        const next = translateText(node.nodeValue || '', language);
        if (next !== node.nodeValue) node.nodeValue = next;
      });
      if (root instanceof Element) {
        root.querySelectorAll<HTMLElement>('[placeholder],[aria-label],[title]').forEach(el => {
          (['placeholder','aria-label','title'] as const).forEach(attr => {
            const current = el.getAttribute(attr);
            if (current) {
              const next = translateText(current, language);
              if (next !== current) el.setAttribute(attr,next);
            }
          });
        });
      }
    };
    apply(document.body);
    const observer = new MutationObserver(records => records.forEach(record => {
      if (record.type === 'characterData') apply(record.target.parentNode || document.body);
      else record.addedNodes.forEach(node => { if (node.nodeType === Node.ELEMENT_NODE || node.nodeType === Node.TEXT_NODE) apply(node); });
    }));
    observer.observe(document.body,{subtree:true,childList:true,characterData:true});
    return () => observer.disconnect();
  }, [language]);

  const setLanguage = useCallback(async (next:AppLanguage) => {
    const previous = language;
    setLanguageState(next);
    if (!supabase) return;
    const {error} = await supabase.auth.updateUser({data:{preferred_language:next}});
    if (error) {
      setLanguageState(previous);
      throw error;
    }
  },[language]);

  const value = useMemo(()=>({language,setLanguage,t:(text:string)=>translateText(text,language)}),[language,setLanguage]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
};

export const useLanguage = () => useContext(LanguageContext);
