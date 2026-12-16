import re
"""Topic of a video from its title: keyword rules in Hindi and English, checked in this order
(the first topic whose words appear wins). Runs on the server only; no outside service.
Live bulletins with many stories are their own group; titles with none of the words are "other"."""
TOPICS = [
 ("sports", "Sports", "खेल", r"cricket|क्रिकेट|\bipl\b|kohli|कोहली|rohit sharma|रोहित शर्मा|\bt20\b|odi\b|world cup|वर्ल्ड कप|विश्व कप|\bbcci\b|football|फुटबॉल|olympic|ओलंपिक|hockey|हॉकी|\bmatch\b|मैच|gambhir|गंभीर|dhoni|धोनी|team india|टीम इंडिया|neeraj chopra|wpl|kabaddi|कबड्डी|tennis|chess|शतरंज|cricketer|क्रिकेटर|bumrah|shubman|gill\b|jadeja|सूर्यकुमार|suryakumar|asia cup|एशिया कप|century|सेंचुरी|शतक लगा|siraj|सिराज|vs new zealand|test match|टेस्ट मैच|vaibhav suryavanshi|वैभव"),
 ("entertainment", "Entertainment", "मनोरंजन", r"bollywood|बॉलीवुड|salman|सलमान|shah ?rukh|शाहरुख|srk\b|aamir|आमिर|akshay kumar|अक्षय|film\b|films\b|फिल्म|फ़िल्म|movie|मूवी|actress|अभिनेत्री|actor|अभिनेता|bigg boss|बिग बॉस|ranbir|रणबीर|alia|आलिया|deepika|दीपिका|katrina|कैटरीना|janhvi|जान्हवी|shraddha|श्रद्धा|kapoor|कपूर|box office|बॉक्स ऑफिस|trailer|ट्रेलर|song\b|गाना|गाने|singer|सिंगर|गायक|celebrity|सेलिब्रिटी|kangana|कंगना|ramayana movie|pawan singh|पवन सिंह|bhojpuri|भोजपुरी|dharmendra|धर्मेंद्र|amitabh|अमिताभ|web series|ott\b|netflix|anupamaa|tv actress|wedding look|रेड कार्पेट|concert|कॉन्सर्ट|cinema|सिनेमा|iffi|ramayana|रामायण|sahitya|साहित्य|diljit|दिलजीत|dhurandhar|धुरंधर"),
 ("religion", "Religion & astrology", "धर्म और ज्योतिष", r"मंदिर|temple|पूजा|puja|pooja|आरती|aarti|धर्म\b|धार्मिक|प्रभु|भगवान|bhagwan|राम मंदिर|ram mandir|महाकुंभ|kumbh|कुंभ|ज्योतिष|astrology|राशिफल|rashifal|horoscope|राशि\b|diwali|दिवाली|दीपावली|दीपोत्सव|deepotsav|chhath|छठ|navratri|नवरात्र|त्योहार|festival|ekadashi|एकादशी|शिव\b|shiv\b|महादेव|hanuman|हनुमान|krishna|कृष्ण|ganga aarti|गंगा आरती|bageshwar|बागेश्वर|premanand|प्रेमानंद|kalki|कथा|katha|devkinandan|देवकीनंदन|vastu|वास्तु|तीर्थ|pilgrim|yatra\b|यात्रा|saint|संत|बाबा|baba\b|guru nanak|गुरु नानक|bhakti|भक्ति|kali puja|काली पूजा|govardhan|गोवर्धन|bhai dooj|भाई दूज|dhanteras|धनतेरस|ayodhya|अयोध्या|श्रीराम|shri ram|परिक्रमा|भक्त|आस्था|sanskrit|संस्कृत"),
 ("business", "Business & money", "बिज़नेस और पैसा", r"share market|शेयर|sensex|सेंसेक्स|nifty|निफ्टी|stock|स्टॉक|gold rate|gold price|सोने|सोना|चांदी|silver price|petrol|पेट्रोल|diesel|डीजल|बजट|budget|\bgdp\b|\brbi\b|bank\b|बैंक|महंगाई|inflation|economy|अर्थव्यवस्था|business|बिज़नेस|बिजनेस|pay commission|वेतन आयोग|salary|सैलरी|pension|पेंशन|\btax\b|टैक्स|\bgst\b|जीएसटी|price hike|दाम|कीमत|loan|लोन|emi\b|\bipo\b|adani|अडानी|ambani|अंबानी|tata\b|टाटा|tariff|टैरिफ|investment|निवेश|epfo|\bpf\b|rupee|रुपया|crypto|bitcoin"),
 ("weather", "Weather & pollution", "मौसम और प्रदूषण", r"मौसम|weather|बारिश|rain\b|rainfall|ठंड|cold wave|शीतलहर|fog\b|कोहरा|kohra|snowfall|बर्फबारी|heatwave|गर्मी|\baqi\b|pollution|प्रदूषण|smog|स्मॉग|पराली|stubble|grap\b|cyclone|चक्रवात|तूफान|storm|monsoon|मानसून|imd\b|झाग"),
 ("accident", "Accidents & disasters", "हादसे और आपदा", r"हादसा|हादसे|accident|एक्सीडेंट|दुर्घटना|आग\b|fire\b|blaze|भीषण आग|crash|क्रैश|collapse|ढह|गिरा|derail|बेपटरी|flood|बाढ़|भूकंप|earthquake|landslide|भूस्खलन|explosion|धमाका|blast\b|ब्लास्ट|stampede|भगदड़|drown|डूब|cylinder|सिलेंडर"),
 ("crime", "Crime & law", "अपराध और कानून", r"हत्या|murder|कत्ल|क़त्ल|rape|रेप|दुष्कर्म|बलात्कार|गिरफ्तार|गिरफ़्तार|arrest|police|पुलिस|crime|क्राइम|अपराध|court|कोर्ट|अदालत|supreme court|सुप्रीम कोर्ट|high court|हाईकोर्ट|\bcbi\b|\bed\b raid|ed raid|छापा|raid|रेड\b|encounter|एनकाउंटर|gang\b|गैंग|gangster|गैंगस्टर|fraud|ठगी|धोखाधड़ी|scam|घोटाला|smuggling|तस्करी|kidnap|अपहरण|loot|लूट|चोरी|theft|jail|जेल|fir\b|एफआईआर|mob lynching|पथराव|बवाल|counterfeit|नकली|dowry|दहेज|cyber|साइबर|bulldozer|बुलडोजर|गुंडागर्दी|सजा|sentence|verdict|फैसला|मारपीट|हमला|फायरिंग|firing|जहर|poison|drugs|ड्रग्स|लाठी|murder case|godhra|गोधरा|khalistan|खालिस्तान"),
 ("security", "Defence & terror", "रक्षा और आतंकवाद", r"army|सेना|फौज|military|सैन्य|terror|आतंक|आतंकी|आतंकवादी|jaish|जैश|lashkar|लश्कर|militant|उग्रवादी|naxal|नक्सल|maoist|माओवादी|\bbsf\b|\bcrpf\b|jawan|जवान|soldier|सैनिक|agniveer|अग्निवीर|operation\b|ऑपरेशन|drone|ड्रोन|missile|मिसाइल|air force|वायुसेना|navy|नौसेना|defence|defense|रक्षा|border|बॉर्डर|सीमा|ceasefire|सीजफायर|loc\b|kulgam|pahalgam|पहलगाम|surgical"),
 ("world", "World", "दुनिया", r"america|अमेरिका|\busa?\b|trump|ट्रंप|ट्रम्प|biden|pakistan|पाकिस्तान|pak\b|pok\b|china|चीन|russia|रूस|putin|पुतिन|ukraine|यूक्रेन|israel|इजरायल|इज़राइल|इजराइल|iran\b|ईरान|gaza|गाजा|hamas|हमास|bangladesh|बांग्लादेश|nepal|नेपाल|afghanistan|अफगानिस्तान|taliban|तालिबान|netanyahu|नेतन्याहू|shehbaz|शहबाज|munir|मुनीर|world war|विश्व युद्ध|\bwar\b|युद्ध|\bun\b|united nations|g20|nato|canada|कनाडा|britain|uk\b|london|dubai|saudi|सऊदी|sri lanka|श्रीलंका|japan|जापान|korea|कोरिया|europe|यूरोप|international|अंतरराष्ट्रीय|yemen|यमन|mamdani|ममदानी|indian ocean|हिन्द महासागर|asia power|दूतावास|embassy"),
 ("politics", "Politics & elections", "राजनीति और चुनाव", r"election|चुनाव|इलेक्शन|\bbjp\b|भाजपा|बीजेपी|congress|कांग्रेस|modi|मोदी|rahul|राहुल|yogi|योगी|akhilesh|अखिलेश|nitish|नीतीश|tejashwi|तेजस्वी|kejriwal|केजरीवाल|mamata|ममता|amit shah|अमित शाह|parliament|संसद|लोकसभा|lok sabha|rajya sabha|राज्यसभा|vidhan sabha|विधानसभा|सरकार|government|govt|मंत्री|minister|\bcm\b|मुख्यमंत्री|\bpm\b|प्रधानमंत्री|vote|वोट|voter|मतदाता|rally|रैली|delimitation|परिसीमन|\bsir\b|एसआईआर|owaisi|ओवैसी|samajwadi|सपा\b|\bsp\b|bsp|बसपा|mayawati|मायावती|\baap\b|tmc\b|rjd\b|jdu\b|nda\b|india bloc|इंडिया गठबंधन|गठबंधन|alliance|opposition|विपक्ष|sonia|सोनिया|priyanka|प्रियंका|kharge|खरगे|azam khan|आजम|panchayat|पंचायत|neta|नेता|सियासी|सियासत|political|politics|राजनीति|bill\b|बिल\b|gyanesh|ज्ञानेश|election commission|चुनाव आयोग|mla\b|विधायक|सांसद|\bmp\b|governor|राज्यपाल|president|राष्ट्रपति|नड्डा|nadda|shivpal|शिवपाल|imran masood|इमरान मसूद|ambedkar|अंबेडकर|chandrashekhar|चंद्रशेखर"),
 ("health", "Health & lifestyle", "सेहत और लाइफ़स्टाइल", r"health|हेल्थ|स्वास्थ्य|सेहत|doctor|डॉक्टर|बीमारी|disease|cancer|कैंसर|diabetes|डायबिटीज|heart attack|हार्ट अटैक|yoga|योग\b|diet|डाइट|weight loss|वजन|fitness|फिटनेस|lifestyle|लाइफस्टाइल|virus|वायरस|vaccine|वैक्सीन|hospital|अस्पताल|medicine|दवा|skin|hair|बाल\b|food\b|खाना|recipe|nutrition"),
 ("tech", "Tech, science & education", "टेक, विज्ञान और शिक्षा", r"\bisro\b|इसरो|\bnasa\b|space|अंतरिक्ष|\bai\b|artificial intelligence|chatgpt|iphone|आईफोन|smartphone|स्मार्टफोन|mobile phone|technology|टेक्नोलॉजी|tech\b|टेक\b|science|विज्ञान|satellite|सैटेलाइट|internet|इंटरनेट|\bupi\b|exam|परीक्षा|result\b|रिजल्ट|education|शिक्षा|student|छात्र|board exam|cbse|neet|jee\b|ugc|upsc|यूपीएससी|ssc\b|recruitment|भर्ती|job\b|jobs\b|नौकरी|masterclass|मास्टरक्लास|university|यूनिवर्सिटी"),
 ("viral", "Viral & social media", "वायरल और सोशल मीडिया", r"viral|वायरल|social media|सोशल मीडिया|trending|ट्रेंडिंग|instagram|reel\b|रील|influencer|इन्फ्लुएंसर|youtuber|यूट्यूबर|funny|मज़ेदार|अजब|गजब|अनोखा|snake|सांप|अजगर|python|wildlife|जानवर|animal|good news|प्रेरक"),
]
BULLETIN = r"live tv|top news|top headlines|headlines|हेडलाइंस|बुलेटिन|bulletin|superfast|सुपरफास्ट|news live|breaking news live|100 news|100 खबरें|शतक|fatafat|फटाफट|taaza|ताजा खबर|latest news live|hindi news live|aaj ki badi khabar|बड़ी खबरें|news updates live|morning news|evening news|night news|दिनभर की खबरें"
# Fast matching: every keyword becomes plain text ("\b" = a space at a word edge) and each topic's
# keywords are merged into one prefix-tree pattern, so a title is scanned once per topic.
_PUNCT = re.compile(r"[\s|,.:;!?'\"()\[\]{}#@/\\\-–—…‘’“”₹*+=<>~^&%$]+")


def _words(pattern: str) -> list[str]:
    out = []
    for alt in pattern.lower().split("|"):
        alt = alt.replace("\\b", " ")
        alts = [alt.replace(" ?", " "), alt.replace(" ?", "")] if " ?" in alt else [alt]
        out += [re.sub(r" +", " ", a) for a in alts if a.strip()]
    return out


def _trie_regex(words: list[str]) -> re.Pattern:
    trie: dict = {}
    for w in words:
        node = trie
        for ch in w:
            node = node.setdefault(ch, {})
        node[""] = True

    def build(node) -> str:
        end = "" in node
        alts = [re.escape(ch) + build(child) for ch, child in sorted(node.items()) if ch != ""]
        if not alts:
            return ""
        body = alts[0] if len(alts) == 1 else "(?:" + "|".join(alts) + ")"
        return f"(?:{body})?" if end else body

    return re.compile(build(trie))


_C = [(k, _trie_regex(_words(p))) for k, en, hi, p in TOPICS]
_B = _trie_regex(_words(BULLETIN))
TOPIC_NAMES = [("bulletin", "Live bulletins & headlines", "लाइव बुलेटिन और हेडलाइंस")] + [(k, en, hi) for k, en, hi, _ in TOPICS] + [("other", "Other", "अन्य")]


def topic_of(title: str) -> str:
    t = " " + _PUNCT.sub(" ", (title or "").lower()) + " "
    if _B.search(t):
        return "bulletin"
    for k, rx in _C:
        if rx.search(t):
            return k
    return "other"
