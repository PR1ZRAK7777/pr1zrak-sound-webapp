const clean = value => String(value || "").normalize("NFKC").toLowerCase()
  .replace(/ё/g,"е").replace(/[^\p{L}\p{N}]+/gu," ").trim();

const EN_LAYOUT = "qwertyuiop[]asdfghjkl;'zxcvbnm,.`";
const RU_LAYOUT = "йцукенгшщзхъфывапролджэячсмитьбюё";
const EN_TO_RU_MAP = Object.fromEntries([...EN_LAYOUT].map((c, i) => [c, RU_LAYOUT[i]]));
const RU_TO_EN_MAP = Object.fromEntries([...RU_LAYOUT].map((c, i) => [c, EN_LAYOUT[i]]));

const RU_TRANSLIT = {
  а:"a", б:"b", в:"v", г:"g", д:"d", е:"e", ё:"e", ж:"zh", з:"z",
  и:"i", й:"i", к:"k", л:"l", м:"m", н:"n", о:"o", п:"p", р:"r",
  с:"s", т:"t", у:"u", ф:"f", х:"h", ц:"ts", ч:"ch", ш:"sh", щ:"sh",
  ъ:"", ы:"i", ь:"", э:"e", ю:"yu", я:"ya",
};

const SEARCH_ALIASES = new Map([
  ["макан", "macan"], ["macan", "макан"],
  ["мияги", "miyagi"], ["miyagi", "мияги"],
  ["дврст", "dvrst"], ["dvrst", "дврст"],
  ["кизару", "kizaru"], ["kizaru", "кизару"],
  ["кишлак", "kishlak"], ["kishlak", "кишлак"],
  ["скриптонит", "scriptonite"], ["scriptonite", "скриптонит"],
  ["фараон", "pharaoh"], ["pharaoh", "фараон"],
  ["моргенштерн", "morgenshtern"], ["morgenshtern", "моргенштерн"],
  ["шадоурейз", "shadowraze"], ["shadowraze", "шадоурейз"],
  ["хчо", "xcho"], ["xcho", "хчо"],
  ["бакр", "bakr"], ["bakr", "бакр"],
  ["джони", "jony"], ["jony", "джони"],
  ["инстасамка", "instasamka"], ["instasamka", "инстасамка"],
  ["оксимирон", "oxxxymiron"], ["oxxxymiron", "оксимирон"],
  ["баста", "basta"], ["basta", "баста"],
  ["зиверт", "zivert"], ["zivert", "зиверт"],
  ["платина", "platina"], ["platina", "платина"],
  ["викенд", "the weeknd"],
  ["эминем", "eminem"],
  ["киш", "король и шут"],
  ["цой", "кино"],
  ["тдд", "три дня дождя"],
]);

/** Convert mistyped QWERTY <-> ЙЦУКЕН layout when script is unambiguous. */
export function flipLayout(value) {
  const s = String(value || "").toLowerCase();
  let ru = 0, en = 0;
  for (const ch of s) {
    if ((ch >= "а" && ch <= "я") || ch === "ё") ru++;
    else if (ch >= "a" && ch <= "z") en++;
  }
  if (ru && !en) return [...s].map(c => RU_TO_EN_MAP[c] || c).join("");
  if (en && !ru) return [...s].map(c => EN_TO_RU_MAP[c] || c).join("");
  return s;
}

function expandAlias(q) {
  if (SEARCH_ALIASES.has(q)) return SEARCH_ALIASES.get(q);
  const parts = q.split(" ");
  let changed = false;
  const next = parts.map(p => {
    if (SEARCH_ALIASES.has(p)) { changed = true; return SEARCH_ALIASES.get(p); }
    return p;
  });
  return changed ? next.join(" ") : "";
}

function phoneticKey(value) {
  const s = clean(value);
  if (!s) return "";
  let out = "";
  for (const ch of s) out += RU_TRANSLIT[ch] ?? ch;
  return out
    .replace(/ph/g, "f").replace(/ck/g, "k").replace(/shch/g, "sh")
    .replace(/c/g, "k").replace(/[wj]/g, c => (c === "w" ? "v" : "i"))
    .replace(/y/g, "i").replace(/q/g, "k")
    .replace(/([a-z])\1+/g, "$1");
}

// Accept one typo in longer words. A numeric suffix identifies a different song.
function closeWord(term, word) {
  if (term.length < 5 || Math.abs(term.length - word.length) > 1 || /\d/.test(term + word)) return false;
  const [a,b] = term.length > word.length ? [word, term] : [term, word];
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length !== b.length) return a.slice(i) === b.slice(i + 1);
  return a.slice(i+1) === b.slice(i+1) ||
    (a[i] === b[i+1] && a[i+1] === b[i] && a.slice(i+2) === b.slice(i+2));
}

function scoreTerms(variantQ, terms, key, title, artist, words, phoneticWords, usePhonetic, fromServer) {
  let score = (!usePhonetic && (variantQ === key || title === variantQ || artist === variantQ)) ? 40 : 0;
  const pool = usePhonetic ? phoneticWords : words;
  for (const term of terms) {
    if (pool.includes(term)) score += 8;
    else if (term.length >= 3 && !/\d/.test(term) && pool.some(w => w.startsWith(term))) score += 5;
    else if (!usePhonetic && words.some(w => closeWord(term, w))) score += 2;
    else if (!fromServer) return null;
  }
  return score;
}

export function rankSearch(query, local, remote = []) {
  const q = clean(query);
  if (!q) return [];
  const variants = [{q, penalty: 0, phonetic: false}];
  const seenQ = new Set([q]);
  const addVar = (raw, penalty, phonetic = false) => {
    const v = phonetic ? phoneticKey(raw) : clean(raw);
    if (v && !seenQ.has(v)) { seenQ.add(v); variants.push({q: v, penalty, phonetic}); }
  };
  const alias = expandAlias(q);
  if (alias) addVar(alias, 3);
  const flipped = clean(flipLayout(query));
  if (flipped && flipped !== q) {
    addVar(flipped, 4);
    const flippedAlias = expandAlias(flipped);
    if (flippedAlias) addVar(flippedAlias, 4);
  }
  const phon = phoneticKey(q);
  if (phon && phon !== q) variants.push({q: phon, penalty: 6, phonetic: true});

  const found = new Map();
  function consider(track, fromServer) {
    if (!track?.id || typeof track.title !== "string" || typeof track.artist !== "string") return;
    const title = clean(track.title), artist = clean(track.artist);
    const key = artist + " " + title;
    const combined = [key, ...(Array.isArray(track.aliases) ? track.aliases : [])].join(" ");
    const words = clean(combined).split(" ").filter(Boolean);
    const phoneticWords = phoneticKey(combined).split(" ").filter(Boolean);

    let bestScore = null;
    for (const v of variants) {
      const terms = v.q.split(" ").filter(Boolean);
      const s = scoreTerms(v.q, terms, key, title, artist, words, phoneticWords, v.phonetic, fromServer);
      if (s === null) continue;
      const adjusted = s - v.penalty;
      if (bestScore === null || adjusted > bestScore) bestScore = adjusted;
    }
    if (bestScore === null) return;
    if (track.is_preview) bestScore -= 10;
    const previous = found.get(key);
    if (!previous || (previous.track.is_preview && !track.is_preview) ||
        (!previous.track.is_preview === !track.is_preview && bestScore > previous.score)) {
      found.set(key, {track, score: bestScore});
    }
  }
  for (const t of local) consider(t, false);
  if (Array.isArray(remote)) for (const t of remote) consider(t, true);
  return [...found.values()].sort((a,b) => b.score - a.score).map(row => row.track);
}

export function telegramQuery(artist, title) {
  const encoder = new TextEncoder();
  function fit(value, budget) {
    let text = "";
    for (const char of value) {
      const size = encoder.encode(char).length;
      if (size > budget) break;
      text += char;
      budget -= size;
    }
    return text.trim();
  }
  // 46 bytes fit into 62 unpadded base64url characters after the b_ prefix.
  const song = String(title || "").trim();
  const name = fit(String(artist || "").split(/ feat\.? | ft\. /i)[0], Math.max(14,45-encoder.encode(song).length));
  const query = fit((name + " " + song).trim() || "музыка",46);
  return "b_" + btoa(String.fromCharCode(...encoder.encode(query))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
}
