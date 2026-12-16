"""Category (topic) and place of a video, from its title. Rules in Hindi and English; runs on the server only.

How a title is read:
1. Show names, anchor names and generic hashtags (#shorts, #viral …) are removed first: they say nothing
   about the story.
2. Every category scores the title: strong words count 3, supporting words 1 (each word once).
   The highest score wins; ties go to the category listed first. So "Diwali … car fell in river, 4 dead"
   is an accident (हादसा words outweigh the festival), a rally speech is politics, not defence.
3. "Viral & social media" is used only when no other category scores; "Live bulletins" only for
   headline round-ups (Top News, Superfast, 100 खबरें …) whose stories are not about one subject.
4. Place: a state, city or district mentioned (or village, district, police-station words) makes the
   video Local news, tagged with its state; foreign countries make it International; otherwise National.
"""
import re

VERSION = 2   # bump to re-sort stored videos after changing the rules

# ---------- words that say nothing about the story ----------
NOISE = [
    # generic hashtags and labels
    r"#\s*(?:shorts?|ytshorts?|viral\w*|trending\w*|breaking\w*|news\w*|latest\w*|hindi\w*|youtube\w*|shortvideo\w*|reels?|fyp|explore|india)\b",
    r"\b(?:breaking news|latest news|hindi news|top news live|news live|live updates?|exclusive|full show|full episode)\b",
    # shows and anchors
    r"halla bol|dangal|black (?:and|&) white|\bdna\b|master stroke|news punch|aaj ki baat|desh ki pathshala|mahaul kya hai|sawa+l india ka|"
    r"khabardar|sandeep chaudhary|rubika liyaquat|sushant sinha|sucherita kukreti|syed suhail|anjana om kashyap|amish devgan|arpita a+rya|"
    r"chitra tripathi|sweta singh|kishore ajwani|prateek trivedi|bhaiyaji kahin|mic on hai|kehke rahega kehnewala|dhurandhar|news ki pathshala|"
    r"aaj ki badi khabar|goonj|sau baat ki ek baat|berok-?tok|rashtra manch|bharat ki baat|creators? manch|sahitya aaj tak|panchayat aaj tak|"
    r"news headquarter|sarkar with|khabrein asardar|kahani kursi ki|\bat2\b|aaj ?tak|india tv|ndtv india|news18 india|zee news|abp news|tv9|"
    r"republic bharat|news24|dd news|times now navbharat",
]
_NOISE = re.compile("|".join(NOISE), re.I)

# ---------- categories: (key, English, Hindi, strong words, supporting words) ----------
TOPICS = [
    ("accident", "Accidents & disasters", "हादसे और आपदा",
     "हादसा|हादसे|हादसों|accident|एक्सीडेंट|दुर्घटना|भीषण आग|आग लग|आग में|fire broke|blaze|crash|क्रैश|ढह गई|ढहा|collapse|derail|बेपटरी|"
     "डूबने|डूब गए|डूबी|cylinder blast|सिलेंडर फट|भगदड़|stampede|भूस्खलन|landslide|भूकंप|earthquake|बाढ़|flood|बादल फटा|cloudburst|"
     "गिरा डंपर|पलटी|पलट गई|टकराई|टकराईं|टक्कर",
     "मौत|की मौत|घायल|injured|fire|आग|धमाका|blast|हादस|rescue|रेस्क्यू|ndrf|sdrf"),
    ("crime", "Crime & law", "अपराध और कानून",
     "हत्या|murder|कत्ल|क़त्ल|मार डाला|मारी गोली|गोली मार|rape|रेप|दुष्कर्म|बलात्कार|गिरफ्तार|गिरफ़्तार|arrest|गैंगस्टर|gangster|गैंगवार|"
     "encounter|एनकाउंटर|लूट|ठगी|धोखाधड़ी|fraud|scam|घोटाला|kidnap|अपहरण|तस्करी|smuggling|crime branch|क्राइम|crime|अपराधी|"
     "दहेज|dowry|साइबर ठग|cyber fraud|firing case|फायरिंग|नकली नोट|counterfeit|ड्रग्स|drugs|जहर दे|poison",
     "पुलिस|police|थाना|थाने|जेल|jail|court|कोर्ट|अदालत|सजा|मुकदमा|fir|एफआईआर|cbi|ed raid|छापा|raid|बुलडोजर|bulldozer|मारपीट|पथराव|"
     "गुंडागर्दी|बदमाश|आरोपी|accused|पीटा|पिटाई"),
    ("security", "Defence & terror", "रक्षा और आतंकवाद",
     "आतंक|आतंकी|आतंकवादी|terror|terrorist|जैश|jaish|लश्कर|lashkar|सेना|army|फौज|military|सैन्य|jawan|जवान|सैनिक|soldier|"
     "\\bbsf\\b|\\bcrpf\\b|\\bnsg\\b|missile|मिसाइल|air force|वायुसेना|navy|नौसेना|naxal|नक्सल|माओवादी|militant|उग्रवादी|ceasefire|"
     "सीजफायर|\\bloc\\b|surgical strike|operation sindoor|ऑपरेशन सिंदूर|drone attack|ड्रोन हमल|agniveer|अग्निवीर|kulgam|pahalgam|पहलगाम",
     "border|बॉर्डर|सीमा|drone|ड्रोन|defence|defense|रक्षा|operation|ऑपरेशन|mock drill|हमला|attack|घुसपैठ"),
    ("world", "World", "दुनिया",
     "अमेरिका|america|\\busa\\b|\\bus\\b|trump|ट्रंप|ट्रम्प|पाकिस्तान|pakistan|\\bpok\\b|चीन|china|रूस|russia|putin|पुतिन|यूक्रेन|ukraine|zelensky|"
     "इजरायल|इज़राइल|इजराइल|israel|ईरान|iran|gaza|गाजा|hamas|हमास|बांग्लादेश|bangladesh|नेपाल|nepal|अफगानिस्तान|afghanistan|taliban|"
     "तालिबान|netanyahu|नेतन्याहू|shehbaz|शहबाज|munir|मुनीर|sheikh hasina|शेख हसीना|canada|कनाडा|britain|london|dubai|saudi|सऊदी|"
     "sri lanka|श्रीलंका|japan|जापान|korea|europe|यूरोप|yemen|यमन|mamdani|ममदानी|midterm",
     "war|युद्ध|\\bun\\b|united nations|nato|g20|दूतावास|embassy|international|अंतरराष्ट्रीय|विदेश"),
    ("politics", "Politics & elections", "राजनीति और चुनाव",
     "election|चुनाव|इलेक्शन|मतदान|voting|वोटिंग|मतदाता|voter|विधानसभा|लोकसभा|lok sabha|rajya sabha|राज्यसभा|संसद|parliament|"
     "\\bbjp\\b|भाजपा|बीजेपी|congress|कांग्रेस| सपा |samajwadi|\\bbsp\\b|बसपा|\\baap\\b|\\btmc\\b|\\brjd\\b|\\bjdu\\b|\\bnda\\b|india bloc|"
     "इंडिया गठबंधन|गठबंधन|alliance|manifesto|मेनिफेस्टो|घोषणापत्र|seat sharing|सीट बंटवार|delimitation|परिसीमन|\\bsir\\b|एसआईआर|"
     "rally|रैली|प्रचार|campaign|सियासी|सियासत|राजनीति|politics|political|विपक्ष|opposition|मंत्रिमंडल|cabinet| बिल |\\bbill\\b|"
     "election commission|चुनाव आयोग|gyanesh|ज्ञानेश|विधायक|\\bmla\\b|सांसद|\\bmp\\b",
     "modi|मोदी|rahul|राहुल|yogi|योगी|akhilesh|अखिलेश|nitish|नीतीश|tejashwi|तेजस्वी|kejriwal|केजरीवाल|mamata|ममता|amit shah|अमित शाह|"
     "owaisi|ओवैसी|chandrashekhar|चंद्रशेखर|azam khan|आजम|sonia|सोनिया|priyanka|प्रियंका|kharge|खरगे|mayawati|मायावती|shivpal|शिवपाल|"
     "sharad pawar|शरद पवार|nadda|नड्डा|sarkar|सरकार|government|govt|मंत्री|minister|\\bcm\\b|मुख्यमंत्री|\\bpm\\b|प्रधानमंत्री|नेता|"
     "राज्यपाल|governor|president|राष्ट्रपति|panchayat|पंचायत|nitin nabin|नितिन नबीन"),
    ("religion", "Religion & festivals", "धर्म और त्योहार",
     "मंदिर|temple|पूजा|puja|pooja|आरती|aarti|महाकुंभ|कुंभ|kumbh|कथा|katha|रामकथा|ram katha|ज्योतिष|astrology|राशिफल|rashifal|horoscope|"
     "भगवान|bhagwan|महादेव|हनुमान|hanuman|श्रीराम|shri ram|परिक्रमा|तीर्थ|pilgrim|प्रेमानंद|premanand|bageshwar|बागेश्वर|"
     "dhirendra shastri|धीरेंद्र शास्त्री|अनिरुद्धाचार्य|devkinandan|देवकीनंदन|भक्ति|bhakti|श्रद्धालु|devotee|एकादशी|vastu|वास्तु|"
     "गुरु नानक|guru nanak|गोवर्धन|govardhan|धनतेरस|dhanteras|भाई दूज|bhai dooj|काली पूजा|kali puja|गंगा आरती|छठ पूजा|chhath puja",
     "diwali|दिवाली|दीपावली|दीपोत्सव|deepotsav|chhath|छठ|navratri|नवरात्र|त्योहार|festival|धर्म|धार्मिक|अयोध्या|ayodhya|बाबा|संत|saint|आस्था"),
    ("sports", "Sports", "खेल",
     "cricket|क्रिकेट|\\bipl\\b|\\bt20\\b|\\bodi\\b|world cup|वर्ल्ड कप|विश्व कप|\\bbcci\\b|kohli|कोहली|rohit sharma|रोहित शर्मा|team india|"
     "टीम इंडिया|football|फुटबॉल|olympic|ओलंपिक|hockey|हॉकी|kabaddi|कबड्डी|tennis|chess|शतरंज|century|सेंचुरी|शतक|wicket|विकेट|"
     "bumrah|shubman|jadeja|suryakumar|सूर्यकुमार|dhoni|धोनी|gambhir|गंभीर|test match|टेस्ट मैच|asia cup|एशिया कप|siraj|सिराज|ronaldo|messi",
     "match|मैच|खिलाड़ी|player|stadium|स्टेडियम|medal|मेडल|खेल"),
    ("entertainment", "Entertainment", "मनोरंजन",
     "bollywood|बॉलीवुड|फिल्म|फ़िल्म|film\\b|films\\b|movie|मूवी|actor|actress|अभिनेता|अभिनेत्री|bigg boss|बिग बॉस|box office|बॉक्स ऑफिस|"
     "trailer|ट्रेलर|web series|\\bott\\b|netflix|singer|सिंगर|गायक|गाना|गाने|song\\b|concert|कॉन्सर्ट|salman|सलमान|shah ?rukh|शाहरुख|"
     "aamir|आमिर|akshay kumar|अक्षय|ranbir|रणबीर|alia|आलिया|deepika|दीपिका|katrina|कैटरीना|janhvi|जान्हवी|shraddha|श्रद्धा|"
     "kangana|कंगना|tiger shroff|टाइगर श्रॉफ|pawan singh|पवन सिंह|bhojpuri|भोजपुरी|dharmendra|धर्मेंद्र|amitabh|अमिताभ|diljit|दिलजीत|"
     "ramayana movie|iffi|cinema|सिनेमा",
     "star|स्टार|celebrity|सेलिब्रिटी|kapoor|कपूर|dance|डांस|wedding look|रेड कार्पेट"),
    ("business", "Business & money", "बिज़नेस और पैसा",
     "share market|शेयर बाजार|शेयर|sensex|सेंसेक्स|nifty|निफ्टी|gold rate|gold price|सोने|सोना|चांदी|silver price|petrol|पेट्रोल|diesel|डीजल|"
     "बजट|budget|\\bgdp\\b|\\brbi\\b|महंगाई|inflation|pay commission|वेतन आयोग|salary|सैलरी|pension|पेंशन|\\bgst\\b|जीएसटी|income tax|"
     "\\bemi\\b|\\bipo\\b|adani|अडानी|ambani|अंबानी|tariff|टैरिफ|निवेश|investment|rupee|रुपया|crypto|bitcoin|\\bepfo\\b|loan|लोन",
     "economy|अर्थव्यवस्था|business|बिज़नेस|बिजनेस|बैंक|bank|दाम|कीमत|price|tax|टैक्स|tata|टाटा|कंपनी|company"),
    ("weather", "Weather & pollution", "मौसम और प्रदूषण",
     "मौसम|weather|बारिश|rainfall|ठंड|cold wave|शीतलहर|कोहरा|fog\\b|snowfall|बर्फबारी|heatwave| लू |\\baqi\\b|pollution|प्रदूषण|smog|"
     "स्मॉग|पराली|stubble|\\bgrap\\b|cyclone|चक्रवात|monsoon|मानसून|\\bimd\\b|ग्लेशियर",
     "rain|तूफान|storm|गर्मी|सर्दी|तापमान|temperature|हवा"),
    ("health", "Health & lifestyle", "सेहत और लाइफ़स्टाइल",
     "health|हेल्थ|स्वास्थ्य|सेहत|doctor|डॉक्टर|बीमारी|disease|cancer|कैंसर|diabetes|डायबिटीज|heart attack|हार्ट अटैक|yoga| योग |योगा|योगासन|diet|डाइट|"
     "weight loss|fitness|फिटनेस|virus|वायरस|vaccine|वैक्सीन|medicine|दवा|nutrition|lifestyle|लाइफस्टाइल",
     "hospital|अस्पताल|इलाज|treatment|food|खाना|recipe"),
    ("tech", "Tech, science & education", "टेक, विज्ञान और शिक्षा",
     "\\bisro\\b|इसरो|\\bnasa\\b|अंतरिक्ष|\\bai\\b|artificial intelligence|chatgpt|iphone|आईफोन|smartphone|स्मार्टफोन|technology|टेक्नोलॉजी|"
     "science|विज्ञान|satellite|सैटेलाइट|परीक्षा|exam|\\bcbse\\b|\\bneet\\b|\\bjee\\b|\\bugc\\b|upsc|यूपीएससी|\\bssc\\b|भर्ती|recruitment|"
     "नौकरी|\\bjobs?\\b|university|यूनिवर्सिटी|iit\\b|masterclass|मास्टरक्लास",
     "internet|इंटरनेट|\\bupi\\b|result|रिजल्ट|education|शिक्षा|student|छात्र|school|स्कूल|space"),
    ("civic", "Civic & local issues", "नागरिक और स्थानीय मुद्दे",
     "नगर निगम|municipal|हड़ताल|strike|जलभराव|waterlogging|गड्ढे|pothole|कचरा|garbage|बिजली कटौती|power cut|पानी की किल्लत|"
     "ट्रैफिक जाम|traffic jam|टोल|toll|सड़क धंस|road cave|अतिक्रमण|encroachment|मेट्रो|metro|flyover|फ्लाईओवर|किसान|farmer|आंदोलन|protest|प्रदर्शन",
     "सड़क|road|पानी|water|बिजली|electricity|जाम|traffic|ट्रेन|train|रेलवे|railway| बस |bus\\b|अस्पताल"),
]
# extra: viral as fallback only
VIRAL = "viral|वायरल|social media|सोशल मीडिया|trending|ट्रेंडिंग|instagram|reel|रील|influencer|youtuber|funny|मज़ेदार|अजब|गजब|अनोखा|stunt|स्टंट|snake|सांप|अजगर|cobra|कोबरा|wildlife|जानवर|animal"
BULLETIN = "top news|top headlines|headlines|हेडलाइंस|बुलेटिन|bulletin|superfast|सुपरफास्ट|100 news|100 खबरें|शतक खबरें|fatafat|फटाफट|ताजा खबरें|ताज़ा खबरें|बड़ी खबरें|दिनभर की खबरें|live tv|morning news|evening news|night news|news updates"

TOPIC_NAMES = ([("bulletin", "Live bulletins & headlines", "लाइव बुलेटिन और हेडलाइंस")] + [(k, en, hi) for k, en, hi, _, _ in TOPICS]
               + [("viral", "Viral & social media", "वायरल और सोशल मीडिया"), ("other", "Other", "अन्य")])

# ---------- places: state -> names (Hindi and English, cities and districts included) ----------
PLACES = {
    "Uttar Pradesh": "uttar pradesh|उत्तर प्रदेश|\\bup\\b|यूपी|lucknow|लखनऊ|kanpur|कानपुर|varanasi|वाराणसी|banaras|बनारस|kashi|काशी|prayagraj|प्रयागराज|"
                     "agra|आगरा|meerut|मेरठ|ghaziabad|गाजियाबाद|noida|नोएडा|greater noida|gorakhpur|गोरखपुर|ayodhya|अयोध्या|bareilly|बरेली|"
                     "aligarh|अलीगढ़|moradabad|मुरादाबाद|saharanpur|सहारनपुर|jhansi|झांसी|mathura|मथुरा|vrindavan|वृंदावन|rampur|रामपुर|"
                     "azamgarh|आजमगढ़|sultanpur|सुल्तानपुर|bahraich|बहराइच|sambhal|संभल|muzaffarnagar|मुजफ्फरनगर|hapur|हापुड़|"
                     "firozabad|फिरोजाबाद|etawah|इटावा|kannauj|कन्नौज|amethi|अमेठी|raebareli|रायबरेली|unnao|उन्नाव|hardoi|हरदोई|"
                     "sitapur|सीतापुर|lakhimpur|लखीमपुर|gonda|गोंडा|basti|बस्ती|deoria|देवरिया|ballia|बलिया|mirzapur|मिर्जापुर|"
                     "jaunpur|जौनपुर|ghazipur|गाजीपुर|mau\\b|मऊ|chandauli|चंदौली|bulandshahr|बुलंदशहर|shahjahanpur|शाहजहांपुर|"
                     "badaun|बदायूं|etah|एटा|mainpuri|मैनपुरी|farrukhabad|फर्रुखाबाद|kushinagar|कुशीनगर|maharajganj|महाराजगंज|purvanchal|पूर्वांचल",
    "Bihar": "bihar|बिहार|patna|पटना|gaya|गया\\b|muzaffarpur|मुजफ्फरपुर|bhagalpur|भागलपुर|darbhanga|दरभंगा|purnia|पूर्णिया|begusarai|बेगूसराय|"
             "mokama|मोकामा|nalanda|नालंदा|chhapra|छपरा|siwan|सीवान|ara\\b|आरा|bettiah|बेतिया|motihari|मोतिहारी|sitamarhi|सीतामढ़ी|"
             "vaishali|वैशाली|saharsa|सहरसा|katihar|कटिहार|nadwan|नदवां|buxar|बक्सर",
    "Delhi": "delhi|दिल्ली|\\bncr\\b|एनसीआर|ramlila maidan|रामलीला मैदान|yamuna|यमुना|chandni chowk|चांदनी चौक|okhla|ओखला|ito\\b|"
             "rohini|रोहिणी|dwarka|द्वारका|shaheen bagh|शाहीन बाग",
    "Maharashtra": "maharashtra|महाराष्ट्र|mumbai|मुंबई|pune|पुणे|nagpur|नागपुर|nashik|नासिक|thane|ठाणे|aurangabad|औरंगाबाद|akola|अकोला|solapur|सोलापुर",
    "Rajasthan": "rajasthan|राजस्थान|jaipur|जयपुर|jodhpur|जोधपुर|udaipur|उदयपुर|kota|कोटा|ajmer|अजमेर|bikaner|बीकानेर|alwar|अलवर|pushkar|पुष्कर",
    "Madhya Pradesh": "madhya pradesh|मध्य प्रदेश|\\bmp\\b news|bhopal|भोपाल|indore|इंदौर|gwalior|ग्वालियर|jabalpur|जबलपुर|ujjain|उज्जैन|satna|सतना|rewa|रीवा|sagar|सागर",
    "Gujarat": "gujarat|गुजरात|ahmedabad|अहमदाबाद|surat|सूरत|vadodara|वडोदरा|rajkot|राजकोट|gandhinagar|गांधीनगर",
    "West Bengal": "west bengal|पश्चिम बंगाल|bengal|बंगाल|kolkata|कोलकाता|howrah|हावड़ा|siliguri|सिलीगुड़ी|murshidabad|मुर्शिदाबाद",
    "Punjab": "punjab|पंजाब|amritsar|अमृतसर|ludhiana|लुधियाना|jalandhar|जालंधर|chandigarh|चंडीगढ़|mohali|मोहाली",
    "Haryana": "haryana|हरियाणा|gurugram|गुरुग्राम|gurgaon|गुड़गांव|faridabad|फरीदाबाद|rohtak|रोहतक|panipat|पानीपत|hisar|हिसार|sonipat|सोनीपत",
    "Jammu & Kashmir": "jammu|जम्मू|kashmir|कश्मीर|srinagar|श्रीनगर|kulgam|कुलगाम|anantnag|अनंतनाग|baramulla|बारामूला|pahalgam|पहलगाम|ladakh|लद्दाख",
    "Uttarakhand": "uttarakhand|उत्तराखंड|dehradun|देहरादून|haridwar|हरिद्वार|rishikesh|ऋषिकेश|nainital|नैनीताल|kedarnath|केदारनाथ|badrinath|बद्रीनाथ",
    "Himachal Pradesh": "himachal|हिमाचल|shimla|शिमला|manali|मनाली|kullu|कुल्लू|dharamshala|धर्मशाला",
    "Jharkhand": "jharkhand|झारखंड|ranchi|रांची|jamshedpur|जमशेदपुर|dhanbad|धनबाद|bokaro|बोकारो",
    "Chhattisgarh": "chhattisgarh|छत्तीसगढ़|raipur|रायपुर|bastar|बस्तर|bilaspur|बिलासपुर|durg|दुर्ग",
    "Odisha": "odisha|ओडिशा|bhubaneswar|भुवनेश्वर|puri\\b|पुरी|cuttack|कटक",
    "Assam & North-East": "assam|असम|guwahati|गुवाहाटी|manipur|मणिपुर|imphal|इंफाल|arunachal|अरुणाचल|meghalaya|मेघालय|mizoram|मिजोरम|nagaland|नागालैंड|tripura|त्रिपुरा|sikkim|सिक्किम",
    "Karnataka": "karnataka|कर्नाटक|bengaluru|bangalore|बेंगलुरु|बेंगलुरू|mysuru|मैसूर|kalaburagi|कलबुर्गी|hubli|हुबली",
    "Tamil Nadu": "tamil nadu|तमिलनाडु|chennai|चेन्नई|madurai|मदुरै|coimbatore|कोयंबटूर|stalin|स्टालिन",
    "Kerala": "kerala|केरल|keralam|केरलम|kochi|कोच्चि|thiruvananthapuram|तिरुवनंतपुरम",
    "Telangana & Andhra": "telangana|तेलंगाना|hyderabad|हैदराबाद|andhra|आंध्र|visakhapatnam|विशाखापत्तनम|vijayawada|विजयवाड़ा|amaravati|अमरावती",
    "Goa": "\\bgoa\\b|गोवा",
}
# national stories that happen to name a place (Parliament in Delhi, a national leader's rally) stay National,
# unless the story itself is local (accident, crime, civic issue)
NATIONAL = "संसद|parliament|लोकसभा|राज्यसभा|lok sabha|rajya sabha|delimitation|परिसीमन|election commission|चुनाव आयोग|supreme court|सुप्रीम कोर्ट|pm modi|प्रधानमंत्री|india bloc|इंडिया गठबंधन|cabinet|मोदी कैबिनेट"
LOCAL_WORDS = "गांव|गाँव|village|जिले|ज़िले|district|थाना|थाने|कस्बे|मोहल्ले|नगर निगम|municipal|ग्राम|block|तहसील"


def _norm(t: str) -> str:
    return " " + re.sub(r"[\s|,.:;!?'\"()\[\]{}@/\\\-–—…‘’“”₹*+=<>~^&%$]+", " ", (t or "").lower()) + " "


def _rx(words: str) -> re.Pattern:
    return re.compile("|".join(f"(?:{w})" for w in words.lower().split("|") if w), re.I)


_T = [(k, _rx(strong), _rx(weak)) for k, _, _, strong, weak in TOPICS]
_VIRAL, _BULL = _rx(VIRAL), _rx(BULLETIN)
_PLACES = [(state, _rx(words)) for state, words in PLACES.items()]
_LOCAL = _rx(LOCAL_WORDS)
_NAT = _rx(NATIONAL)
_HASH = re.compile(r"#\S+")


def _clean(title: str) -> str:
    t = _NOISE.sub(" ", title or "")
    return t


def classify(title: str) -> tuple[str, str, str | None]:
    """(topic, geo, state). geo: local | national | world."""
    raw = title or ""
    cleaned = _clean(raw)
    text = _norm(_HASH.sub(lambda m: " " + m.group(0)[1:] + " ", cleaned))       # keep hashtag words, drop the #
    scores = {}
    for k, strong, weak in _T:
        s = 3 * len({m.group(0) for m in strong.finditer(text)}) + len({m.group(0) for m in weak.finditer(text)})
        if s:
            scores[k] = s
    order = [k for k, *_ in TOPICS]
    topic = max(scores, key=lambda k: (scores[k], -order.index(k))) if scores else None
    best = scores.get(topic, 0)
    bull = _BULL.search(_norm(raw))
    if bull and (best < 3 or len([k for k, s in scores.items() if s >= 3]) >= 3):
        topic = "bulletin"                    # a round-up of many stories
    if not topic:
        topic = "viral" if _VIRAL.search(_norm(raw)) else "other"
    # place
    full = _norm(raw)
    state = next((st for st, rx in _PLACES if rx.search(full)), None)
    if topic == "world" or (scores.get("world", 0) >= 3 and not state):
        geo = "world"
    elif (state or _LOCAL.search(full)) and not (_NAT.search(full) and topic not in ("accident", "crime", "civic", "weather")):
        geo = "local"
    else:
        geo = "national"
    return topic, geo, state


def topic_of(title: str) -> str:
    return classify(title)[0]
