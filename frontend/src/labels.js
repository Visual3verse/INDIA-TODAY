// Plain-language names for measures, platforms and raw Shareablee metrics, in English and Hindi.
import { compact, pct } from './format.js';

export const MEASURE = {
  followers: ['Followers', 'फ़ॉलोअर्स', 'Facebook, Instagram, X followers + YouTube subscribers', 'फ़ेसबुक, इंस्टाग्राम, X फ़ॉलोअर्स + यूट्यूब सब्सक्राइबर'],
  interactions: ['Interactions', 'इंटरैक्शन', 'Likes, comments, shares and other actions on posts', 'पोस्ट पर लाइक, कमेंट, शेयर और दूसरी प्रतिक्रियाएँ'],
  video_views: ['Video views', 'वीडियो व्यूज़', 'FB video views + IG reel views + X video views + YouTube views', 'FB वीडियो व्यूज़ + IG रील व्यूज़ + X वीडियो व्यूज़ + यूट्यूब व्यूज़'],
  posts: ['Posts', 'पोस्ट', 'Posts, reels and videos published in the month', 'महीने में डाली गई पोस्ट, रील और वीडियो'],
  per_post: ['Interactions per post', 'प्रति पोस्ट इंटरैक्शन', 'Interactions ÷ posts', 'इंटरैक्शन ÷ पोस्ट'],
  per_1k: ['Interactions per 1,000 followers', 'प्रति 1,000 फ़ॉलोअर्स इंटरैक्शन', 'How engaged the audience is, whatever its size', 'ऑडियंस कितनी जुड़ी है, चाहे वह छोटी हो या बड़ी'],
};
export const RATIO = new Set(['per_post', 'per_1k']);

export const PLATFORM = {
  all: ['All platforms', 'सभी प्लेटफ़ॉर्म'],
  Facebook: ['Facebook', 'फ़ेसबुक'],
  Instagram: ['Instagram', 'इंस्टाग्राम'],
  Twitter: ['X (Twitter)', 'X (ट्विटर)'],
  YouTube: ['YouTube', 'यूट्यूब'],
};
// Fixed platform colours (validated for colour-blind separation). Red is kept for our channel only.
export const PLATFORM_COLOR = { Facebook: '#3E6FA8', Instagram: '#8A5FA8', Twitter: '#111111', YouTube: '#C08A2E' };
// Competitor line order: black, then muted colours, never red.
export const SERIES = ['#111111', '#3E6FA8', '#C08A2E', '#2F9A7E', '#8A5FA8'];
export const RED = '#CB0F22';
export const OTHER = '#A1A1AA';

const M = {
  'Actions (Total) FB': ['Facebook interactions', 'फ़ेसबुक इंटरैक्शन'],
  'Actions (Total) IG': ['Instagram interactions', 'इंस्टाग्राम इंटरैक्शन'],
  'Actions (Total) X': ['X interactions', 'X इंटरैक्शन'],
  'Carousel (Likes) IG': ['Instagram carousel likes', 'इंस्टाग्राम कैरोसेल लाइक'],
  'Channel Views (Total)': ['YouTube channel views', 'यूट्यूब चैनल व्यूज़'],
  'Comments (Total) YouTube': ['YouTube comments', 'यूट्यूब कमेंट'],
  'Followers FB': ['Facebook followers', 'फ़ेसबुक फ़ॉलोअर्स'],
  'Followers IG': ['Instagram followers', 'इंस्टाग्राम फ़ॉलोअर्स'],
  'Followers X': ['X followers', 'X फ़ॉलोअर्स'],
  'Likes (Total) IG': ['Instagram likes', 'इंस्टाग्राम लाइक'],
  'Likes (Total) YouTube': ['YouTube likes', 'यूट्यूब लाइक'],
  'Media (Total) IG': ['Instagram posts', 'इंस्टाग्राम पोस्ट'],
  'Native Video (Total) FB': ['Facebook videos posted', 'फ़ेसबुक पर डाले गए वीडियो'],
  'Native Video Views (Lifetime Total) FB': ['Facebook video views', 'फ़ेसबुक वीडियो व्यूज़'],
  'Posts (Total) FB': ['Facebook posts', 'फ़ेसबुक पोस्ट'],
  'Posts (Total) X': ['X posts', 'X पोस्ट'],
  'Reel Views (Total)': ['Instagram reel views', 'इंस्टाग्राम रील व्यूज़'],
  'Reels (Total) IG': ['Instagram reels posted', 'इंस्टाग्राम पर डाली गई रील'],
  'Reels Plays': ['Facebook reel plays', 'फ़ेसबुक रील प्ले'],
  'Reposts (Total) X': ['X reposts', 'X रीपोस्ट'],
  'Shares (Total) FB': ['Facebook shares', 'फ़ेसबुक शेयर'],
  'Subscribers YouTube': ['YouTube subscribers', 'यूट्यूब सब्सक्राइबर'],
  'Unique Engaged Audience FB': ['People who engaged on Facebook', 'फ़ेसबुक पर जुड़े लोग'],
  'Unique Engaged Audience IG': ['People who engaged on Instagram', 'इंस्टाग्राम पर जुड़े लोग'],
  'Unique Engaged Audience X': ['People who engaged on X', 'X पर जुड़े लोग'],
  'Video (Total) IG': ['Instagram videos posted', 'इंस्टाग्राम पर डाले गए वीडियो'],
  'Video Posts (Total) X': ['X video posts', 'X वीडियो पोस्ट'],
  'Video Views (Total) X': ['X video views', 'X वीडियो व्यूज़'],
  'Videos (Total) YouTube': ['YouTube videos posted', 'यूट्यूब पर डाले गए वीडियो'],
  'Views (Total)': ['Instagram views (all)', 'इंस्टाग्राम व्यूज़ (कुल)'],
  'Views (Total) YouTube': ['YouTube video views', 'यूट्यूब वीडियो व्यूज़'],
};

const i = lang => (lang === 'hi' ? 1 : 0);
export const mName = (k, lang) => (MEASURE[k] ? MEASURE[k][i(lang)] : M[k] ? M[k][i(lang)] : k);
export const mHelp = (k, lang) => (MEASURE[k] ? MEASURE[k][2 + i(lang)] : k);
export const pName = (k, lang) => (PLATFORM[k] ? PLATFORM[k][i(lang)] : k);
export const short = n => (n || '').replace(/ \(IN\)$/, '');

/** Number with its unit, e.g. "1.2M" or "553 per post". */
export function val(k, v, lang) {
  if (v === null || v === undefined) return '–';
  if (k === 'per_post') return v.toLocaleString('en-US', { maximumFractionDigits: 0 });
  if (k === 'per_1k') return v.toLocaleString('en-US', { maximumFractionDigits: 0 });
  return compact(v, lang);
}

/** One plain sentence per fact from the server. */
export function sentence(f, ours, lang) {
  const P = short(ours), hi = lang === 'hi';
  const m = mName(f.measure, lang);
  const N = short(f.name);
  const was = f.prev_rank
    ? (f.prev_rank === f.rank ? (hi ? ' (पिछले महीने भी यही)' : ' (same as last month)')
      : (hi ? ` (पिछले महीने #${f.prev_rank})` : ` (${f.prev_rank > f.rank ? 'up' : 'down'} from #${f.prev_rank})`))
    : '';
  switch (f.t) {
    case 'rank': return hi ? `${m} में ${P} ${f.of} में से #${f.rank} पर है${was}।` : `${P} is #${f.rank} of ${f.of} on ${m.toLowerCase()}${was}.`;
    case 'lead': return hi ? `${P} सबसे आगे है: ${N} से ${f.pct}% ज़्यादा ${m}।` : `${P} leads: ${f.pct}% more ${m.toLowerCase()} than ${N}.`;
    case 'gap': return hi ? `${N} सबसे आगे है, ${P} से ${f.pct}% ज़्यादा ${m} के साथ।` : `${N} leads, with ${f.pct}% more ${m.toLowerCase()} than ${P}.`;
    case 'share': return hi ? `इस ग्रुप के कुल ${m} में ${P} का हिस्सा ${f.pct}% है।` : `${P} gets ${f.pct}% of all ${m.toLowerCase()} in this group.`;
    case 'best_platform': return hi ? `सबसे मज़बूत प्लेटफ़ॉर्म: ${pName(f.platform, lang)} (${f.of} में #${f.rank})।` : `Strongest platform: ${pName(f.platform, lang)} (#${f.rank} of ${f.of}).`;
    case 'worst_platform': return hi ? `सबसे कमज़ोर प्लेटफ़ॉर्म: ${pName(f.platform, lang)} (${f.of} में #${f.rank})।` : `Weakest platform: ${pName(f.platform, lang)} (#${f.rank} of ${f.of}).`;
    case 'change': return hi ? `पिछले महीने से ${m} ${pct(f.pct)} बदले।` : `${m} ${f.pct >= 0 ? 'up' : 'down'} ${Math.abs(f.pct)}% from last month.`;
    case 'mover': return hi ? `सबसे तेज़ बढ़त: ${N}, ${m} ${pct(f.pct)}।` : `Fastest riser: ${N}, ${m.toLowerCase()} up ${f.pct}%.`;
    default: return '';
  }
}

// ---- per-platform measures (no sums)
export const KPI = {
  followers: ['Followers', 'फ़ॉलोअर्स', 'People following the page (YouTube: subscribers)', 'पेज को फ़ॉलो करने वाले (यूट्यूब: सब्सक्राइबर)'],
  engagement: ['Engagement', 'एंगेजमेंट', 'Likes, comments, shares and other actions (YouTube: likes)', 'लाइक, कमेंट, शेयर और दूसरी प्रतिक्रियाएँ (यूट्यूब: लाइक)'],
  views: ['Video views', 'वीडियो व्यूज़', 'FB video views, IG reel views, X video views, YouTube views', 'FB वीडियो, IG रील, X वीडियो, यूट्यूब व्यूज़'],
  posts: ['Posts', 'पोस्ट', 'Posts published this month (YouTube: videos)', 'इस महीने की पोस्ट (यूट्यूब: वीडियो)'],
  eng_per_post: ['Engagement per post', 'प्रति पोस्ट एंगेजमेंट', 'How much each post earns', 'हर पोस्ट पर कितनी प्रतिक्रिया'],
  eng_rate: ['Engagement per 1,000 followers', 'प्रति 1,000 फ़ॉलोअर्स एंगेजमेंट', 'How active the audience is, whatever its size', 'ऑडियंस कितनी सक्रिय है'],
  views_per_post: ['Views per post', 'प्रति पोस्ट व्यूज़', 'Video views ÷ posts', 'वीडियो व्यूज़ ÷ पोस्ट'],
};
export const kName = (k, lang) => (KPI[k] ? KPI[k][lang === 'hi' ? 1 : 0] : k);
export const kHelp = (k, lang) => (KPI[k] ? KPI[k][lang === 'hi' ? 3 : 2] : k);
export const PSHORT = { Facebook: 'FB', Instagram: 'IG', Twitter: 'X', YouTube: 'YT' };

export function kVal(k, v, lang) {
  if (v === null || v === undefined) return '–';
  if (k === 'eng_per_post' || k === 'eng_rate' || k === 'views_per_post') {
    return v >= 1e4 ? compact(v, lang) : v.toLocaleString('en-US', { maximumFractionDigits: v < 10 ? 1 : 0 });
  }
  return compact(v, lang);
}

const times = x => (x >= 10 ? Math.round(x) : Math.round(x * 10) / 10);

/** One finding as a short sentence for leadership. */
export function finding(f, ours, lang) {
  const P = short(ours), N = short(f.name), hi = lang === 'hi';
  const pl = pName(f.p, lang), k = f.k ? kName(f.k, lang) : '', kl = k.toLowerCase();
  switch (f.t) {
    case 'lead': return hi ? `${pl} ${k} में हम नंबर 1 हैं — ${N} से ${f.pct}% आगे।` : `#1 on ${pl} ${kl}, ${f.pct}% ahead of ${N}.`;
    case 'reach': return hi ? `${pl} ${k} में नंबर 1 सिर्फ़ ${f.pct}% दूर (${N})।` : `${pl} ${kl}: only ${f.pct}% behind #1 (${N}). Within reach.`;
    case 'gap': return hi ? `${pl} ${k}: हम ${f.of} में #${f.rank}। ${N} के पास हमसे ${times(f.x)} गुना।` : `${pl} ${kl}: we are #${f.rank} of ${f.of}. ${N} has ${times(f.x)}× ours.`;
    case 'thin': return hi ? `${pl} ${k} में बढ़त कम है: ${N} सिर्फ़ ${f.pct}% पीछे।` : `${pl} ${kl}: our lead is thin, ${N} is only ${f.pct}% behind.`;
    case 'unengaged': return hi ? `${pl}: ऑडियंस बड़ी (#${f.r1}) पर प्रति फ़ॉलोअर एंगेजमेंट कम (#${f.r2}/${f.of})। कंटेंट फ़ॉलोअर्स को जोड़ नहीं पा रहा।` : `${pl}: big audience (#${f.r1}) but low engagement per follower (#${f.r2} of ${f.of}). Content is not activating followers.`;
    case 'volume': return hi ? `${pl}: हम बहुत पोस्ट करते हैं (#${f.r1}) पर हर पोस्ट कम कमाती है (#${f.r2}/${f.of})। मात्रा नहीं, गुणवत्ता पर ध्यान दें।` : `${pl}: we post a lot (#${f.r1}) but each post earns less than rivals (#${f.r2} of ${f.of}). Fewer, stronger posts.`;
    case 'underpost': return hi ? `${pl}: हमारी पोस्ट अच्छा करती हैं (प्रति पोस्ट #${f.r1}) पर हम कम पोस्ट करते हैं (#${f.r2})। ज़्यादा पोस्ट से फ़ायदा हो सकता है।` : `${pl}: our posts perform well (#${f.r1} per post) but we post less (#${f.r2}). More volume could pay off.`;
    case 'video': return hi ? `${pl}: ऑडियंस में #${f.r1} पर वीडियो व्यूज़ में #${f.r2}। वीडियो पहुँच पीछे है।` : `${pl}: #${f.r1} on audience but #${f.r2} on video views. Video reach is lagging.`;
    case 'loyal': return hi ? `${pl}: प्रति फ़ॉलोअर सबसे ज़्यादा एंगेजमेंट — सबसे सक्रिय ऑडियंस हमारी है।` : `${pl}: highest engagement per follower. Our audience is the most active.`;
    case 'slower': return hi ? `${pl} ${k}: हमारी बढ़त ${pct(f.us)}, प्रतिस्पर्धियों का औसत (मीडियन) ${pct(f.mkt)}।` : `${pl} ${kl} changed ${pct(f.us)} vs ${pct(f.mkt)} for the typical competitor.`;
    case 'faster': return hi ? `${pl} ${k}: हम बाज़ार से बेहतर रहे — ${pct(f.us)} बनाम ${pct(f.mkt)}।` : `${pl} ${kl} did better than the market: ${pct(f.us)} vs ${pct(f.mkt)}.`;
    case 'threat': return hi ? `${N} तेज़ी से बढ़ रहा है: ${pl} ${k} ${pct(f.them)} (हम ${pct(f.us)})।` : `${N} is closing in: ${pl} ${kl} ${pct(f.them)} vs our ${pct(f.us)}.`;
    default: return '';
  }
}
