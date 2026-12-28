import type { PhraseEntry } from './i18n';

/**
 * Extended Marathi -> Hindi / English dictionary covering all pages, forms,
 * modals, settings, reports, bookings, calendars, members, backup, and auth messages.
 */
export const EXTRA_PHRASE_TRANSLATIONS: Record<string, PhraseEntry> = {
  // Transactions / Income / Expenses / Forms / Receipts
  'नियमित मंडळ आणि कार्यक्रम खाती पूर्णपणे स्वतंत्र ठेवली आहेत. या टॅबमध्ये फक्त': {
    hi: 'नियमित मंडल और कार्यक्रम खाते पूरी तरह अलग रखे गए हैं। इस टैब में केवल',
    en: 'Regular Mandal and Program accounts are kept completely separate. This tab shows only',
  },
  'व्यवहार दिसतात; कार्यक्रमांचे जमा-खर्च व्यवहार फक्त': {
    hi: 'लेनदेन दिखते हैं; कार्यक्रमों के आय-व्यय लेनदेन केवल',
    en: 'transactions; program income/expense transactions are recorded and viewed only in the',
  },
  'टॅबमध्ये नोंदवले व पाहिले जातात.': {
    hi: 'टैब में दर्ज और देखे जाते हैं।',
    en: 'tab.',
  },
  'फक्त नियमित मंडळ खात्यातील जमा व्यवहार व अधिकृत पावती शेअरिंग': {
    hi: 'केवल नियमित मंडल खाते के आय लेनदेन और आधिकारिक रसीद शेयरिंग',
    en: 'Regular Mandal account income transactions and official receipt sharing only',
  },
  'नियमित मंडळ खर्चाची नोंद सादर करा.': {
    hi: 'नियमित मंडल व्यय की प्रविष्टि जमा करें।',
    en: 'Submit a regular Mandal expense entry.',
  },
  'फक्त नियमित मंडळ खात्यातील खर्च व्यवहार व प्रलंबित मंजुरी': {
    hi: 'केवल नियमित मंडल खाते के व्यय लेनदेन और लंबित स्वीकृतियाँ',
    en: 'Regular Mandal account expense transactions and pending approvals only',
  },
  'नोंदवलेल्या सर्व जमा व्यवहारांची यादी व शोध': {
    hi: 'दर्ज किए गए सभी आय लेनदेन की सूची और खोज',
    en: 'List and search all recorded income transactions',
  },
  'जमा नोंद करण्याचा अधिकार फक्त प्रशासकाला आहे. आपण जमा नोंदी पाहू शकता.': {
    hi: 'आय दर्ज करने का अधिकार केवल प्रशासक को है। आप आय प्रविष्टियाँ देख सकते हैं।',
    en: 'Only Admins can record income entries. You can view existing records.',
  },
  'नियमित किंवा कार्यक्रम खर्चाची नोंद सादर करा.': {
    hi: 'नियमित या कार्यक्रम व्यय की प्रविष्टि जमा करें।',
    en: 'Submit a regular or program expense entry.',
  },
  'खर्च व्यवहारांची यादी व प्रलंबित मंजुरी पहा.': {
    hi: 'व्यय लेनदेन की सूची और लंबित स्वीकृतियाँ देखें।',
    en: 'View expense transactions and pending approvals.',
  },
  'नियमित मंडळ (कार्यक्रम जमा व्यवहार फक्त कार्यक्रम व्यवस्थापन टॅबमध्ये नोंदवले जातात.)': {
    hi: 'नियमित मंडल (कार्यक्रम आय लेनदेन केवल कार्यक्रम प्रबंधन टैब में दर्ज किए जाते हैं।)',
    en: 'Regular Mandal (program income is recorded only under Programs & Booking.)',
  },
  'नियमित मंडळ (कार्यक्रम खर्च व्यवहार फक्त कार्यक्रम व्यवस्थापन टॅबमध्ये नोंदवले जातात.)': {
    hi: 'नियमित मंडल (कार्यक्रम व्यय लेनदेन केवल कार्यक्रम प्रबंधन टैब में दर्ज किए जाते हैं।)',
    en: 'Regular Mandal (program expenses are recorded only under Programs & Booking.)',
  },
  'खर्च नोंद मंजुरीसाठी सादर झाली (प्रलंबित). प्रशासकाच्या मंजुरीनंतर अधिकृत पावती WhatsApp / SMS द्वारे शेअर करता येईल.': {
    hi: 'व्यय प्रविष्टि स्वीकृति हेतु जमा की गई (लंबित)। प्रशासक की स्वीकृति के बाद आधिकारिक रसीद WhatsApp / SMS से शेयर की जा सकेगी।',
    en: 'Expense submitted for approval (Pending). After Admin approval, the official receipt can be shared via WhatsApp / SMS.',
  },
  'प्रशासकाने नोंदविलेला खर्च आपोआप मंजूर होईल. सदस्याने सादर केलेला खर्च मंजुरीसाठी प्रलंबित राहील.': {
    hi: 'प्रशासक द्वारा दर्ज व्यय स्वतः स्वीकृत होगा। सदस्य द्वारा जमा व्यय स्वीकृति हेतु लंबित रहेगा।',
    en: 'Expenses recorded by Admin are auto-approved. Member-submitted expenses stay pending for approval.',
  },
  'व्यक्तीचे नाव': { hi: 'व्यक्ति का नाम', en: 'Person Name' },
  'प्राप्तकर्त्याचे नाव': { hi: 'प्राप्तकर्ता का नाम', en: 'Recipient Name' },
  'प्राप्तकर्ता मोबाईल क्रमांक (आवश्यक)': {
    hi: 'प्राप्तकर्ता मोबाइल नंबर (आवश्यक)',
    en: 'Recipient Mobile Number (Required)',
  },
  'WhatsApp किंवा SMS साठी वैध मोबाईल क्रमांक आवश्यक आहे.': {
    hi: 'WhatsApp या SMS के लिए वैध मोबाइल नंबर आवश्यक है।',
    en: 'A valid mobile number is required for WhatsApp or SMS.',
  },
  'प्राप्तकर्त्याचा ईमेल पत्ता (ऐच्छिक)': {
    hi: 'प्राप्तकर्ता का ईमेल पता (वैकल्पिक)',
    en: 'Recipient Email Address (Optional)',
  },
  'कृपया वैध ईमेल पत्ता टाका.': { hi: 'कृपया वैध ईमेल पता दर्ज करें।', en: 'Please enter a valid email address.' },
  'पावती पूर्वदृश्य (Message Preview)': {
    hi: 'रसीद पूर्वावलोकन (Message Preview)',
    en: 'Receipt Message Preview',
  },
  'WhatsApp वर पाठवा': { hi: 'WhatsApp पर भेजें', en: 'Send on WhatsApp' },
  'SMS / Text ॲप': { hi: 'SMS / टेक्स्ट ऐप', en: 'SMS / Text App' },
  'Email ॲप': { hi: 'ईमेल ऐप', en: 'Email App' },
  'इतर ॲप (Share)': { hi: 'अन्य ऐप (Share)', en: 'Other App (Share)' },
  'उदा. 9876543210 किंवा +919876543210': {
    hi: 'उदा. 9876543210 या +919876543210',
    en: 'e.g. 9876543210 or +919876543210',
  },
  'उदा. member@example.com': { hi: 'उदा. member@example.com', en: 'e.g. member@example.com' },
  'कोणत्याही जमा नोंदी आढळल्या नाहीत.': {
    hi: 'कोई आय प्रविष्टि नहीं मिली।',
    en: 'No income entries found.',
  },
  'कोणत्याही खर्च नोंदी आढळल्या नाहीत.': {
    hi: 'कोई व्यय प्रविष्टि नहीं मिली।',
    en: 'No expense entries found.',
  },
  'जमा नोंद संपादित करा': { hi: 'आय प्रविष्टि संपादित करें', en: 'Edit Income Entry' },
  'खर्च नोंद संपादित करा': { hi: 'व्यय प्रविष्टि संपादित करें', en: 'Edit Expense Entry' },
  'रद्दीकरणाचे कारण आवश्यक आहे.': { hi: 'रद्द करने का कारण आवश्यक है।', en: 'Cancellation reason is required.' },
  'कृपया तारीख निवडा.': { hi: 'कृपया तारीख चुनें।', en: 'Please select a date.' },
  'कृपया वर्ग निवडा.': { hi: 'कृपया श्रेणी चुनें।', en: 'Please select a category.' },
  'वर्णन आवश्यक आहे.': { hi: 'विवरण आवश्यक है।', en: 'Description is required.' },
  'रक्कम शून्य किंवा नकारात्मक असू शकत नाही.': {
    hi: 'राशि शून्य या ऋणात्मक नहीं हो सकती।',
    en: 'Amount cannot be zero or negative.',
  },
  'कार्यक्रम निवडा.': { hi: 'कार्यक्रम चुनें।', en: 'Please select a program.' },
  'कार्यक्रम —': { hi: 'कार्यक्रम —', en: 'Program —' },
  'निवडलेला कार्यक्रम': { hi: 'चयनित कार्यक्रम', en: 'Selected Program' },
  'कृपया मोबाईल क्रमांक प्रविष्ट करा.': { hi: 'कृपया मोबाइल नंबर दर्ज करें।', en: 'Please enter mobile number.' },
  'कृपया वैध मोबाईल क्रमांक प्रविष्ट करा.': {
    hi: 'कृपया वैध मोबाइल नंबर दर्ज करें।',
    en: 'Please enter a valid mobile number.',
  },
  'स्थिती: मंजूर (APPROVED)': { hi: 'स्थिति: स्वीकृत (APPROVED)', en: 'Status: Approved (APPROVED)' },
  'जमा पावती': { hi: 'आय रसीद', en: 'Income Receipt' },
  'खर्च पावती': { hi: 'व्यय वाउचर', en: 'Expense Voucher' },
  'जमा पावती पाठवा (WhatsApp / SMS)': {
    hi: 'आय रसीद भेजें (WhatsApp / SMS)',
    en: 'Share Income Receipt (WhatsApp / SMS)',
  },
  'खर्च पावती पाठवा (WhatsApp / SMS)': {
    hi: 'व्यय रसीद भेजें (WhatsApp / SMS)',
    en: 'Share Expense Receipt (WhatsApp / SMS)',
  },
  'एकूण व्यवहार': { hi: 'कुल लेनदेन', en: 'Total Transactions' },
  'प्रलंबित खर्च': { hi: 'लंबित व्यय', en: 'Pending Expenses' },
  'नामंजूर खर्च': { hi: 'अस्वीकृत व्यय', en: 'Rejected Expenses' },
  'देणगीदार / विक्रेता': { hi: 'दाता / विक्रेता', en: 'Donor / Vendor' },
  'मंजुरी स्थिती': { hi: 'स्वीकृति स्थिति', en: 'Approval Status' },
  'विक्रेता / लाभार्थी': { hi: 'विक्रेता / लाभार्थी', en: 'Vendor / Beneficiary' },

  // Programs & Important Events & Path Booking
  'कार्यक्रम, पंचांग दिनदर्शिका व पाठ बुकिंग विभाग': {
    hi: 'कार्यक्रम, पंचांग कैलेंडर और पाठ बुकिंग विभाग',
    en: 'Programs, Panchang Calendar & Path Booking Sections',
  },
  'येथे जोडलेले कार्यक्रम Dashboard, मुख्य मराठी पंचांग दिनदर्शिका व बुकिंग कॅलेंडरमध्ये आपोआप समक्रमित होतात.': {
    hi: 'यहाँ जोड़े गए कार्यक्रम डैशबोर्ड, पंचांग कैलेंडर और बुकिंग कैलेंडर में अपने आप सिंक हो जाते हैं।',
    en: 'Programs added here automatically sync with Dashboard, Panchang Calendar, and both booking calendars.',
  },
  'येथे जोडलेले / संपादित केलेले कार्यक्रम Dashboard आगामी कार्यक्रम, मुख्य मराठी पंचांग दिनदर्शिका आणि दोन्ही बुकिंग कॅलेंडरमध्ये आपोआप समक्रमित होतात.': {
    hi: 'यहाँ जोड़े / संपादित कार्यक्रम डैशबोर्ड आगामी कार्यक्रम, मुख्य पंचांग कैलेंडर और दोनों बुकिंग कैलेंडर में स्वतः सिंक होते हैं।',
    en: 'Programs added or edited here automatically sync to Dashboard Upcoming Events, Panchang Calendar, and both booking calendars.',
  },
  'येथे जोडलेले / संपादित केलेले कार्यक्रम': {
    hi: 'यहाँ जोड़े / संपादित किए गए कार्यक्रम',
    en: 'Programs added or edited here',
  },
  'मुख्य मराठी पंचांग दिनदर्शिका': {
    hi: 'मुख्य पंचांग कैलेंडर',
    en: 'Main Panchang Calendar',
  },
  'दोन्ही बुकिंग कॅलेंडर': { hi: 'दोनों बुकिंग कैलेंडर', en: 'both booking calendars' },
  'मध्ये आपोआप समक्रमित होतात.': { hi: 'में अपने आप सिंक होते हैं।', en: 'automatically.' },
  'महत्त्वाचे व आगामी कार्यक्रम (Single Source of Truth)': {
    hi: 'महत्वपूर्ण और आगामी कार्यक्रम (Single Source of Truth)',
    en: 'Important & Upcoming Programs (Single Source of Truth)',
  },
  'बंद झालेला कार्यक्रम पुन्हा नियोजित करता येत नाही.': {
    hi: 'बंद किए गए कार्यक्रम को पुनः निर्धारित नहीं किया जा सकता।',
    en: 'A closed program cannot be rescheduled.',
  },
  'बंद झालेला कार्यक्रम पुन्हा आगामी किंवा सुरू करता येत नाही.': {
    hi: 'बंद किए गए कार्यक्रम को फिर से आगामी या जारी नहीं किया जा सकता।',
    en: 'A closed program cannot be reopened or moved back to Upcoming/Ongoing.',
  },
  'बंद झालेल्या कार्यक्रमाची तारीख बदलून तो पुन्हा नियोजित (reschedule) करता येत नाही.': {
    hi: 'बंद कार्यक्रम की तारीख बदलकर उसे पुनः निर्धारित नहीं किया जा सकता।',
    en: 'A closed program cannot be rescheduled to a new date.',
  },
  'नियोजित परंतु अद्याप सुरू न झालेले कार्यक्रम व उत्सव.': {
    hi: 'निर्धारित लेकिन अभी शुरू न हुए कार्यक्रम और उत्सव।',
    en: 'Planned programs and festivals that have not started yet.',
  },
  'सध्या कोणताही आगामी कार्यक्रम नोंदवलेला नाही.': {
    hi: 'वर्तमान में कोई आगामी कार्यक्रम दर्ज नहीं है।',
    en: 'No upcoming program recorded yet.',
  },
  'सुरू असलेले कार्यक्रम': { hi: 'जारी कार्यक्रम', en: 'Ongoing Programs' },
  'सध्या प्रगतीपथावर असलेले कार्यक्रम व उत्सव.': {
    hi: 'वर्तमान में चल रहे कार्यक्रम और उत्सव।',
    en: 'Programs and festivals currently in progress.',
  },
  'सध्या कोणताही सुरू असलेला कार्यक्रम नाही.': {
    hi: 'वर्तमान में कोई जारी कार्यक्रम नहीं है।',
    en: 'No ongoing program right now.',
  },
  'पूर्ण झालेले किंवा बंद केलेले कार्यक्रम व त्यांचा संपूर्ण ऐतिहासिक हिशोब.': {
    hi: 'पूर्ण या बंद किए गए कार्यक्रम और उनका संपूर्ण ऐतिहासिक हिसाब।',
    en: 'Completed or closed programs with their full historical ledger.',
  },
  'सध्या कोणताही बंद झालेला कार्यक्रम नाही.': {
    hi: 'वर्तमान में कोई बंद कार्यक्रम नहीं है।',
    en: 'No closed programs yet.',
  },
  'उदा. श्री हनुमान जयंती महोत्सव': {
    hi: 'उदा. श्री हनुमान जयंती महोत्सव',
    en: 'e.g. Shri Hanuman Jayanti Festival',
  },
  'उदा. संध्याकाळी 6:00 वाजता': { hi: 'उदा. शाम 6:00 बजे', en: 'e.g. 6:00 PM' },
  'कार्यक्रमाबद्दल संक्षिप्त माहिती': { hi: 'कार्यक्रम का संक्षिप्त विवरण', en: 'Brief program summary' },
  'कार्यक्रमाचा उद्देश, प्रमुख उपक्रम आणि अपेक्षित माहिती थोडक्यात लिहा.': {
    hi: 'कार्यक्रम का उद्देश्य, प्रमुख गतिविधियाँ और अपेक्षित जानकारी संक्षेप में लिखें।',
    en: 'Briefly describe the purpose, key activities, and expected details.',
  },
  'कार्यक्रमाचे नाव (मराठी) *': { hi: 'कार्यक्रम का नाम (मराठी) *', en: 'Program Name (Marathi) *' },
  'शीर्षक (मराठी) *': { hi: 'शीर्षक (मराठी) *', en: 'Title (Marathi) *' },
  'Title (English, ऐच्छिक)': { hi: 'शीर्षक (English, वैकल्पिक)', en: 'Title (English, Optional)' },
  'सुरुवात तारीख *': { hi: 'आरंभ तिथि *', en: 'Start Date *' },
  'समाप्ती तारीख (बहुदिवसीय असल्यास)': {
    hi: 'समाप्ति तिथि (बहुदिवसीय हो तो)',
    en: 'End Date (if multi-day)',
  },
  'प्रकार (Category)': { hi: 'श्रेणी (Category)', en: 'Category' },
  'पुनरावृत्ती': { hi: 'पुनरावृत्ति', en: 'Recurrence' },
  'दृश्यमानता': { hi: 'दृश्यता', en: 'Visibility' },
  'सार्वजनिक (Public)': { hi: 'सार्वजनिक (Public)', en: 'Public' },
  'अंतर्गत (Internal)': { hi: 'आंतरिक (Internal)', en: 'Internal' },
  'तपशील / माहिती': { hi: 'विवरण / जानकारी', en: 'Details / Info' },
  'स्मरणपत्र व बदलांच्या सूचना सक्षम करा': {
    hi: 'रिमाइंडर और बदलाव की सूचनाएं सक्षम करें',
    en: 'Enable reminders and change notifications',
  },
  'स्मरणपत्र सुरू': { hi: 'रिमाइंडर चालू', en: 'Reminders On' },
  'व्यवहार संपादित करा': { hi: 'लेनदेन संपादित करें', en: 'Edit Transaction' },
  'व्यवहार हटवा किंवा रद्द करा': { hi: 'लेनदेन हटाएं या रद्द करें', en: 'Delete or Cancel Transaction' },
  'कार्यक्रमातील व्यवहार हटवा / रद्द करा': {
    hi: 'कार्यक्रम का लेनदेन हटाएं / रद्द करें',
    en: 'Delete / Cancel Program Transaction',
  },
  'व्यवहार का रद्द करत आहात ते लिहा': {
    hi: 'लेनदेन रद्द करने का कारण लिखें',
    en: 'Enter reason for cancelling this transaction',
  },
  'हा कार्यक्रम थेट हटवता येत नाही': {
    hi: 'इस कार्यक्रम को सीधे नहीं हटाया जा सकता',
    en: 'This program cannot be deleted directly',
  },
  'तपशील पहा': { hi: 'विवरण देखें', en: 'View Details' },
  'अद्याप कोणत्याही कार्यक्रम नोंदवलेले नाहीत.': {
    hi: 'अभी तक कोई कार्यक्रम दर्ज नहीं किया गया है।',
    en: 'No programs recorded yet.',
  },
  'अद्याप कोणतेही कार्यक्रम नोंदवलेले नाहीत.': {
    hi: 'अभी तक कोई कार्यक्रम दर्ज नहीं किया गया है।',
    en: 'No programs recorded yet.',
  },
  'प्रशासक टीप (ऐच्छिक)': { hi: 'प्रशासक टिप्पणी (वैकल्पिक)', en: 'Admin Note (Optional)' },
  'उदा. श्री. पाटील कुटुंब': { hi: 'उदा. श्री पाटिल परिवार', en: 'e.g. Mr. Patil Family' },
  'महाप्रसाद, पूजा साहित्य किंवा इतर सूचना': {
    hi: 'महाप्रसाद, पूजा सामग्री या अन्य सूचनाएं',
    en: 'Mahaprasad, puja items, or other notes',
  },
  'उदा. श्री. देशमुख कुटुंब': { hi: 'उदा. श्री देशमुख परिवार', en: 'e.g. Mr. Deshmukh Family' },
  'घर क्रमांक, कॉलनी, ऊर्जानगर, चंद्रपूर': {
    hi: 'मकान नंबर, कॉलोनी, ऊर्जानगर, चंद्रपुर',
    en: 'House no., Colony, Urjanagar, Chandrapur',
  },
  'विशेष सूचना किंवा व्यवस्था': {
    hi: 'विशेष सूचना या व्यवस्था',
    en: 'Special instructions or arrangements',
  },
  'सूचना बंद करा': { hi: 'सूचना बंद करें', en: 'Dismiss notice' },
  'पावती पट्टी बंद करा': { hi: 'रसीद पट्टी बंद करें', en: 'Close receipt bar' },
  'या वेळेत आधीच मंजूर बुकिंग आहे. कृपया वेगळी वेळ निवडा.': {
    hi: 'इस समय में पहले से स्वीकृत बुकिंग है। कृपया दूसरा समय चुनें।',
    en: 'This time slot already has an approved booking. Please choose another time.',
  },
  'अर्जदार / कुटुंबाचे नाव *': { hi: 'आवेदक / परिवार का नाम *', en: 'Applicant / Family Name *' },
  'मोबाईल क्रमांक *': { hi: 'मोबाइल नंबर *', en: 'Mobile Number *' },
  'निवडलेली शनिवारची तारीख': { hi: 'चयनित शनिवार की तारीख', en: 'Selected Saturday Date' },
  'सुरुवात वेळ *': { hi: 'आरंभ समय *', en: 'Start Time *' },
  'समाप्ती वेळ *': { hi: 'समाप्ति समय *', en: 'End Time *' },
  'सहभागींची संख्या *': { hi: 'प्रतिभागियों की संख्या *', en: 'Expected Attendees *' },
  'अतिरिक्त माहिती (ऐच्छिक)': { hi: 'अतिरिक्त जानकारी (वैकल्पिक)', en: 'Additional Info (Optional)' },
  'निवडलेली तारीख': { hi: 'चयनित तारीख', en: 'Selected Date' },
  'ठिकाण प्रकार *': { hi: 'स्थान प्रकार *', en: 'Venue Type *' },
  'मंदिर (Mandir)': { hi: 'मंदिर (Mandir)', en: 'Temple (Mandir)' },
  'घरी (Home)': { hi: 'घर पर (Home)', en: 'Home' },
  'इतर ठिकाण (Other Location)': { hi: 'अन्य स्थान (Other Location)', en: 'Other Location' },
  'संपूर्ण पत्ता *': { hi: 'पूरा पता *', en: 'Full Address *' },
  'WhatsApp पावती पाठवा': { hi: 'WhatsApp रसीद भेजें', en: 'Send WhatsApp Receipt' },
  'पाठ बुकिंगवर परत जा': { hi: 'पाठ बुकिंग पर वापस जाएं', en: 'Back to Path Booking' },
  'कार्यक्रम व्यवस्थापन / पाठ बुकिंग / पंचांग दिनदर्शिका': {
    hi: 'कार्यक्रम प्रबंधन / पाठ बुकिंग / पंचांग कैलेंडर',
    en: 'Programs / Path Booking / Panchang Calendar',
  },
  'खालीलपैकी योग्य बुकिंग पर्याय निवडा. उपलब्ध तारीख निवडण्यासाठी स्वतंत्र पंचांग दिनदर्शिका उघडेल.': {
    hi: 'नीचे से उपयुक्त बुकिंग विकल्प चुनें। उपलब्ध तारीख चुनने के लिए अलग पंचांग कैलेंडर खुलेगा।',
    en: 'Choose a booking option below. A dedicated Panchang calendar will open to select an available date.',
  },
  'श्री सुंदरकांड मंडळ मंदिरात दर शनिवारी होणाऱ्या साप्ताहिक पाठासाठी उपलब्ध शनिवार निवडा.': {
    hi: 'श्री सुंदरकांड मंडल मंदिर में हर शनिवार होने वाले साप्ताहिक पाठ हेतु उपलब्ध शनिवार चुनें।',
    en: 'Pick an available Saturday for the weekly temple Sundarkand Path at Urjanagar.',
  },
  'शनिवार सोडून इतर कोणत्याही उपलब्ध दिवशी आपल्या घरी किंवा इतर ठिकाणी सुंदरकांड पाठासाठी तारीख निवडा.': {
    hi: 'शनिवार छोड़कर किसी भी उपलब्ध दिन अपने घर या अन्य स्थान पर पाठ हेतु तारीख चुनें।',
    en: 'Pick any available non-Saturday date for a Sundarkand Path at your home or another venue.',
  },
  'रविवार ते शुक्रवार · घरी किंवा इतर ठिकाणी · शनिवार बंद': {
    hi: 'रविवार से शुक्रवार · घर या अन्य स्थान · शनिवार बंद',
    en: 'Sunday to Friday · Home or other venue · Closed on Saturdays',
  },
  'माहिती लोड होत आहे…': { hi: 'जानकारी लोड हो रही है…', en: 'Loading data…' },
  'अद्याप कोणत्याही शनिवार मंदिर बुकिंग विनंत्या नाहीत.': {
    hi: 'अभी तक कोई शनिवार मंदिर बुकिंग अनुरोध नहीं है।',
    en: 'No Saturday temple booking requests yet.',
  },
  'अद्याप कोणत्याही इतर दिवशी पाठ बुकिंग विनंत्या नाहीत.': {
    hi: 'अभी तक कोई अन्य दिन पाठ बुकिंग अनुरोध नहीं है।',
    en: 'No other-day path booking requests yet.',
  },
  'शनिवारचा पाठ – मंदिरात': { hi: 'शनिवार पाठ – मंदिर में', en: 'Saturday Path – Temple' },
  'इतर दिवशी पाठ – घरी / इतर ठिकाणी': {
    hi: 'अन्य दिन पाठ – घर / अन्य स्थान',
    en: 'Other-Day Path – Home / Other Venue',
  },
  नाकारलेले: { hi: 'अस्वीकृत', en: 'Rejected' },
  'रद्द केलेले': { hi: 'रद्द किया गया', en: 'Cancelled' },
  पुनर्नियोजित: { hi: 'पुनर्निर्धारित', en: 'Rescheduled' },
  'Preview मोड:': { hi: 'प्रीव्यू मोड:', en: 'Preview Mode:' },
  'SQL मायग्रेशन Supabase वर लागू झाल्यानंतर सर्व बुकिंग विनंत्या कायमस्वरूपी जतन होतील.': {
    hi: 'SQL माइग्रेशन Supabase पर लागू होने के बाद सभी बुकिंग अनुरोध स्थायी रूप से सहेजे जाएंगे।',
    en: 'Once the SQL migration is applied on Supabase, all booking requests will persist permanently.',
  },

  // Bhajan Collection & Music
  'या दस्तऐवजाची पहिली ओळ:': { hi: 'इस दस्तावेज़ की पहली पंक्ति:', en: 'First line of this document:' },
  'पूर्ण फाइल वाचन व स्वयंचलित Unicode मजकूर निष्कर्षणासाठी backend फाइल सेवा प्रलंबित आहे.': {
    hi: 'पूर्ण फ़ाइल पाठ और स्वचालित Unicode टेक्स्ट निकालने हेतु backend फ़ाइल सेवा लंबित है।',
    en: 'Full file parsing and automatic Unicode text extraction await the backend file service.',
  },
  'भजन / दस्तऐवजाचे शीर्षक *': { hi: 'भजन / दस्तावेज़ का शीर्षक *', en: 'Bhajan / Document Title *' },
  'पहिली ओळ (शोधासाठी) *': { hi: 'पहली पंक्ति (खोज के लिए) *', en: 'First Line (for search) *' },
  'फाइल निवडा (PDF, DOC किंवा DOCX · कमाल 50 MB) *': {
    hi: 'फ़ाइल चुनें (PDF, DOC या DOCX · अधिकतम 50 MB) *',
    en: 'Choose File (PDF, DOC, or DOCX · max 50 MB) *',
  },
  'Unicode मजकूर (वाचन व शोधासाठी — ऐच्छिक)': {
    hi: 'Unicode पाठ (पढ़ने व खोजने हेतु — वैकल्पिक)',
    en: 'Unicode Text (for reading & search — optional)',
  },
  'उदा. श्री हनुमान चालीसा': { hi: 'उदा. श्री हनुमान चालीसा', en: 'e.g. Shri Hanuman Chalisa' },
  'उदा. श्रीगुरु चरन सरोज रज...': { hi: 'उदा. श्रीगुरु चरन सरोज रज...', en: 'e.g. Shri Guru Charan Saroj Raj...' },
  'मंजूर मराठी/हिंदी/संस्कृत Unicode मजकूर येथे पेस्ट करा…': {
    hi: 'स्वीकृत मराठी/हिंदी/संस्कृत Unicode पाठ यहाँ पेस्ट करें…',
    en: 'Paste approved Marathi/Hindi/Sanskrit Unicode text here…',
  },
  'भजन संग्रह शोधा': { hi: 'भजन संग्रह खोजें', en: 'Search bhajan archive' },
  'भाषा निवडा': { hi: 'भाषा चुनें', en: 'Select language' },
  'वर्ग निवडा': { hi: 'श्रेणी चुनें', en: 'Select category' },
  'उदा. संपूर्ण सुंदरकांड पाठ': { hi: 'उदा. संपूर्ण सुंदरकांड पाठ', en: 'e.g. Complete Sundarkand Path' },
  'उदा. मंडळ भजनी मंडळी': { hi: 'उदा. मंडल भजनी मंडली', en: 'e.g. Mandal Bhajan Group' },
  'उदा. 42:15': { hi: 'उदा. 42:15', en: 'e.g. 42:15' },
  'नवीन भजन / दस्तऐवज जोडा (PDF / Word ≤ 50 MB)': {
    hi: 'नया भजन / दस्तावेज़ जोड़ें (PDF / Word ≤ 50 MB)',
    en: 'Add Bhajan / Document (PDF / Word ≤ 50 MB)',
  },

  // Members, Directory, User Accounts, Registration Approvals
  'ॲपवर नोंदणी केलेली सर्व खाती व Designation व्यवस्थापन': {
    hi: 'ऐप पर पंजीकृत सभी खाते और पदनाम प्रबंधन',
    en: 'All registered app accounts and role management',
  },
  'नवीन सदस्य आमंत्रण लिंक तयार करा व प्रलंबित आमंत्रणे पहा.': {
    hi: 'नए सदस्य का आमंत्रण लिंक बनाएं और लंबित आमंत्रण देखें।',
    en: 'Create new member invite links and view pending invitations.',
  },
  'मंडळातील सभासदांची नावे, संपर्क, पदे आणि स्थिती व्यवस्थापित करा.': {
    hi: 'मंडल के सदस्यों के नाम, संपर्क, पद और स्थिति प्रबंधित करें।',
    en: 'Manage Mandal member names, contacts, roles, and active status.',
  },
  'सक्रिय सभासदांचे आजचे व आगामी वाढदिवस.': {
    hi: 'सक्रिय सदस्यों के आज के और आगामी जन्मदिन।',
    en: 'Today’s and upcoming birthdays of active members.',
  },
  'मंडळाचे नाव, डीफॉल्ट पेमेंट मोड, खाते प्रकार व अहवाल पर्याय.': {
    hi: 'मंडल का नाम, डिफ़ॉल्ट भुगतान मोड, खाता प्रकार और रिपोर्ट विकल्प।',
    en: 'Mandal name, default payment mode, account scope, and export options.',
  },
  'आमंत्रण यादी लोड होत आहे…': { hi: 'आमंत्रण सूची लोड हो रही है…', en: 'Loading invitations…' },
  'अद्याप कोणतेही आमंत्रण तयार केलेले नाही.': {
    hi: 'अभी तक कोई आमंत्रण नहीं बनाया गया है।',
    en: 'No invitations created yet.',
  },
  'डीफॉल्ट पेमेंट मोड': { hi: 'डिफ़ॉल्ट भुगतान मोड', en: 'Default Payment Mode' },
  'अहवाल पेमेंट विभागणी': { hi: 'रिपोर्ट भुगतान विभाजन', en: 'Report Payment Breakdown' },
  'नाव, ईमेल किंवा User ID शोधा': { hi: 'नाम, ईमेल या User ID खोजें', en: 'Search name, email, or User ID' },
  'उदा. चुकीचे खाते / सदस्यत्व समाप्त': {
    hi: 'उदा. गलत खाता / सदस्यता समाप्त',
    en: 'e.g. Wrong account / Membership ended',
  },
  'ॲपवर नोंदणी केलेली सर्व खाती. Admin आणि Sub-Admin यांना समान व्यवस्थापन अधिकार आहेत.': {
    hi: 'ऐप पर पंजीकृत सभी खाते। Admin और Sub-Admin को समान प्रबंधन अधिकार हैं।',
    en: 'All registered app accounts. Admin and Sub-Admin share management access.',
  },
  'सर्व Designations': { hi: 'सभी पदनाम (Designations)', en: 'All Designations' },
  'User Accounts लोड होत आहेत…': { hi: 'User Accounts लोड हो रहे हैं…', en: 'Loading user accounts…' },
  'कायमचे खाते हटविण्याची चेतावणी': {
    hi: 'खाता स्थायी रूप से हटाने की चेतावनी',
    en: 'Permanent Account Deletion Warning',
  },
  'जुन्या आर्थिक नोंदी व Admin Audit Log सुरक्षित राहतील.': {
    hi: 'पुरानी वित्तीय प्रविष्टियाँ और Admin Audit Log सुरक्षित रहेंगे।',
    en: 'Historical financial records and Admin Audit Log will remain safe.',
  },
  'खाते हटविण्याचे कारण *': { hi: 'खाता हटाने का कारण *', en: 'Reason for Deleting Account *' },
  'नाव, पद किंवा मोबाईल शोधा…': { hi: 'नाम, पद या मोबाइल खोजें…', en: 'Search name, role, or mobile…' },
  'सभासद निर्देशिका शोधा': { hi: 'सदस्य निर्देशिका खोजें', en: 'Search member directory' },
  'सभासद निर्देशिकेतून हटवा': { hi: 'सदस्य निर्देशिका से हटाएं', en: 'Remove from Member Directory' },
  'नवीन सभासद जोडा': { hi: 'नया सदस्य जोड़ें', en: 'Add New Member' },
  'सभासद निर्देशिका लोड होत आहे…': { hi: 'सदस्य निर्देशिका लोड हो रही है…', en: 'Loading member directory…' },
  'जुळणारा कोणताही सभासद आढळला नाही.': { hi: 'कोई मेल खाने वाला सदस्य नहीं मिला।', en: 'No matching member found.' },
  'पद / जबाबदारी': { hi: 'पद / जिम्मेदारी', en: 'Role / Responsibility' },
  संपर्क: { hi: 'संपर्क', en: 'Contact' },
  'मोबाईल क्रमांक': { hi: 'मोबाइल नंबर', en: 'Mobile Number' },
  'सदस्यता दिनांक': { hi: 'सदस्यता तिथि', en: 'Joined Date' },
  'नोंद (ऐच्छिक)': { hi: 'नोट (वैकल्पिक)', en: 'Notes (Optional)' },
  'सक्रिय सभासद': { hi: 'सक्रिय सदस्य', en: 'Active Member' },
  'नवीन नोंदणी — Admin मंजुरी': { hi: 'नया पंजीकरण — Admin स्वीकृति', en: 'New Registration — Admin Approval' },
  'Email OTP पडताळणी झालेल्या नवीन खात्यांच्या मंजुरी विनंत्या': {
    hi: 'Email OTP सत्यापित नए खातों के स्वीकृति अनुरोध',
    en: 'Approval requests for Email-OTP verified accounts',
  },
  'मंजुरी विनंत्या तपासत आहे…': { hi: 'स्वीकृति अनुरोध जांच रहे हैं…', en: 'Checking approval requests…' },
  'सध्या मंजुरीसाठी नवीन नोंदणी नाही.': {
    hi: 'वर्तमान में स्वीकृति हेतु कोई नया पंजीकरण नहीं है।',
    en: 'No pending registrations for approval right now.',
  },
  'मंजूर पदनाम': { hi: 'स्वीकृत पदनाम', en: 'Approved Role' },
  'सभासद / Member': { hi: 'सदस्य / Member', en: 'Member' },

  // Settings, Profile, App Updates, Backup, Factory Reset, AuthGate
  'आपले पूर्ण नाव': { hi: 'आपका पूरा नाम', en: 'Your full name' },
  'प्रोफाइल माहिती लोड होत आहे…': { hi: 'प्रोफ़ाइल जानकारी लोड हो रही है…', en: 'Loading profile…' },
  'वैयक्तिक माहिती (नाव व मोबाईल)': {
    hi: 'व्यक्तिगत जानकारी (नाम व मोबाइल)',
    en: 'Personal Info (Name & Mobile)',
  },
  'मोबाईल क्रमांक (ऐच्छिक)': { hi: 'मोबाइल नंबर (वैकल्पिक)', en: 'Mobile Number (Optional)' },
  '१०-अंकी भारतीय (6–9) किंवा E.164 क्रमांक. Auth user_metadata मध्ये सुरक्षित जतन होतो.': {
    hi: '10-अंकीय भारतीय (6–9) या E.164 नंबर। Auth user_metadata में सुरक्षित सहेजा जाता है।',
    en: '10-digit Indian (6–9) or E.164 number. Saved securely in auth user_metadata.',
  },
  'ईमेल बदला': { hi: 'ईमेल बदलें', en: 'Change Email' },
  'सध्याचा ईमेल': { hi: 'वर्तमान ईमेल', en: 'Current Email' },
  'नवीन ईमेल पत्ता *': { hi: 'नया ईमेल पता *', en: 'New Email Address *' },
  'सध्याचा पासवर्ड *': { hi: 'वर्तमान पासवर्ड *', en: 'Current Password *' },
  'पासवर्ड पुष्टी करा *': { hi: 'पासवर्ड की पुष्टि करें *', en: 'Confirm Password *' },
  'प्रोफाइल संपादन': { hi: 'प्रोफ़ाइल संपादन', en: 'Edit Profile' },
  'नाव, मोबाईल क्रमांक, लॉगिन ईमेल आणि पासवर्ड बदला.': {
    hi: 'नाम, मोबाइल नंबर, लॉगिन ईमेल और पासवर्ड बदलें।',
    en: 'Update name, mobile number, login email, and password.',
  },
  'या आवृत्तीतील मुख्य बदल': { hi: 'इस संस्करण के मुख्य बदलाव', en: 'What’s New in This Version' },
  'नवीन आवृत्ती उघडा': { hi: 'नया संस्करण खोलें', en: 'Open New Version' },
  'उदा. MH/1234/2024': { hi: 'उदा. MH/1234/2024', en: 'e.g. MH/1234/2024' },
  'शहर / गाव': { hi: 'शहर / गाँव', en: 'City / Town' },
  'User Accounts व सभासद व्यवस्थापन': {
    hi: 'User Accounts और सदस्य प्रबंधन',
    en: 'User Accounts & Member Management',
  },
  'Cloud backup, जमा-खर्च व्यवस्थापन आणि सभासद प्रवेश व्यवस्थापन.': {
    hi: 'क्लाउड बैकअप, आय-व्यय प्रबंधन और सदस्य प्रवेश प्रबंधन।',
    en: 'Cloud backup, accounting, and member access management.',
  },
  'जमा-खर्च व्यवस्थापन आणि सभासद प्रवेश व्यवस्थापन.': {
    hi: 'आय-व्यय प्रबंधन और सदस्य प्रवेश प्रबंधन।',
    en: 'Accounting and member access management.',
  },
  'Admin Data Management': { hi: 'Admin डेटा प्रबंधन', en: 'Admin Data Management' },
  'Data Management': { hi: 'डेटा प्रबंधन', en: 'Data Management' },
  'Private Supabase Storage मध्ये अपलोड; SHA-256 checksum पडताळणीसह JSON निर्यात.': {
    hi: 'Private Supabase Storage में अपलोड; SHA-256 checksum सत्यापन सहित JSON निर्यात।',
    en: 'Upload to Private Supabase Storage; JSON export with SHA-256 checksum verification.',
  },
  'पूर्वी घेतलेले verified cloud backups पहा, नाव बदला, डाउनलोड करा किंवा हटवा.': {
    hi: 'पहले लिए गए सत्यापित क्लाउड बैकअप देखें, नाम बदलें, डाउनलोड करें या हटाएं।',
    en: 'View, rename, download, or delete previously verified cloud backups.',
  },
  'Restore / Import बाबत सूचना': {
    hi: 'Restore / Import संबंधी सूचना',
    en: 'Restore / Import Notice',
  },
  'Backup पडताळणी व recovery धोरण माहिती': {
    hi: 'बैकअप सत्यापन और रिकवरी नीति जानकारी',
    en: 'Backup Verification & Recovery Policy',
  },
  'बॅकअप फाइलचे नाव बदला': { hi: 'बैकअप फ़ाइल का नाम बदलें', en: 'Rename Backup File' },
  'सध्याचे नाव:': { hi: 'वर्तमान नाम:', en: 'Current name:' },
  'नवीन फाइलचे नाव': { hi: 'नई फ़ाइल का नाम', en: 'New file name' },
  'नवीन नाव:': { hi: 'नया नाम:', en: 'New name:' },
  'फॅक्टरी डेटा रीसेट — जमा व खर्च व्यवहार': {
    hi: 'फ़ैक्टरी डेटा रीसेट — आय और व्यय लेनदेन',
    en: 'Factory Reset — Income & Expense Transactions',
  },
  'कायमस्वरूपी हटविले जाणार': { hi: 'स्थायी रूप से हटाया जाएगा', en: 'Will be permanently deleted' },
  'सुरक्षित राहणार': { hi: 'सुरक्षित रहेगा', en: 'Will remain safe' },
  'Reset पूर्ण': { hi: 'रीसेट पूर्ण', en: 'Reset Complete' },
  'आपली नोंदणी यशस्वी झाली आहे. सध्या आपल्या खात्याची पदनाम मंजुरी प्रलंबित आहे. कृपया Admin किंवा Sub-Admin यांच्याशी संपर्क साधा.': {
    hi: 'आपका पंजीकरण सफल रहा। अभी आपके खाते की पदनाम स्वीकृति लंबित है। कृपया Admin या Sub-Admin से संपर्क करें।',
    en: 'Your registration succeeded. Role approval for your account is currently pending. Please contact an Admin or Sub-Admin.',
  },
  'नोंदणीकृत खाते:': { hi: 'पंजीकृत खाता:', en: 'Registered account:' },
  'मंडळाची प्राथमिक नोंदणी': { hi: 'मंडल का प्राथमिक पंजीकरण', en: 'Initial Mandal Setup' },
  'पत्ता (ऐच्छिक)': { hi: 'पता (वैकल्पिक)', en: 'Address (Optional)' },
  'सध्याचा PIN': { hi: 'वर्तमान PIN', en: 'Current PIN' },
  'नवीन PIN पुन्हा टाका': { hi: 'नया PIN दोबारा दर्ज करें', en: 'Confirm New PIN' },

  // Calendar Hindi/English phrases from dailyPanchang.ts
  'कार्यक्रम, तिथी, नक्षत्र किंवा नाव शोधा…': {
    hi: 'कार्यक्रम, तिथि, नक्षत्र या नाम खोजें…',
    en: 'Search program, Tithi, Nakshatra or name…',
  },
  'या तारखेसाठी कोणताही कार्यक्रम नाही.': {
    hi: 'इस तारीख के लिए कोई कार्यक्रम नहीं है।',
    en: 'No events scheduled for this date.',
  },
  'शनिवार · मंदिर पाठ दिवस': {
    hi: 'शनिवार · मंदिर पाठ दिवस',
    en: 'Saturday · Temple Path Day',
  },
  'रविवार ते शुक्रवार · घरी / इतर ठिकाण पाठ': {
    hi: 'रविवार से शुक्रवार · घर / अन्य स्थान पाठ',
    en: 'Sunday – Friday · Home / Other Venue Path',
  },
  'पाठ बुकिंग उपलब्धता': { hi: 'पाठ बुकिंग उपलब्धता', en: 'Path Booking Availability' },
  'आधीच बुक झालेले वेळ स्लॉट:': {
    hi: 'पहले से बुक किए गए समय स्लॉट:',
    en: 'Already Booked Time Slots:',
  },
  'मागील किंवा आजच्या तारखेसाठी बुकिंग उपलब्ध नाही.': {
    hi: 'पिछली या आज की तारीख के लिए बुकिंग उपलब्ध नहीं है।',
    en: 'Booking is not available for past dates or today.',
  },
  'ही तारीख आधीच बुक झालेली आहे. कृपया दुसरी उपलब्ध तारीख निवडा.': {
    hi: 'यह तारीख पहले से बुक है। कृपया दूसरी उपलब्ध तारीख चुनें।',
    en: 'This date is already booked. Please select another available date.',
  },
  'शनिवार मंदिर सुंदरकांड बुकिंग फक्त शनिवारसाठी उपलब्ध आहे.': {
    hi: 'शनिवार मंदिर सुंदरकांड बुकिंग केवल शनिवार के लिए उपलब्ध है।',
    en: 'Saturday Mandir Sundarkand Booking is available only on Saturdays.',
  },
  'शनिवारसाठी कृपया "शनिवार मंदिर बुकिंग" निवडा.': {
    hi: 'शनिवार के लिए कृपया "शनिवार मंदिर बुकिंग" चुनें।',
    en: 'For Saturdays, please choose Saturday Mandir Booking.',
  },
  'नोंद: प्रमुख तिथी व उत्सव प्रमाणित आहेत; इतर दिवसांची तिथी व नक्षत्र चंद्रपूर स्थानिक वेळेनुसार अंदाजित आहेत.': {
    hi: 'नोट: प्रमुख तिथियाँ व त्यौहार प्रमाणित हैं; अन्य दिनों की तिथि व नक्षत्र चंद्रपुर समय के अनुसार अनुमानित हैं।',
    en: 'Note: Major Tithis and festivals are verified; other daily Tithi and Nakshatra values are approximate for Chandrapur (IST).',
  },
  'निवडलेल्या महिन्यात व शोध अटींनुसार कोणतीही नोंद आढळली नाही.': {
    hi: 'चुने गए महीने और खोज के अनुसार कोई प्रविष्टि नहीं मिली।',
    en: 'No entries found for the selected month and filters.',
  },
  'कार्यक्रमाचा तपशील कॉपी झाला!': {
    hi: 'कार्यक्रम का विवरण कॉपी हो गया!',
    en: 'Program details copied to clipboard!',
  },
  'PDF डाउनलोड': { hi: 'PDF डाउनलोड', en: 'Download PDF' },
  'तयार होत आहे…': { hi: 'तैयार हो रहा है…', en: 'Preparing…' },
  'शुक्ल पक्ष': { hi: 'शुक्ल पक्ष', en: 'Shukla Paksha' },
  'कृष्ण पक्ष': { hi: 'कृष्ण पक्ष', en: 'Krishna Paksha' },
  चैत्र: { hi: 'चैत्र', en: 'Chaitra' },
  वैशाख: { hi: 'वैशाख', en: 'Vaishakha' },
  ज्येष्ठ: { hi: 'ज्येष्ठ', en: 'Jyeshtha' },
  आषाढ: { hi: 'आषाढ़', en: 'Ashadha' },
  श्रावण: { hi: 'श्रावण', en: 'Shravana' },
  भाद्रपद: { hi: 'भाद्रपद', en: 'Bhadrapada' },
  आश्विन: { hi: 'आश्विन', en: 'Ashwin' },
  कार्तिक: { hi: 'कार्तिक', en: 'Kartika' },
  मार्गशीर्ष: { hi: 'मार्गशीर्ष', en: 'Margashirsha' },
  पौष: { hi: 'पौष', en: 'Pausha' },
  माघ: { hi: 'माघ', en: 'Magha' },
  फाल्गुन: { hi: 'फाल्गुन', en: 'Phalguna' },
  प्रतिपदा: { hi: 'प्रतिपदा', en: 'Pratipada' },
  द्वितीया: { hi: 'द्वितीया', en: 'Dwitiya' },
  तृतीया: { hi: 'तृतीया', en: 'Tritiya' },
  चतुर्थी: { hi: 'चतुर्थी', en: 'Chaturthi' },
  पंचमी: { hi: 'पंचमी', en: 'Panchami' },
  षष्ठी: { hi: 'षष्ठी', en: 'Shashthi' },
  सप्तमी: { hi: 'सप्तमी', en: 'Saptami' },
  अष्टमी: { hi: 'अष्टमी', en: 'Ashtami' },
  नवमी: { hi: 'नवमी', en: 'Navami' },
  दशमी: { hi: 'दशमी', en: 'Dashami' },
  द्वादशी: { hi: 'द्वादशी', en: 'Dwadashi' },
  त्रयोदशी: { hi: 'त्रयोदशी', en: 'Trayodashi' },
  चतुर्दशी: { hi: 'चतुर्दशी', en: 'Chaturdashi' },
  'आजच्या': { hi: 'आज के', en: 'today’s' },
  'पुन्हा लोड करा': { hi: 'पुनः लोड करें', en: 'Reload' },
  'बंद कार्यक्रम': { hi: 'बंद कार्यक्रम', en: 'Closed Programs' },
  'कार्यक्रम (नवीन / सक्रिय)': {
    hi: 'कार्यक्रम (नए / सक्रिय)',
    en: 'Programs (New / Active)',
  },
  'नवीन / सक्रिय कार्यक्रम': {
    hi: 'नए / सक्रिय कार्यक्रम',
    en: 'New / Active Programs',
  },
  'नियमित मंडळ, नवीन / सक्रिय कार्यक्रम आणि बंद कार्यक्रमांची स्वतंत्र जमा, खर्च व शिल्लक.': {
    hi: 'नियमित मंडल, नए / सक्रिय कार्यक्रम और बंद कार्यक्रमों की अलग आय, व्यय और शेष राशि।',
    en: 'Separate income, expense, and balance for Regular Mandal, new/active programs, and closed programs.',
  },
  'सध्या सुरू किंवा नवीन कार्यक्रमांचा तपशील.': {
    hi: 'वर्तमान में जारी या नए कार्यक्रमों का विवरण।',
    en: 'Totals for currently ongoing or newly planned programs.',
  },
  'पूर्ण / बंद झालेल्या कार्यक्रमांचा ऐतिहासिक तपशील.': {
    hi: 'पूर्ण / बंद किए गए कार्यक्रमों का ऐतिहासिक विवरण।',
    en: 'Historical totals for completed / ended programs.',
  },
  'दोन्ही सारांशांमध्ये फक्त मंजूर आणि रद्द न केलेले व्यवहार समाविष्ट आहेत. येथे फक्त सक्रिय (बंद न केलेले) कार्यक्रमांचा हिशोब दिसतो; बंद कार्यक्रमांचा तपशील मासिक अहवालामध्ये उपलब्ध आहे. Dashboard वर वैयक्तिक व्यवहार, पावत्या किंवा देणगीदारांची माहिती दिसत नाही.': {
    hi: 'दोनों सारांशों में केवल स्वीकृत और गैर-रद्द लेनदेन शामिल हैं। यहाँ केवल सक्रिय (बंद न किए गए) कार्यक्रमों का हिसाब दिखता है; बंद कार्यक्रमों का विवरण मासिक रिपोर्ट में उपलब्ध है। Dashboard पर व्यक्तिगत लेनदेन, रसीदें या दाताओं की जानकारी नहीं दिखती।',
    en: 'Both summaries include only approved, non-cancelled transactions. Only active (open) program totals appear here; closed programs are listed under Monthly Reports. Individual transactions, receipts, and donor details are never shown on the Dashboard.',
  },
  'सारांशामध्ये फक्त मंजूर आणि रद्द न केलेले व्यवहार समाविष्ट आहेत. सध्या कोणताही सक्रिय कार्यक्रम नसल्याने कार्यक्रम आर्थिक सारांश लपवला आहे; बंद कार्यक्रमांचा तपशील मासिक अहवालामध्ये उपलब्ध आहे. Dashboard वर वैयक्तिक व्यवहार, पावत्या किंवा देणगीदारांची माहिती दिसत नाही.': {
    hi: 'सारांश में केवल स्वीकृत और गैर-रद्द लेनदेन शामिल हैं। अभी कोई सक्रिय कार्यक्रम न होने के कारण कार्यक्रम आर्थिक सारांश छिपाया गया है; बंद कार्यक्रमों का विवरण मासिक रिपोर्ट में उपलब्ध है। Dashboard पर व्यक्तिगत लेनदेन, रसीदें या दाताओं की जानकारी नहीं दिखती।',
    en: 'This summary includes only approved, non-cancelled transactions. The Program Financial Summary is hidden because there are no active programs; closed program totals remain available in Monthly Reports. Individual transactions, receipts, and donor details are never shown on the Dashboard.',
  },
  'बुक झालेले पाठ': { hi: 'बुक किए गए पाठ', en: 'Booked Paths' },
  'सध्या कोणतेही मंजूर बुक झालेले पाठ नाहीत.': {
    hi: 'वर्तमान में कोई स्वीकृत बुक किया गया पाठ नहीं है।',
    en: 'No approved booked paths right now.',
  },
  'बुक झालेले शनिवार मंदिर पाठ': {
    hi: 'बुक किए गए शनिवार मंदिर पाठ',
    en: 'Booked Saturday Temple Paths',
  },
  'बुक झालेले इतर दिवशीचे पाठ': {
    hi: 'बुक किए गए अन्य दिन के पाठ',
    en: 'Booked Other-Day Paths',
  },
  'बुक झालेल्या पाठाचा तपशील': {
    hi: 'बुक किए गए पाठ का विवरण',
    en: 'Booked Path Details',
  },
  'कॉल करा': { hi: 'कॉल करें', en: 'Call' },
  जाने: { hi: 'जन', en: 'Jan' },
  फेब्रु: { hi: 'फ़र', en: 'Feb' },
  एप्रि: { hi: 'अप्रै', en: 'Apr' },
  ऑग: { hi: 'अग', en: 'Aug' },
  सप्टें: { hi: 'सितं', en: 'Sep' },
  ऑक्टो: { hi: 'अक्टू', en: 'Oct' },
  नोव्हें: { hi: 'नवं', en: 'Nov' },
  डिसें: { hi: 'दिसं', en: 'Dec' },
  'मंडळ व्यवस्थापन': { hi: 'मंडल प्रबंधन', en: 'Mandal Management' },
  'सुरक्षा व डेटा': { hi: 'सुरक्षा और डेटा', en: 'Security & Data' },
  'सेटिंग्ज सूची': { hi: 'सेटिंग्स सूची', en: 'Settings list' },
  'सेटिंग्जवर परत जा': { hi: 'सेटिंग्स पर वापस जाएं', en: 'Back to Settings' },
  'डॅशबोर्डवर परत जा': { hi: 'डैशबोर्ड पर वापस जाएं', en: 'Back to Dashboard' },
  'पूजेचे पैसे विभाग': { hi: 'पूजा राशि विभाग', en: 'Puja Fund Department' },
  'महाप्रसाद विभाग': { hi: 'महाप्रसाद विभाग', en: 'Mahaprasad Department' },
  'कार्यक्रम व उत्सव विभाग': {
    hi: 'कार्यक्रम एवं उत्सव विभाग',
    en: 'Programs & Festivals Department',
  },
  'हरिपाठ विभाग': { hi: 'हरिपाठ विभाग', en: 'Haripath Department' },
  'इतर विभाग': { hi: 'अन्य विभाग', en: 'Other Department' },
  'विभाग': { hi: 'विभाग', en: 'Department' },
  'सर्व विभाग': { hi: 'सभी विभाग', en: 'All Departments' },
  'विभागवार आर्थिक सारांश (पाच विभाग)': {
    hi: 'विभागवार वित्तीय सारांश (पाँच विभाग)',
    en: 'Department-wise Financial Summary (5 Departments)',
  },
  'पूजा, महाप्रसाद, कार्यक्रम व उत्सव, हरिपाठ आणि इतर विभागांची स्वतंत्र जमा, खर्च व शिल्लक.': {
    hi: 'पूजा, महाप्रसाद, कार्यक्रम एवं उत्सव, हरिपाठ और अन्य विभागों की अलग आय, व्यय और शेष राशि।',
    en: 'Separate income, expense, and balance across Puja, Mahaprasad, Programs & Festivals, Haripath, and Other departments.',
  },
  'विभाग बदलाचे कारण (ऐच्छिक)': {
    hi: 'विभाग बदलने का कारण (वैकल्पिक)',
    en: 'Reason for department change (optional)',
  },
  'हरिपाठ साहित्य': { hi: 'हरिपाठ सामग्री', en: 'Haripath Materials' },
  'हरिपाठ देणगी': { hi: 'हरिपाठ दान', en: 'Haripath Donation' },
  'पूजा देणगी': { hi: 'पूजा दान', en: 'Puja Donation' },
  'महाप्रसाद देणगी': { hi: 'महाप्रसाद दान', en: 'Mahaprasad Donation' },
  'नोंद जतन झाली. कायमस्वरूपी विभाग असाइनमेंटसाठी five-department SQL migration मंजुरीनंतर लागू करा.': {
    hi: 'प्रविष्टि सहेजी गई। स्थायी विभाग असाइनमेंट के लिए five-department SQL migration अनुमोदन के बाद लागू करें।',
    en: 'Entry saved. Apply the five-department SQL migration after approval to persist explicit department assignment in the database.',
  },
  'आर्थिक PDF': { hi: 'वित्तीय PDF', en: 'Financial PDF' },
  'योगदान PDF': { hi: 'योगदान PDF', en: 'Contribution PDF' },
  'योगदान PDF तयार होत आहे…': { hi: 'योगदान PDF बन रही है…', en: 'Generating Contribution PDF…' },
  'मासिक आर्थिक अहवाल PDF': { hi: 'मासिक वित्तीय रिपोर्ट PDF', en: 'Monthly Accounting PDF' },
  'मासिक सभासद योगदान PDF': {
    hi: 'मासिक सदस्य योगदान PDF',
    en: 'Monthly Member Contributions PDF',
  },
  'संपूर्ण कालावधी योगदान PDF': {
    hi: 'संपूर्ण अवधि योगदान PDF',
    en: 'All-Time Contributions PDF',
  },
  'सभासद व देणगीदार योगदान अहवाल': {
    hi: 'सदस्य एवं दानदाता योगदान रिपोर्ट',
    en: 'Member & Donor Contribution Report',
  },
  'योगदान PDF तयार करता आला नाही.': {
    hi: 'योगदान PDF तैयार नहीं की जा सकी।',
    en: 'Could not generate the contribution PDF.',
  },
  'ऑफलाइन मोड व ॲप इंस्टॉल': {
    hi: 'ऑफ़लाइन मोड और ऐप इंस्टॉल',
    en: 'Offline Mode & Install App',
  },
  ऑनलाइन: { hi: 'ऑनलाइन', en: 'Online' },
  ऑफलाइन: { hi: 'ऑफ़लाइन', en: 'Offline' },
  'ऑफलाइन मोड — जतन केलेली माहिती दाखवत आहे': {
    hi: 'ऑफ़लाइन मोड — सहेजा गया डेटा दिख रहा है',
    en: 'Offline mode — showing saved data',
  },
  'ऑनलाइन • ऑटो': { hi: 'ऑनलाइन • ऑटो', en: 'Online • Auto' },
};
