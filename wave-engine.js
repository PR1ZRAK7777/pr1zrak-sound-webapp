/**
 * Append wave tracks to queue without duplicates and avoiding recent repetitions.
 * @param {Array} queue - Current track queue
 * @param {number} index - Current playing index
 * @param {Array} batch - Candidate tracks to append
 * @param {Set|Array} [recentPlayed] - Set or Array of track IDs recently played
 */
export function appendWaveBatch(queue, index, batch, recentPlayed = new Set()) {
  const upcoming = queue.slice(index);
  const ids = new Set(upcoming.map(t => t.id));
  const titles = new Set(upcoming.map(waveTitleKey));
  const recent = recentWindow(recentPlayed);
  for (const track of batch) {
    if (!track?.id || ids.has(track.id) || titles.has(waveTitleKey(track)) ||
        recent.has(track.id) || recent.has(waveRecentKey(track))) continue;
    ids.add(track.id);
    titles.add(waveTitleKey(track));
    queue.push(track);
  }
}

export const WAVE_MIN_TRACKS = 15;
export const WAVE_REFRESH_INTERVAL = 5;
export const WAVE_BATCH_SIZE = 20;

const ARTIST_SPLIT_RE = /\s*(?:&|,|;|\/|\||\bx\b|×|\+|feat\.?|\bft\.?|featuring|при\s+уч\.?|\bvs\.?)\s*/i;
const TITLE_FEATURE_RE = /[\(\[](?:feat\.?|ft\.?|featuring)\s+([^\)\]]+)[\)\]]/gi;

const TASTE_CLUSTERS = {
  deadinside_hyper_glitch: new Set([
    "fem.love", "type_0", "onda andar", "shadowraze", "zxcursed", "lxner", "quiizzzmeow",
    "kurffew", "dekma", "sqwore", "rizza", "midix", "lida", "cmh", "kai angel", "9mice",
    "viperr", "prodwhiteball", "prodbyjane", "sewerslvt", "machine girl", "goreshit",
    "crystal castles", "100 gecs", "glaive", "ericdoa", "osquinn", "odetari", "kets4eki",
    "asteria", "6arelyhuman", "lumi athena", "cold carti", "aquakey", "17 seventeen",
    "темный принц", "madk1d", "greyrock", "tewiq", "silverace", "fortuna 812",
    "emoslut666", "voidvoice717", "emosl4t696", "desely", "akiko!", "dj zup raiii",
  ]),
  alt_emo_rock_rus: new Set([
    "пошлая молли", "кишлак", "три дня дождя", "тринадцать карат", "нервы", "френдзона",
    "мэйби бэйби", "мукка", "pyrokinesis", "mzlff", "полматери", "aikko", "playingtheangel",
    "gspd", "dead blonde", "валентин стрыкало", "король и шут", "земфира", "сплин", "би-2",
    "кино", "порнофильмы", "дора", "апфс", "автостопом по фазе сна", "найтивыход",
    "электрофорез", "rsac", "агата кристи", "монеточка", "noize mc", "мумий тролль",
    "люмен", "xolidayboy", "княzz", "гречка", "алёна швец",
  ]),
  ru_trap: new Set([
    "big baby tape", "kizaru", "og buda", "mayot", "soda luv", "платина",
    "friendly thug 52 ngg", "alblak 52", "icegergert", "whole lotta swag", "obladaet",
    "pharaoh", "boulevard depo", "yanix", "toxi$", "aarne", "bushido zho", "lovv66",
    "scally milano", "heronwater", "163onmyneck", "seemee", "thrill pill", "lizer", "flesh",
    "gone.fludd", "saluki", "markul", "скриптонит", "feduk", "lsp", "лсп", "jeembo",
    "tveth", "thomas mraz", "rocket", "uglystephan", "baby melo", "mnogoznaal", "yasmi",
    "badcurt", "raskol", "voskresenskii", "4n way", "kambulat", "flory",
  ]),
  phonk_drift: new Set([
    "dvrst", "lxst cxntury", "kordhell", "interworld", "moondeity", "kaito shoma",
    "pharmacist", "ghostface playa", "hensonn", "playaphonk", "mc orsen", "sxmpra",
    "freddie dredd", "$uicideboy$", "haarper", "my!lane", "bones", "n5rmind",
    "ghostemane", "scarlxrd", "dxrk", "prxsxnt day", "shadxwbxrn",
  ]),
  melancholy_indie: new Set([
    "lil peep", "xxxtentacion", "juice wrld", "joji", "cigarettes after sex", "mac demarco",
    "arctic monkeys", "the neighbourhood", "молчат дома", "перемотка", "буерак",
    "salvia palth", "ssshhhiiittt!", "lana del rey", "tv girl", "tame impala",
    "radiohead", "deftones", "где фантом?", "щенок",
  ]),
  ru_lyrical_rap: new Set([
    "miyagi", "andy panda", "эндшпиль", "баста", "oxxxymiron", "хаски", "atl",
    "гуф", "каста", "ноггано", "каспийский груз", "гио пика", "рем дигга",
    "смоки мо", "кровосток", "25/17", "тати", "schokk",
  ]),
  ru_hookah_soul: new Set([
    "macan", "xcho", "bakr", "hammali & navai", "hammali", "navai", "ramil'",
    "jony", "andro", "elman", "jah khalib", "ulukmanapo", "мохито", "nю",
    "мот", "gafur", "the limba", "рахим", "miyagi", "andy panda",
  ]),
  ru_pop_dance: new Set([
    "anna asti", "instasamka", "zivert", "клава кока", "егор крид", "artik & asti",
    "моя мишель", "дима билан", "сергей лазарев", "полина гагарина", "мари краймбрери",
    "gayazov$ brother$", "люся чеботина", "nyusha", "руки вверх", "dabro", "ваня дмитриенко",
  ]),
  ru_hype_shock: new Set([
    "morgenshtern", "slava marlow", "eldzhey", "face", "big russian boss", "тимати",
    "dava", "ольга бузова",
  ]),
  rock_metal: new Set([
    "linkin park", "rammstein", "nirvana", "system of a down", "metallica", "slipknot",
    "bring me the horizon", "three days grace", "skillet", "evanescence", "imagine dragons",
    "green day", "limp bizkit", "korn", "papa roach", "red hot chili peppers", "ac/dc", "queen",
  ]),
  global_trap_rnb: new Set([
    "the weeknd", "travis scott", "playboi carti", "yeat", "ken carson", "destroy lonely",
    "drake", "kendrick lamar", "kanye west", "billie eilish", "eminem",
    "tyler, the creator", "frank ocean", "metro boomin", "21 savage", "future",
    "lil uzi vert", "don toliver", "sza",
  ]),
};

const CLUSTER_AFFINITY = new Map([
  ["deadinside_hyper_glitch|alt_emo_rock_rus", 0.7],
  ["deadinside_hyper_glitch|phonk_drift", 0.65],
  ["deadinside_hyper_glitch|melancholy_indie", 0.6],
  ["deadinside_hyper_glitch|ru_trap", 0.35],
  ["alt_emo_rock_rus|melancholy_indie", 0.65],
  ["alt_emo_rock_rus|rock_metal", 0.45],
  ["alt_emo_rock_rus|ru_trap", 0.25],
  ["ru_trap|global_trap_rnb", 0.65],
  ["ru_trap|phonk_drift", 0.5],
  ["ru_trap|ru_lyrical_rap", 0.35],
  ["ru_trap|ru_hookah_soul", 0.25],
  ["ru_hookah_soul|ru_lyrical_rap", 0.6],
  ["ru_hookah_soul|ru_pop_dance", 0.25],
  ["phonk_drift|global_trap_rnb", 0.4],
  ["melancholy_indie|rock_metal", 0.35],
  ["melancholy_indie|global_trap_rnb", 0.3],
  ["ru_pop_dance|ru_lyrical_rap", 0.2],
  ["ru_pop_dance|ru_hype_shock", 0.35],
]);

const RELATED_ARTISTS = new Map();
for (const [art, neighbors] of Object.entries({
  "fem.love": ["shadowraze", "zxcursed", "type_0", "onda andar", "пошлая молли", "кишлак", "три дня дождя", "sqwore"],
  "type_0": ["onda andar", "fem.love", "prodwhiteball", "prodbyjane", "sqwore", "kai angel", "9mice", "crystal castles", "sewerslvt"],
  "prodwhiteball": ["prodbyjane", "type_0", "onda andar", "fem.love", "kai angel", "9mice", "sqwore", "rizza"],
  "kai angel": ["9mice", "viperr", "madk1d", "темный принц", "playboi carti", "ken carson", "destroy lonely", "yeat"],
  "пошлая молли": ["кишлак", "три дня дождя", "тринадцать карат", "нервы", "френдзона", "мукка", "mzlff", "полматери", "fem.love", "dead blonde"],
  "три дня дождя": ["тринадцать карат", "кишлак", "пошлая молли", "мукка", "нервы", "pyrokinesis", "aikko"],
  "big baby tape": ["kizaru", "og buda", "mayot", "pharaoh", "obladaet", "boulevard depo", "friendly thug 52 ngg", "alblak 52", "aarne"],
  "kizaru": ["big baby tape", "og buda", "pharaoh", "obladaet", "boulevard depo", "friendly thug 52 ngg", "yanix", "icegergert"],
  "og buda": ["big baby tape", "kizaru", "mayot", "soda luv", "платина", "lovv66", "163onmyneck", "seemee", "heronwater", "toxi$"],
  "friendly thug 52 ngg": ["alblak 52", "icegergert", "whole lotta swag", "big baby tape", "kizaru", "скриптонит"],
  "pharaoh": ["boulevard depo", "jeembo", "tveth", "mnogoznaal", "big baby tape", "kizaru", "скриптонит", "saluki"],
  "скриптонит": ["miyagi", "andy panda", "баста", "pharaoh", "saluki", "markul", "atl", "гио пика", "каспийский груз"],
  "dvrst": ["lxst cxntury", "kordhell", "interworld", "moondeity", "hensonn", "ghostface playa"],
  "shadowraze": ["zxcursed", "fem.love", "lxner", "quiizzzmeow", "kurffew", "dvrst", "kordhell", "17 seventeen"],
  "miyagi": ["andy panda", "скриптонит", "баста", "macan", "xcho", "bakr", "каспийский груз", "гио пика"],
  "macan": ["xcho", "bakr", "hammali & navai", "ramil'", "jony", "jah khalib", "ulukmanapo", "miyagi", "баста"],
  "jony": ["andro", "elman", "hammali & navai", "ramil'", "мот", "macan", "xcho"],
  "linkin park": ["rammstein", "three days grace", "bring me the horizon", "skillet", "evanescence", "imagine dragons", "limp bizkit", "papa roach"],
  "король и шут": ["кино", "сплин", "земфира", "порнофильмы", "агата кристи", "княzz", "би-2"],
  "lil peep": ["xxxtentacion", "juice wrld", "$uicideboy$", "bones", "joji", "молчат дома"],
  "the weeknd": ["travis scott", "drake", "frank ocean", "metro boomin", "don toliver", "billie eilish"],
  "travis scott": ["playboi carti", "yeat", "ken carson", "destroy lonely", "metro boomin", "21 savage", "future", "don toliver"],
})) {
  if (!RELATED_ARTISTS.has(art)) RELATED_ARTISTS.set(art, new Set());
  for (const n of neighbors) {
    RELATED_ARTISTS.get(art).add(n);
    if (!RELATED_ARTISTS.has(n)) RELATED_ARTISTS.set(n, new Set());
    RELATED_ARTISTS.get(n).add(art);
  }
}

const STYLE_KEYWORDS = {
  phonk: new Set(["phonk", "фонк", "drift", "cowbell", "memphis", "slowed"]),
  breakcore: new Set(["breakcore", "glitch", "sewerslvt", "hyperpop", "nightcore", "1000"]),
  emo_alt: new Set(["emo", "punk", "панк", "рок", "rock", "dead", "sad", "pain", "любовь", "боль"]),
  trap: new Set(["trap", "plugg", "slatt", "bandana", "drill", "hood", "flex", "drip"]),
  lofi: new Set(["lofi", "chill", "park", "ambient", "wave", "night"]),
};

const ARTIST_ALIASES = new Map([
  ["мияги", "miyagi"], ["энди панда", "andy panda"], ["эндшпиль", "andy panda"],
  ["макан", "macan"], ["scriptonite", "скриптонит"], ["кизару", "kizaru"],
  ["фараон", "pharaoh"], ["биг бейби тейп", "big baby tape"], ["ог буда", "og buda"],
  ["буда", "og buda"], ["сода лав", "soda luv"], ["майот", "mayot"],
  ["токсис", "toxi$"], ["токси$", "toxi$"], ["моргенштерн", "morgenshtern"],
  ["alisher", "morgenshtern"], ["инстасамка", "instasamka"], ["оксимирон", "oxxxymiron"],
  ["лсп", "lsp"], ["элджей", "eldzhey"], ["слава марлоу", "slava marlow"],
  ["egor kreed", "егор крид"], ["джони", "jony"], ["шадоурейз", "shadowraze"],
  ["зхкурсед", "zxcursed"], ["фем лав", "fem.love"], ["фем.лав", "fem.love"],
  ["пошлая молли", "пошлая молли"], ["пм", "пошлая молли"], ["киш", "король и шут"],
  ["виктор цой", "кино"], ["цой", "кино"], ["тдд", "три дня дождя"],
  ["дврст", "dvrst"], ["кордхелл", "kordhell"], ["лост сенчури", "lxst cxntury"],
  ["гостфейс плая", "ghostface playa"], ["molchat doma", "молчат дома"],
  ["линкин парк", "linkin park"], ["раммштайн", "rammstein"], ["эминем", "eminem"],
  ["викенд", "the weeknd"], ["трэвис скотт", "travis scott"], ["плейбой карти", "playboi carti"],
  ["лил пип", "lil peep"], ["джус ворлд", "juice wrld"], ["суисайдбойс", "$uicideboy$"],
  ["бонес", "bones"], ["арктик манкис", "arctic monkeys"], ["зиверт", "zivert"],
  ["анна асти", "anna asti"], ["basta", "баста"], ["маркул", "markul"],
  ["салуки", "saluki"], ["ган фладд", "gone.fludd"], ["яникс", "yanix"],
  ["обладает", "obladaet"], ["хчо", "xcho"], ["бакр", "bakr"],
  ["рахим", "rakhim"], ["mot", "мот"], ["автостопом по фазе сна", "апфс"], ["platina", "платина"],
]);

const NOISE_SUFFIX_RE = /\s*(?:-|—)?\s*(?:topic|vevo|official(?:\s+(?:audio|video))?)\s*$/i;
const cleanArtistToken = text => {
  const cleaned = String(text || "").trim().toLowerCase().replace(/ё/g, "е")
    .replace(/^[\s~*_•@]+|[\s~*_•]+$/g, "")
    .replace(NOISE_SUFFIX_RE, "")
    .replace(/\s+/g, " ")
    .trim();
  return ARTIST_ALIASES.get(cleaned) || cleaned;
};

export function extractArtists(artist, title = "") {
  const tokens = [];
  const seen = new Set();
  const add = raw => {
    const tok = cleanArtistToken(raw);
    if (tok && tok.length >= 2 && !seen.has(tok)) {
      seen.add(tok);
      tokens.push(tok);
    }
  };
  const rawArtist = String(artist || "").trim();
  if (rawArtist) {
    for (const part of rawArtist.split(ARTIST_SPLIT_RE)) add(part);
  }
  const titleStr = String(title || "");
  for (const match of titleStr.matchAll(TITLE_FEATURE_RE)) {
    for (const part of String(match[1] || "").split(ARTIST_SPLIT_RE)) add(part);
  }
  return tokens;
}

const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const CLUSTER_PATTERNS = Object.fromEntries(
  Object.entries(TASTE_CLUSTERS).map(([cluster, members]) => [
    cluster,
    [...members]
      .filter(m => m.length >= 4)
      .map(m => new RegExp(`(?<![\\p{L}\\p{N}_])${escapeRe(m)}(?![\\p{L}\\p{N}_])`, "iu")),
  ])
);

function artistClusters(tokens) {
  const found = new Set();
  for (const token of tokens) {
    for (const [cluster, members] of Object.entries(TASTE_CLUSTERS)) {
      if (members.has(token)) {
        found.add(cluster);
        continue;
      }
      if (CLUSTER_PATTERNS[cluster].some(pat => pat.test(token))) {
        found.add(cluster);
      }
    }
  }
  return found;
}

function clusterPairAffinity(c1, c2) {
  if (c1 === c2) return 1;
  return CLUSTER_AFFINITY.get(`${c1}|${c2}`) ?? CLUSTER_AFFINITY.get(`${c2}|${c1}`) ?? 0;
}

export function discoveryContext(catalog, history = [], recent = [], liked = []) {
  const ids = new Set([...history, ...recent, ...liked]);
  const artists = new Set(catalog.filter(t => ids.has(t.id))
    .flatMap(t => extractArtists(t.artist, t.title)));
  return {active: new Set(liked).size >= WAVE_MIN_TRACKS, artists, ids};
}

export function waveProgress(library) {
  const count = new Set(library.map(t => `${t.artist.trim().toLowerCase()}\n${t.title.trim().toLowerCase()}`)).size;
  return {count, remaining: Math.max(0, WAVE_MIN_TRACKS - count), unlocked: count >= WAVE_MIN_TRACKS};
}

const primaryArtistKey = t => extractArtists(t?.artist, t?.title)[0] || (t?.artist || "").trim().toLowerCase();
const VERSION_SUFFIX = /(?:[([]\s*|\s+[-–—]\s+)(?:official(?:\s+(?:music\s+)?(?:video|audio))?|lyrics?|live|remix|remaster(?:ed)?|sped\s*up|slowed|nightcore|acoustic|instrumental|cover|karaoke|extended|clean|explicit|(?:radio )?edit|feat\.?|ft\.?|featuring)\b[^()[\]]*[)\]]?\s*$/i;
function waveTitleKey(track) {
  const raw = String(track?.title || "").normalize("NFKC").toLowerCase().replace(/ё/g, "е");
  let title = raw;
  while (VERSION_SUFFIX.test(title)) title = title.replace(VERSION_SUFFIX, "");
  return (title || raw).replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}
const trackKey = track => `${primaryArtistKey(track)}\n${waveTitleKey(track)}`;
export const waveRecentKey = track => `song:${trackKey(track)}`;
const recentWindow = values => {
  const list = Array.from(values || []);
  return new Set([
    ...list.filter(value => typeof value !== "string" || !value.startsWith("song:")).slice(-24),
    ...list.filter(value => typeof value === "string" && value.startsWith("song:")).slice(-24),
  ]);
};
const tasteTags = t => {
  const wordsOf = fields => fields.flat().filter(Boolean).join(" ").toLowerCase()
    .match(/[\p{L}\p{N}]{3,}/gu) || [];
  const tags = new Set(wordsOf([t.genre, t.genres, t.tags]));
  const words = wordsOf([t.artist, t.title]);
  for (const w of words) {
    for (const [style, kws] of Object.entries(STYLE_KEYWORDS)) {
      if (kws.has(w)) tags.add(style);
    }
  }
  return tags;
};

export function inferTasteProfile(catalog, library, extraListened = [], extraSkipped = []) {
  const artistWeights = new Map();
  const clusterWeights = new Map();
  const tags = new Set();
  const skippedArtistCounts = new Map();
  const skippedKeys = new Set();
  const byKey = new Map(catalog.map(t => [trackKey(t), t]));
  let ruItems = 0, totalItems = 0;

  const absorb = (item, weight) => {
    const full = byKey.get(trackKey(item)) || item;
    totalItems++;
    if (/[а-яё]/i.test(`${full.artist || ""} ${full.title || ""}`)) ruItems++;
    const tokens = extractArtists(full.artist, full.title);
    tokens.forEach((tok, i) => {
      const w = i < tokens.length - 1 || tokens.length === 1 ? weight : weight * 0.5;
      artistWeights.set(tok, (artistWeights.get(tok) || 0) + w);
    });
    for (const cl of artistClusters(tokens)) {
      clusterWeights.set(cl, (clusterWeights.get(cl) || 0) + weight);
    }
    for (const tag of tasteTags(full)) tags.add(tag);
  };

  library.forEach((favorite, idx) => {
    const weight = 1 + Math.max(0, 0.8 - idx * 0.03);
    absorb(favorite, weight);
  });

  for (const listened of extraListened || []) {
    if (listened && (listened.artist || listened.title)) absorb(listened, 0.7);
  }

  for (const skipped of extraSkipped || []) {
    if (!skipped || (!skipped.artist && !skipped.title)) continue;
    if (skipped.artist && skipped.title) skippedKeys.add(trackKey(skipped));
    const tokens = extractArtists(skipped.artist, skipped.title);
    for (const token of tokens) skippedArtistCounts.set(token, (skippedArtistCounts.get(token) || 0) + 1);
  }

  for (const [tok, cnt] of skippedArtistCounts.entries()) {
    const curW = artistWeights.get(tok);
    if (curW !== undefined) {
      if (curW <= cnt * 1.5) artistWeights.delete(tok);
      else artistWeights.set(tok, curW - cnt * 1.2);
    }
  }

  const relatedWeights = new Map();
  for (const [art, w] of artistWeights.entries()) {
    for (const rel of RELATED_ARTISTS.get(art) || []) {
      if (!artistWeights.has(rel)) {
        relatedWeights.set(rel, (relatedWeights.get(rel) || 0) + w);
      }
    }
  }

  const ruRatio = totalItems >= 5 ? ruItems / totalItems : 0.5;
  return {artistWeights, relatedWeights, clusterWeights, tags, skippedArtistCounts, skippedKeys, ruRatio};
}

function artistTokenSet(track) {
  return new Set(extractArtists(track?.artist, track?.title));
}

export function buildPersonalizedBatch(catalog, library, recentPlayed = [], excluded = [], limit = WAVE_BATCH_SIZE, random = Math.random, extraListened = [], extraSkipped = [], unavailableIds = new Set()) {
  const favoriteKeys = new Set(library.map(trackKey));
  const profile = inferTasteProfile(catalog, library, extraListened, extraSkipped);
  const recent = recentWindow(recentPlayed);
  const forbidden = new Set(excluded.map(waveTitleKey));
  const excludedIds = new Set(excluded.map(t => t.id));
  const backendOrder = new Map(catalog.filter(t => t?.source && !t.isSeed).map((t, rank) => [t.id, rank]));
  const unique = new Map();
  for (const t of [...catalog, ...library]) {
    if (!t?.audio_url || t.is_preview || forbidden.has(waveTitleKey(t)) || excludedIds.has(t.id) || unavailableIds.has(t.id) ||
        recent.has(t.id) || recent.has(waveRecentKey(t)) || profile.skippedKeys.has(trackKey(t))) continue;
    const dur = Number(t.duration_sec || 0);
    const isBot = String(t.id || "").startsWith("bot-");
    if ((dur > 0 && dur < 60) || dur > 1200 || (!isBot && dur < 60)) continue;
    const key = trackKey(t);
    const previous = unique.get(key);
    const preferred = !previous || (previous.isSeed && !t.isSeed) ||
      (!previous?.source && t.source && !t.isSeed);
    if (preferred) unique.set(key, t);
  }

  const recPool = [], libraryPool = [], discoveryPool = [];
  for (const track of unique.values()) {
    const favorite = favoriteKeys.has(trackKey(track));
    const tokens = extractArtists(track.artist, track.title);
    const skipHits = Math.max(0, ...tokens.map(tok => profile.skippedArtistCounts.get(tok) || 0));
    const artistWeight = Math.max(0, ...tokens.map(tok => profile.artistWeights.get(tok) || 0));
    const relatedWeight = Math.max(0, ...tokens.map(tok => profile.relatedWeights.get(tok) || 0));
    const clusters = artistClusters(tokens);
    let directCluster = 0;
    for (const cl of clusters) directCluster += profile.clusterWeights.get(cl) || 0;
    let adjCluster = 0;
    if (clusters.size && profile.clusterWeights.size && directCluster === 0) {
      for (const [uc, uw] of profile.clusterWeights.entries()) {
        for (const tc of clusters) {
          adjCluster = Math.max(adjCluster, uw * clusterPairAffinity(uc, tc));
        }
      }
    }
    const shared = [...tasteTags(track)].filter(tag => profile.tags.has(tag)).length;
    const backendRec = track.source === "recommendation" && !(skipHits > 0 && artistWeight === 0);
    const strongTaste = (skipHits === 0 || artistWeight > 0) &&
      (artistWeight > 0 || relatedWeight > 0 || directCluster > 0 || adjCluster >= 0.8 || shared > 0 || backendRec);
    const source = favorite ? "library" : strongTaste ? "recommendation" : "discovery";

    let tasteScore = Math.min(14, artistWeight * 2.5)
      + Math.min(9, relatedWeight * 1.6)
      + Math.min(9, directCluster * 1.4)
      + Math.min(5, adjCluster * 1.1)
      + Math.min(4, shared * 1.2)
      + (backendRec ? 6 : 0);

    if (skipHits > 0 && artistWeight === 0) {
      tasteScore -= Math.min(18, skipHits * 7.5);
    }

    // Suppress unrelated scenes and unaligned seed fallback tracks when user has an established taste
    if (profile.clusterWeights.size && artistWeight === 0 && relatedWeight === 0 && directCluster === 0 && adjCluster === 0 && !backendRec) {
      if (clusters.size || track.isSeed) tasteScore -= 12;
      else if (profile.ruRatio >= 0.8 && !/[а-яё]/i.test(`${track.artist || ""} ${track.title || ""}`)) tasteScore -= 2;
    }

    const poolBoost = source === "recommendation" ? 2.5 : 0;
    const seedBias = track.isSeed && source === "discovery" ? -2.5 : 0;
    const order = backendOrder.get(track.id);
    const rank = poolBoost + seedBias + tasteScore + random() * 0.75 +
      (order === undefined ? 0 : 2 / (1 + order / 8));
    const {isSeed: _seed, ...cleanTrack} = track;
    const ranked = {...cleanTrack, source, tasteScore, rank};
    if (source === "library") libraryPool.push(ranked);
    else if (source === "recommendation") recPool.push(ranked);
    else discoveryPool.push(ranked);
  }

  recPool.sort((a, b) => b.rank - a.rank);
  libraryPool.sort((a, b) => b.rank - a.rank);
  discoveryPool.sort((a, b) => b.rank - a.rank);

  const maxPerArtist = limit <= 12 ? 2 : 3;
  const batchArtistCounts = new Map();
  const canTakeUnderCap = (tokSet, primary) => {
    if (!tokSet.size) return (batchArtistCounts.get(primary) || 0) < maxPerArtist;
    for (const tok of tokSet) if ((batchArtistCounts.get(tok) || 0) >= maxPerArtist) return false;
    return true;
  };
  const sharesPrevToken = (tokSet, prevTokens, primary, previousArtist) => {
    if (!tokSet.size || !prevTokens.size) return primary === previousArtist;
    for (const tok of tokSet) if (prevTokens.has(tok)) return true;
    return false;
  };

  const result = [];
  const titles = new Set(excluded.map(waveTitleKey));
  const ids = new Set(excluded.map(t => t.id));
  const discoveryLimit = library.length || extraListened.length ? Math.ceil(limit / 5) : limit;
  let discoveries = 0;
  const tiers = [
    (_t, tokens, primary, prevTokens, previousArtist) =>
      !sharesPrevToken(tokens, prevTokens, primary, previousArtist) && canTakeUnderCap(tokens, primary),
    (_t, tokens, primary, _p, previousArtist) =>
      primary !== previousArtist && canTakeUnderCap(tokens, primary),
    (_t, tokens, primary) => canTakeUnderCap(tokens, primary),
  ];
  for (let i = 0; i < limit; i++) {
    const prevTrack = result.at(-1) || excluded.at(-1) || {};
    const prevTokens = artistTokenSet(prevTrack);
    const previousArtist = primaryArtistKey(prevTrack);
    const pools = i % 5 === 2 ? [discoveryPool, recPool, libraryPool] :
      i % 5 === 3 ? [libraryPool, recPool, discoveryPool] : [recPool, libraryPool, discoveryPool];
    let selected;
    for (const check of tiers) {
      for (const pool of pools) {
        if (pool === discoveryPool && discoveries >= discoveryLimit) continue;
        const next = pool.findIndex(track => {
          const tokens = artistTokenSet(track);
          const primary = primaryArtistKey(track);
          return !ids.has(track.id) && !titles.has(waveTitleKey(track)) &&
            (pool !== discoveryPool || track.tasteScore > -8) &&
            check(track, tokens, primary, prevTokens, previousArtist);
        });
        if (next < 0) continue;
        selected = pool.splice(next, 1)[0];
        if (pool === discoveryPool) discoveries++;
        break;
      }
      if (selected) break;
    }
    if (!selected) break;
    const {rank, tasteScore: _ts, ...track} = selected;
    ids.add(track.id);
    titles.add(waveTitleKey(track));
    const pickedTokens = artistTokenSet(track);
    const pickedPrimary = primaryArtistKey(track);
    for (const tok of (pickedTokens.size ? pickedTokens : (pickedPrimary ? [pickedPrimary] : []))) {
      batchArtistCounts.set(tok, (batchArtistCounts.get(tok) || 0) + 1);
    }
    result.push(track);
  }
  return result;
}

export function recordWaveCompletion(state, library) {
  state.completed = (state.completed || 0) + 1;
  if (state.completed < WAVE_REFRESH_INTERVAL) return false;
  state.completed = 0;
  state.library = [...library];
  return true;
}

export function replaceWaveTail(queue, index, batch, keepNext = 2) {
  // Preserve the playing track and two already announced songs.
  queue.splice(index + 1 + keepNext);
  appendWaveBatch(queue, index, batch);
}

export function shuffleUpcoming(queue, index, familiarIds = new Set()) {
  if (!Array.isArray(queue) || queue.length <= 1) return;
  const startIndex = Math.max(-1, Math.min(index, queue.length - 1));
  const artist = t => (t?.artist || "").trim().toLowerCase();
  const familiar = t => familiarIds.has(t.id) || t.source === "library";
  const groups = new Map();
  for (const track of queue.slice(startIndex + 1)) {
    const key = artist(track);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(track);
  }
  let previous = artist(queue[startIndex]);
  let wantFamiliar = !familiar(queue[startIndex] || {});
  const ordered = [];
  while (groups.size) {
    const candidates = [...groups].filter(([key]) => key !== previous);
    const choices = candidates.length ? candidates : [...groups];
    // Prefer the largest artist bucket to avoid stranding repeated artists at the end.
    choices.sort((a, b) => b[1].length - a[1].length);
    const maximum = choices[0][1].length;
    const balanced = choices.filter(([, items]) => items.length === maximum);
    const preferred = balanced.filter(([, items]) => items.some(t => familiar(t) === wantFamiliar));
    const options = preferred.length ? preferred : balanced;
    const [key, items] = options[Math.floor(Math.random() * options.length)];
    let position = items.findIndex(t => familiar(t) === wantFamiliar);
    if (position < 0) position = Math.floor(Math.random() * items.length);
    const track = items.splice(position, 1)[0];
    ordered.push(track);
    previous = key;
    wantFamiliar = !familiar(track);
    if (!items.length) groups.delete(key);
  }
  queue.splice(startIndex + 1, queue.length - startIndex - 1, ...ordered);
}
