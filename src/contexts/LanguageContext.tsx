import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';

export type AppLanguage = 'mr' | 'hi' | 'en';
type Dictionary = Record<string, string>;

const dictionaries: Record<AppLanguage, Dictionary> = {
  mr: {
    'Sign out':'बाहेर पडा',
    'Admin Data Management':'प्रशासकीय डेटा व्यवस्थापन',
    'Cloud Backup व इतिहास':'Cloud Backup व इतिहास',
    'Vendor / Payee':'विक्रेता / पैसे स्वीकारणारा',
    'Bill / Voucher No':'बिल / व्हाउचर क्रमांक',
    'Supporting Document Ref':'सहाय्यक दस्तऐवज संदर्भ',
    'YouTube privacy-enhanced':'YouTube गोपनीयता-संरक्षित',
    'frame-src https://www.youtube-nocookie.com':'frame-src https://www.youtube-nocookie.com',
    'English':'इंग्रजी',
    'Dashboard':'डॅशबोर्ड',
    'Income Management':'जमा व्यवस्थापन',
    'Expense Management':'खर्च व्यवस्थापन',
    'Programs & Events':'कार्यक्रम व उत्सव',
    'Member Management':'सभासद व्यवस्थापन',
    'Financial Reports':'आर्थिक अहवाल',
    'Settings':'सेटिंग्ज',
    'My PIN':'माझा PIN',
    'My Security PIN':'माझा सुरक्षा PIN',
    'Menu':'मेनू',
    'Music':'संगीत',
    'Bhajan Collection':'भजन संग्रह',
    'Return to Dashboard':'डॅशबोर्डवर परत जा',
    'Access Restricted':'प्रवेश प्रतिबंधित',
    'Checking access…':'प्रवेश तपासत आहे…',
    'Loading page…':'पृष्ठ लोड होत आहे…',
    'Page not found':'पृष्ठ सापडले नाही',
    'Try Again':'पुन्हा प्रयत्न करा',
    'Date':'तारीख',
    'Type':'प्रकार',
    'Description':'वर्णन',
    'Amount':'रक्कम',
    'Status':'स्थिती',
    'Cancel':'रद्द करा',
    'Download':'डाउनलोड',
    'Language':'भाषा',
    'Select Language':'भाषा निवडा',
    'App Language':'अॅपची भाषा'
    'कार्यक्रम व उत्सव यादी':'कार्यक्रम और उत्सव सूची','रिफ्रेश':'रीफ़्रेश','नवीन कार्यक्रम जोडा':'नया कार्यक्रम जोड़ें','सुरू असलेले कार्यक्रम':'चल रहे कार्यक्रम','बंद झालेले कार्यक्रम':'बंद कार्यक्रम','कार्यक्रम व व्यवहार लोड होत आहेत…':'कार्यक्रम और लेन-देन लोड हो रहे हैं…','फोल्डर बंद करा':'फ़ोल्डर बंद करें','फोल्डर उघडा':'फ़ोल्डर खोलें','कार्यक्रमाचे नाव':'कार्यक्रम का नाम','तपशील / वर्णन (ऐच्छिक)':'विवरण (वैकल्पिक)','कार्यक्रमाची स्थिती':'कार्यक्रम की स्थिति','पूर्ण':'पूर्ण','चालू':'जारी','नियोजित':'नियोजित','हटवा':'हटाएँ','तपशील व व्यवहार पहा':'विवरण और लेन-देन देखें','इतिहास व व्यवहार पहा':'इतिहास और लेन-देन देखें','बंद (अंतिम)':'बंद (अंतिम)','एकूण जमा':'कुल आय','एकूण खर्च':'कुल व्यय','शिल्लक':'शेष','नवीन सभासद जोडा':'नया सदस्य जोड़ें','एकूण सभासद':'कुल सदस्य','सक्रिय सभासद':'सक्रिय सदस्य','निष्क्रिय सभासद':'निष्क्रिय सदस्य','अॅप प्रवेशासाठी सदस्य आमंत्रित करा':'ऐप एक्सेस के लिए सदस्य आमंत्रित करें','ही सुविधा login access देते; वरील सभासद निर्देशिका ही स्वतंत्र नोंदवही आहे.':'यह सुविधा login access देती है; ऊपर की सदस्य निर्देशिका अलग रजिस्टर है।','Invitation तयार करा':'Invitation बनाएँ','लिंक कॉपी':'लिंक कॉपी करें','ईमेल':'ईमेल','वैधता':'वैधता','क्रिया':'कार्रवाई','स्वीकारले':'स्वीकार किया','अॅप वापरकर्ता प्रवेश नियंत्रण':'ऐप उपयोगकर्ता एक्सेस नियंत्रण','येथील सदस्य हे प्रत्यक्ष sign-in करू शकणारे खातेधारक आहेत; सभासद निर्देशिका स्वतंत्र आहे.':'यहाँ के सदस्य sign-in कर सकने वाले खातेधारक हैं; सदस्य निर्देशिका अलग है।','प्रारंभिक सह-Admin नियुक्ती थेट; त्यानंतर प्रत्येक भूमिका बदलासाठी दुसऱ्या Admin ची मंजुरी आवश्यक.':'प्रारंभिक Co-Admin नियुक्ति सीधे होगी; इसके बाद हर भूमिका परिवर्तन के लिए दूसरे Admin की मंजूरी आवश्यक है।','अद्याप कोणतेही अॅप वापरकर्ता सदस्य नाहीत.':'अभी तक कोई ऐप उपयोगकर्ता सदस्य नहीं हैं।','नाव / ईमेल':'नाम / ईमेल','भूमिका':'भूमिका','प्रवेश':'एक्सेस','प्रशासक भूमिका':'प्रशासक भूमिका','प्रवेश नियंत्रण':'एक्सेस नियंत्रण','नाव उपलब्ध नाही':'नाम उपलब्ध नहीं','प्रशासक':'प्रशासक','सदस्य':'सदस्य','निष्क्रिय':'निष्क्रिय','आपले खाते':'आपका खाता','प्रवेश बंद करा':'एक्सेस बंद करें','प्रवेश सुरू करा':'एक्सेस शुरू करें','प्रलंबित Admin मंजुरी':'लंबित Admin अनुमोदन','कारण:':'कारण:','मंजूर करा':'स्वीकृत करें','नाकारा':'अस्वीकार करें','दुसऱ्या सक्रिय Admin ची मंजुरी आवश्यक आहे.':'दूसरे सक्रिय Admin की मंजूरी आवश्यक है।','सभासद माहिती लोड होत आहे…':'सदस्य जानकारी लोड हो रही है…','मासिक नोंदी व अहवाल':'मासिक रिकॉर्ड और रिपोर्ट','नियमित मंडळ':'नियमित मंडल','सध्या कोणतेही भजन किंवा कीर्तन ट्रॅक नाही.':'फिलहाल कोई भजन या कीर्तन ट्रैक नहीं है।','प्लेलिस्टमध्ये जोडा':'प्लेलिस्ट में जोड़ें','प्रलंबित खर्च मंजुरी':'लंबित व्यय अनुमोदन',
  },
  hi: {
    'डॅशबोर्ड':'डैशबोर्ड',
    'जमा व्यवस्थापन':'आय प्रबंधन',
    'खर्च व्यवस्थापन':'व्यय प्रबंधन',
    'कार्यक्रम व उत्सव':'कार्यक्रम और उत्सव',
    'सभासद व्यवस्थापन':'सदस्य प्रबंधन',
    'आर्थिक अहवाल':'वित्तीय रिपोर्ट',
    'मासिक नोंदी व अहवाल':'मासिक रिकॉर्ड और रिपोर्ट',
    'सेटिंग्ज':'सेटिंग्स',
    'माझा PIN':'मेरा PIN',
    'माझा सुरक्षा PIN':'मेरा सुरक्षा PIN',
    'मेनू':'मेन्यू',
    'संगीत':'संगीत',
    'भजन संग्रह':'भजन संग्रह',
    'डॅशबोर्डवर परत जा':'डैशबोर्ड पर वापस जाएँ',
    'प्रवेश प्रतिबंधित':'प्रवेश प्रतिबंधित',
    'प्रवेश तपासत आहे…':'प्रवेश जाँचा जा रहा है…',
    'पृष्ठ लोड होत आहे…':'पृष्ठ लोड हो रहा है…',
    'पृष्ठ सापडले नाही':'पृष्ठ नहीं मिला',
    'श्री सुंदरकांड मंडळ':'श्री सुंदरकांड मंडल',
    'भक्ती, सेवा आणि पारदर्शक व्यवस्थापन':'भक्ति, सेवा और पारदर्शी प्रबंधन',
    'हिशोब व्यवस्थापन':'लेखा प्रबंधन',
    'मंडळ व अहवाल सेटिंग्ज':'मंडल और रिपोर्ट सेटिंग्स',
    'मंडळाचे नाव':'मंडल का नाम',
    'नोंदणी क्रमांक':'पंजीकरण क्रमांक',
    'पत्ता / ठिकाण':'पता / स्थान',
    'डीफॉल्ट पेमेंट मोड':'डिफ़ॉल्ट भुगतान माध्यम',
    'डीफॉल्ट खाते प्रकार':'डिफ़ॉल्ट खाता प्रकार',
    'अहवाल व Export पर्याय':'रिपोर्ट और Export विकल्प',
    'सेटिंग्ज जतन करा':'सेटिंग्स सहेजें',
    'डीफॉल्ट पुनर्संचयित करा':'डिफ़ॉल्ट पुनर्स्थापित करें',
    'भाषा':'भाषा',
    'अॅपची भाषा':'ऐप की भाषा',
    'मराठी':'मराठी',
    'हिंदी':'हिंदी',
    'इंग्रजी':'अंग्रेज़ी',
    'भाषा निवडा':'भाषा चुनें',
    'भाषा बदलल्यावर अॅपमधील मजकूर लगेच बदलेल.':'भाषा बदलने पर ऐप का टेक्स्ट तुरंत बदल जाएगा।',
    'भाषा जतन झाली.':'भाषा सहेजी गई।',
    'भाषा जतन करता आली नाही.':'भाषा सहेजी नहीं जा सकी।',
    'सेटिंग्ज लोड होत आहेत…':'सेटिंग्स लोड हो रही हैं…',
    'ही सेटिंग्ज फक्त प्रशासक बदलू शकतात. आपण सध्याची माहिती पाहू शकता.':'यह सेटिंग केवल प्रशासक बदल सकते हैं। आप वर्तमान जानकारी देख सकते हैं।',
    'मंडळ सेटिंग्ज Supabase मध्ये जतन केल्या गेल्या.':'मंडल सेटिंग्स Supabase में सहेजी गईं।',
    'सेटिंग्ज लोड करता आल्या नाहीत.':'सेटिंग्स लोड नहीं हो सकीं।',
    'सेटिंग्ज जतन करता आल्या नाहीत.':'सेटिंग्स सहेजी नहीं जा सकीं।',
    'रोख (CASH)':'नकद (CASH)',
    'बँक (BANK)':'बैंक (BANK)',
    'नियमित मंडळ (REGULAR)':'नियमित मंडल (REGULAR)',
    'कार्यक्रम (PROGRAM)':'कार्यक्रम (PROGRAM)',
    'साइन आउट':'साइन आउट',
    'Sign out':'साइन आउट',
    'Admin Data Management':'प्रशासक डेटा प्रबंधन',
    'Cloud Backup व इतिहास':'Cloud Backup और इतिहास',
    'प्रलंबित खर्च मंजुरी':'Pending Expense Approval',
    'चालू महिना':'वर्तमान माह',
    'सर्वकालीन':'सभी समय',
    'नियमित मंडळ हिशोब':'नियमित मंडल लेखा',
    'कार्यक्रम विभाग':'कार्यक्रम विभाग',
    'आगामी कार्यक्रम':'आगामी कार्यक्रम',
    'सध्या आगामी कार्यक्रम उपलब्ध नाहीत.':'फिलहाल कोई आगामी कार्यक्रम उपलब्ध नहीं है।',
    'पुन्हा प्रयत्न करा':'पुनः प्रयास करें',
    'मंजुरी स्थिती':'अनुमोदन स्थिति',
    'मंजूर / सक्रिय':'स्वीकृत / सक्रिय',
    'नामंजूर':'अस्वीकृत',
    'प्रलंबित':'लंबित',
    'फक्त मंजूर व रद्द न केलेले व्यवहार आर्थिक एकूण रकमेत समाविष्ट आहेत.':'केवल स्वीकृत और रद्द न किए गए लेन-देन वित्तीय कुल में शामिल हैं।',
    'सर्व पहा':'सभी देखें',
    'कार्यक्रम उपलब्ध नाहीत.':'कोई कार्यक्रम उपलब्ध नहीं है।',
    'अलीकडील व्यवहार':'हाल के लेन-देन',
    'अहवाल पहा':'रिपोर्ट देखें',
    'व्यवहार उपलब्ध नाहीत.':'कोई लेन-देन उपलब्ध नहीं है।',
    'तारीख':'तारीख',
    'प्रकार':'प्रकार',
    'वर्णन':'विवरण',
    'रक्कम':'राशि',
    'स्थिती':'स्थिति',
    'जमा':'आय',
    'खर्च':'व्यय',
    'रद्द':'रद्द',
    'सक्रिय':'सक्रिय',
    'मासिक व ऐतिहासिक अहवाल':'मासिक और ऐतिहासिक रिपोर्ट',
    'Excel डाउनलोड':'Excel डाउनलोड करें',
    'PDF डाउनलोड':'PDF डाउनलोड करें',
    'वर्ष':'वर्ष',
    'महिना':'महीना',
    'नियमित मंडळ':'नियमित मंडल',
    'कार्यक्रम':'कार्यक्रम',
    'व्यवहार प्रकार':'लेन-देन का प्रकार',
    'सर्व':'सभी',
    'रद्द व्यवहार दाखवा':'रद्द लेन-देन दिखाएँ',
    'या महिन्यात नोंदी नाहीत.':'इस महीने कोई रिकॉर्ड नहीं है।',
    'भजन, आरती, स्तोत्र आणि सुंदरकांड वाचनासाठी मंडळाचा डिजिटल संग्रह.':'भजन, आरती, स्तोत्र और सुंदरकांड पाठ के लिए मंडल का डिजिटल संग्रह।',
    'नवीन भजन / फाइल जोडा':'नया भजन / फ़ाइल जोड़ें',
    'भजन, आरती व स्तोत्र दस्तऐवज':'भजन, आरती और स्तोत्र दस्तावेज़',
    'सर्व भाषा':'सभी भाषाएँ',
    'सर्व वर्ग':'सभी श्रेणियाँ',
    'सध्या प्रकाशित दस्तऐवज उपलब्ध नाहीत.':'वर्तमान में कोई प्रकाशित दस्तावेज़ उपलब्ध नहीं है।',
    'डाउनलोड':'डाउनलोड',
    'पूर्ण दस्तऐवज डाउनलोड करा':'पूरा दस्तावेज़ डाउनलोड करें',
    'शीर्षक *':'शीर्षक *',
    'पहिली ओळ *':'पहली पंक्ति *',
    'वर्ग':'श्रेणी',
    'सुरक्षितपणे अपलोड करा':'सुरक्षित रूप से अपलोड करें',
    'भजन, सुंदरकांड आणि कीर्तन प्लेलिस्ट. YouTube privacy-enhanced प्लेअर.':'भजन, सुंदरकांड और कीर्तन प्लेलिस्ट। YouTube privacy-enhanced प्लेयर।',
    'YouTube ट्रॅक जोडा':'YouTube ट्रैक जोड़ें',
    'YouTube वर उघडा':'YouTube पर खोलें',
    'शीर्षक':'शीर्षक',
    'रद्द करा':'रद्द करें',
    'जोडत आहे…':'जोड़ा जा रहा है…',
    'जमा नोंद जोडा':'आय रिकॉर्ड जोड़ें',
    'खर्च नोंद सादर करा':'व्यय रिकॉर्ड जमा करें',
    'पेमेंट मोड':'भुगतान माध्यम',
    'खाते प्रकार':'खाता प्रकार',
    'देणेकर्ता / दाते':'दाता / योगदानकर्ता',
    'संकेत क्रमांक':'संदर्भ क्रमांक',
    'टीप':'टिप्पणी',
    'जतन होत आहे…':'सहेजा जा रहा है…',
    'अपडेट करा':'अपडेट करें',
    'जमा नोंद जतन झाली':'आय रिकॉर्ड सहेजा गया',
    'WhatsApp / SMS पावती पाठवा':'WhatsApp / SMS रसीद भेजें',
    'Vendor / Payee':'विक्रेता / भुगतान प्राप्तकर्ता',
    'Bill / Voucher No':'बिल / वाउचर नंबर',
    'Supporting Document Ref':'सहायक दस्तावेज़ संदर्भ',
    'प्रशासकाने नोंदविलेला खर्च आपोआप मंजूर होईल. सदस्याने सादर केलेला खर्च मंजुरीसाठी प्रलंबित राहील.':'प्रशासक द्वारा दर्ज किया गया व्यय स्वतः स्वीकृत होगा। सदस्य द्वारा जमा किया गया व्यय अनुमोदन के लिए लंबित रहेगा।',
    'पाठ बुकिंग':'पाठ बुकिंग',
    'शनिवारच्या उपलब्ध वेळा आणि बुकिंग विनंत्या':'शनिवार के उपलब्ध समय और बुकिंग अनुरोध',
    'माहिती रिफ्रेश करा':'जानकारी रीफ़्रेश करें',
    'कॅलेंडर लोड होत आहे…':'कैलेंडर लोड हो रहा है…',
    'शनिवारची नवीन वेळ उपलब्ध करा':'शनिवार का नया समय उपलब्ध करें',
    'सुरुवात':'शुरुआत',
    'समाप्ती':'समाप्ति',
    'वेळ जोडा':'समय जोड़ें',
    'उपलब्ध':'उपलब्ध',
    'बुक्ड':'बुक किया गया',
    'कुटुंबाचे नाव':'परिवार का नाम',
    'मोबाईल क्रमांक':'मोबाइल नंबर',
    'संपूर्ण पत्ता':'पूरा पता',
    'विशेष सूचना (ऐच्छिक)':'विशेष निर्देश (वैकल्पिक)',
    'बुकिंग विनंती पाठवा':'बुकिंग अनुरोध भेजें',
    'बुकिंग विनंत्या':'बुकिंग अनुरोध',
    'माझ्या बुकिंग विनंत्या':'मेरे बुकिंग अनुरोध',
    'सध्या कोणतीही बुकिंग विनंती नाही.':'वर्तमान में कोई बुकिंग अनुरोध नहीं है।',
    'मंजूर करा':'Approve',
    'नामंजूर करा':'अस्वीकृत करें',
    'बुकिंग रद्द करा':'बुकिंग रद्द करें',
    'कार्यक्रम व उत्सव यादी':'Programs & Events List',
    'रिफ्रेश':'Refresh',
    'नवीन कार्यक्रम जोडा':'Add New Program',
    'सुरू असलेले कार्यक्रम':'Ongoing Programs',
    'बंद झालेले कार्यक्रम':'Closed Programs',
    'कार्यक्रम व व्यवहार लोड होत आहेत…':'Loading programs and transactions…',
    'फोल्डर बंद करा':'Close Folder',
    'फोल्डर उघडा':'Open Folder',
    'कार्यक्रमाचे नाव':'Program Name',
    'तपशील / वर्णन (ऐच्छिक)':'Details / Description (Optional)',
    'कार्यक्रमाची स्थिती':'Program Status',
    'पूर्ण':'Completed',
    'चालू':'Ongoing',
    'नियोजित':'Planned',
    'हटवा':'Delete',
    'तपशील व व्यवहार पहा':'View Details & Transactions',
    'इतिहास व व्यवहार पहा':'View History & Transactions',
    'बंद (अंतिम)':'Closed (Final)',
    'एकूण जमा':'Total Income',
    'एकूण खर्च':'Total Expense',
    'शिल्लक':'Balance',
    'नवीन सभासद जोडा':'Add New Member',
    'एकूण सभासद':'Total Members',
    'सक्रिय सभासद':'Active Members',
    'निष्क्रिय सभासद':'Inactive Members',
    'अॅप प्रवेशासाठी सदस्य आमंत्रित करा':'Invite a Member to App Access',
    'ही सुविधा login access देते; वरील सभासद निर्देशिका ही स्वतंत्र नोंदवही आहे.':'This feature grants login access; the member directory above is a separate register.',
    'Invitation तयार करा':'Create Invitation',
    'लिंक कॉपी':'Copy Link',
    'ईमेल':'Email',
    'वैधता':'Validity',
    'क्रिया':'Actions',
    'स्वीकारले':'Accepted',
    'अॅप वापरकर्ता प्रवेश नियंत्रण':'App User Access Control',
    'येथील सदस्य हे प्रत्यक्ष sign-in करू शकणारे खातेधारक आहेत; सभासद निर्देशिका स्वतंत्र आहे.':'These are account holders who can sign in; the member directory is separate.',
    'प्रारंभिक सह-Admin नियुक्ती थेट; त्यानंतर प्रत्येक भूमिका बदलासाठी दुसऱ्या Admin ची मंजुरी आवश्यक.':'The initial Co-Admin appointment is direct; later role changes require approval from another Admin.',
    'अद्याप कोणतेही अॅप वापरकर्ता सदस्य नाहीत.':'There are no app user members yet.',
    'नाव / ईमेल':'Name / Email',
    'भूमिका':'Role',
    'प्रवेश':'Access',
    'प्रशासक भूमिका':'Administrator Role',
    'प्रवेश नियंत्रण':'Access Control',
    'नाव उपलब्ध नाही':'Name unavailable',
    'प्रशासक':'Administrator',
    'सदस्य':'Member',
    'निष्क्रिय':'Inactive',
    'आपले खाते':'Your Account',
    'प्रवेश बंद करा':'Disable Access',
    'प्रवेश सुरू करा':'Enable Access',
    'प्रलंबित Admin मंजुरी':'Pending Admin Approval',
    'कारण:':'Reason:',
    'नाकारा':'Reject',
    'दुसऱ्या सक्रिय Admin ची मंजुरी आवश्यक आहे.':'Approval from another active Admin is required.',
    'सभासद माहिती लोड होत आहे…':'Loading member information…',
    'सध्या कोणतेही भजन किंवा कीर्तन ट्रॅक नाही.':'There are currently no bhajan or kirtan tracks.',
    'प्लेलिस्टमध्ये जोडा':'Add to Playlist'
  },
  en: {
    'डॅशबोर्ड':'Dashboard',
    'जमा व्यवस्थापन':'Income Management',
    'खर्च व्यवस्थापन':'Expense Management',
    'कार्यक्रम व उत्सव':'Programs & Events',
    'सभासद व्यवस्थापन':'Member Management',
    'आर्थिक अहवाल':'Financial Reports',
    'मासिक नोंदी व अहवाल':'Monthly Records & Reports',
    'सेटिंग्ज':'Settings',
    'माझा PIN':'My PIN',
    'माझा सुरक्षा PIN':'My Security PIN',
    'मेनू':'Menu',
    'संगीत':'Music',
    'भजन संग्रह':'Bhajan Collection',
    'डॅशबोर्डवर परत जा':'Return to Dashboard',
    'प्रवेश प्रतिबंधित':'Access Restricted',
    'प्रवेश तपासत आहे…':'Checking access…',
    'पृष्ठ लोड होत आहे…':'Loading page…',
    'पृष्ठ सापडले नाही':'Page not found',
    'श्री सुंदरकांड मंडळ':'Shri Sundarkand Mandal',
    'भक्ती, सेवा आणि पारदर्शक व्यवस्थापन':'Devotion, Service & Transparent Management',
    'हिशोब व्यवस्थापन':'Accounts Management',
    'मंडळ व अहवाल सेटिंग्ज':'Mandal & Report Settings',
    'मंडळाचे नाव':'Mandal Name',
    'नोंदणी क्रमांक':'Registration Number',
    'पत्ता / ठिकाण':'Address / Location',
    'डीफॉल्ट पेमेंट मोड':'Default Payment Mode',
    'डीफॉल्ट खाते प्रकार':'Default Account Type',
    'अहवाल व Export पर्याय':'Report & Export Options',
    'सेटिंग्ज जतन करा':'Save Settings',
    'डीफॉल्ट पुनर्संचयित करा':'Restore Defaults',
    'भाषा':'Language',
    'अॅपची भाषा':'App Language',
    'मराठी':'Marathi',
    'हिंदी':'Hindi',
    'इंग्रजी':'English',
    'भाषा निवडा':'Select Language',
    'भाषा बदलल्यावर अॅपमधील मजकूर लगेच बदलेल.':'Changing the language updates app text instantly.',
    'भाषा जतन झाली.':'Language saved.',
    'भाषा जतन करता आली नाही.':'Could not save language.',
    'सेटिंग्ज लोड होत आहेत…':'Loading settings…',
    'ही सेटिंग्ज फक्त प्रशासक बदलू शकतात. आपण सध्याची माहिती पाहू शकता.':'Only administrators can change these settings. You can view the current information.',
    'मंडळ सेटिंग्ज Supabase मध्ये जतन केल्या गेल्या.':'Mandal settings saved to Supabase.',
    'सेटिंग्ज लोड करता आल्या नाहीत.':'Could not load settings.',
    'सेटिंग्ज जतन करता आल्या नाहीत.':'Could not save settings.',
    'रोख (CASH)':'Cash (CASH)',
    'बँक (BANK)':'Bank (BANK)',
    'नियमित मंडळ (REGULAR)':'Regular Mandal (REGULAR)',
    'कार्यक्रम (PROGRAM)':'Program (PROGRAM)',
    'Sign out':'Sign out',
    'Admin Data Management':'Admin Data Management',
    'Cloud Backup व इतिहास':'Cloud Backup & History',
    'प्रलंबित खर्च मंजुरी':'Pending Expense Approval',
    'चालू महिना':'Current Month',
    'सर्वकालीन':'All Time',
    'नियमित मंडळ हिशोब':'Regular Mandal Accounts',
    'कार्यक्रम विभाग':'Program Section',
    'आगामी कार्यक्रम':'Upcoming Events',
    'सध्या आगामी कार्यक्रम उपलब्ध नाहीत.':'No upcoming events are currently available.',
    'पुन्हा प्रयत्न करा':'Try Again',
    'मंजुरी स्थिती':'Approval Status',
    'मंजूर / सक्रिय':'Approved / Active',
    'नामंजूर':'Rejected',
    'प्रलंबित':'Pending',
    'फक्त मंजूर व रद्द न केलेले व्यवहार आर्थिक एकूण रकमेत समाविष्ट आहेत.':'Only approved and non-cancelled transactions are included in financial totals.',
    'सर्व पहा':'View All',
    'कार्यक्रम उपलब्ध नाहीत.':'No programs available.',
    'अलीकडील व्यवहार':'Recent Transactions',
    'अहवाल पहा':'View Reports',
    'व्यवहार उपलब्ध नाहीत.':'No transactions available.',
    'तारीख':'Date',
    'प्रकार':'Type',
    'वर्णन':'Description',
    'रक्कम':'Amount',
    'स्थिती':'Status',
    'जमा':'Income',
    'खर्च':'Expense',
    'रद्द':'Cancelled',
    'सक्रिय':'Active',
    'मासिक व ऐतिहासिक अहवाल':'Monthly & Historical Reports',
    'Excel डाउनलोड':'Download Excel',
    'PDF डाउनलोड':'Download PDF',
    'वर्ष':'Year',
    'महिना':'Month',
    'नियमित मंडळ':'Regular Mandal',
    'कार्यक्रम':'Program',
    'व्यवहार प्रकार':'Transaction Type',
    'सर्व':'All',
    'रद्द व्यवहार दाखवा':'Show Cancelled Transactions',
    'या महिन्यात नोंदी नाहीत.':'No records for this month.',
    'भजन, आरती, स्तोत्र आणि सुंदरकांड वाचनासाठी मंडळाचा डिजिटल संग्रह.':'Digital collection of bhajans, aartis, stotras and Sundarkand reading.',
    'नवीन भजन / फाइल जोडा':'Add Bhajan / File',
    'भजन, आरती व स्तोत्र दस्तऐवज':'Bhajan, Aarti & Stotra Documents',
    'सर्व भाषा':'All Languages',
    'सर्व वर्ग':'All Categories',
    'सध्या प्रकाशित दस्तऐवज उपलब्ध नाहीत.':'No published documents are currently available.',
    'डाउनलोड':'Download',
    'पूर्ण दस्तऐवज डाउनलोड करा':'Download Full Document',
    'शीर्षक *':'Title *',
    'पहिली ओळ *':'First Line *',
    'वर्ग':'Category',
    'सुरक्षितपणे अपलोड करा':'Upload Securely',
    'भजन, सुंदरकांड आणि कीर्तन प्लेलिस्ट. YouTube privacy-enhanced प्लेअर.':'Bhajan, Sundarkand and Kirtan playlists with a YouTube privacy-enhanced player.',
    'YouTube ट्रॅक जोडा':'Add YouTube Track',
    'YouTube वर उघडा':'Open on YouTube',
    'शीर्षक':'Title',
    'रद्द करा':'Cancel',
    'जोडत आहे…':'Adding…',
    'जमा नोंद जोडा':'Add Income Entry',
    'खर्च नोंद सादर करा':'Submit Expense Entry',
    'पेमेंट मोड':'Payment Mode',
    'खाते प्रकार':'Account Type',
    'देणेकर्ता / दाते':'Donor / Contributor',
    'संकेत क्रमांक':'Reference Number',
    'टीप':'Note',
    'जतन होत आहे…':'Saving…',
    'अपडेट करा':'Update',
    'जमा नोंद जतन झाली':'Income entry saved',
    'WhatsApp / SMS पावती पाठवा':'Send WhatsApp / SMS Receipt',
    'Vendor / Payee':'Vendor / Payee',
    'Bill / Voucher No':'Bill / Voucher No',
    'Supporting Document Ref':'Supporting Document Ref',
    'प्रशासकाने नोंदविलेला खर्च आपोआप मंजूर होईल. सदस्याने सादर केलेला खर्च मंजुरीसाठी प्रलंबित राहील.':'Expenses entered by an administrator are approved automatically. Member-submitted expenses remain pending approval.',
    'पाठ बुकिंग':'Path Booking',
    'शनिवारच्या उपलब्ध वेळा आणि बुकिंग विनंत्या':'Available Saturday slots and booking requests',
    'माहिती रिफ्रेश करा':'Refresh Information',
    'कॅलेंडर लोड होत आहे…':'Loading calendar…',
    'शनिवारची नवीन वेळ उपलब्ध करा':'Make a New Saturday Slot Available',
    'सुरुवात':'Start',
    'समाप्ती':'End',
    'वेळ जोडा':'Add Slot',
    'उपलब्ध':'Available',
    'बुक्ड':'Booked',
    'कुटुंबाचे नाव':'Family Name',
    'मोबाईल क्रमांक':'Mobile Number',
    'संपूर्ण पत्ता':'Full Address',
    'विशेष सूचना (ऐच्छिक)':'Special Instructions (Optional)',
    'बुकिंग विनंती पाठवा':'Send Booking Request',
    'बुकिंग विनंत्या':'Booking Requests',
    'माझ्या बुकिंग विनंत्या':'My Booking Requests',
    'सध्या कोणतीही बुकिंग विनंती नाही.':'There are currently no booking requests.',
    'मंजूर करा':'Approve',
    'नामंजूर करा':'Reject',
    'बुकिंग रद्द करा':'Cancel Booking'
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
    const {data:{subscription}} = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT' || !session) setLanguageState('mr');
      else if (event === 'SIGNED_IN' || event === 'USER_UPDATED' || event === 'TOKEN_REFRESHED') {
        const saved = session.user.user_metadata?.preferred_language;
        setLanguageState(saved === 'mr' || saved === 'hi' || saved === 'en' ? saved : 'mr');
      }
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
