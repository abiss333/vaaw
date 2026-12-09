import Foundation

// Faithful port of the desktop "My Wave" ranking engine (src/shared/wave.ts),
// including the shared-wave improvements: skip telemetry, dislike-sibling penalties,
// genre spread, exploration slots and soft history.

enum WaveMood: String, Codable, CaseIterable, Identifiable {
  case any, energetic, happy, calm, sad, dark, romantic
  var id: String { rawValue }
}

enum WaveActivity: String, Codable, CaseIterable, Identifiable {
  case any, drive, workout, focus, party, sleep
  var id: String { rawValue }
}

enum WaveCharacter: String, Codable, CaseIterable, Identifiable {
  case balanced, favorite, discovery, unfamiliar
  var id: String { rawValue }
}

enum WaveGenreFilter: String, Codable, CaseIterable, Identifiable {
  case all, waveElectronic = "wave-electronic", phonk, hiphop, houseTechno = "house-techno", dnb, ambientLofi = "ambient-lofi"
  var id: String { rawValue }
}

struct WaveSettings: Codable, Equatable {
  var mood: WaveMood
  var activity: WaveActivity
  var character: WaveCharacter
  var genre: WaveGenreFilter

  static var `default`: WaveSettings { WaveSettings(mood: .any, activity: .any, character: .balanced, genre: .all) }
}

struct WaveOptionMeta {
  let id: String
  let label: String
  let description: String?
  let searchKeywords: [String]
  let tagHints: [String]
}

let WAVE_MOODS: [WaveOptionMeta] = [
  WaveOptionMeta(id: "any", label: "Любое", description: nil, searchKeywords: [], tagHints: []),
  WaveOptionMeta(id: "energetic", label: "Бодрое", description: "Высокий темп и энергия", searchKeywords: ["electronic dance", "drum and bass", "hyperpop"], tagHints: ["electronic", "dance", "edm", "dnb", "drum", "bass", "electro", "energetic", "upbeat", "fast", "hard", "hyperpop", "future"]),
  WaveOptionMeta(id: "happy", label: "Весёлое", description: "Светлый вайб и грув", searchKeywords: ["nu disco house", "indie dance", "funk groove"], tagHints: ["house", "funk", "disco", "dance", "pop", "happy", "summer", "groove", "soul", "upbeat"]),
  WaveOptionMeta(id: "calm", label: "Спокойное", description: "Мягкий темп для баланса", searchKeywords: ["ambient chill", "downtempo electronic"], tagHints: ["ambient", "chill", "lo-fi", "lofi", "downtempo", "acoustic", "soft", "calm", "relax", "dream"]),
  WaveOptionMeta(id: "sad", label: "Грустное", description: "Меланхолия и атмосфера", searchKeywords: ["sad wave", "emotional garage", "cloud rap"], tagHints: ["sad", "melanchol", "emo", "garage", "cloud", "rain", "lonely", "slow", "depress", "tear"]),
  WaveOptionMeta(id: "dark", label: "Тёмное", description: "Вейв, ночной драйв и плотный бас", searchKeywords: ["dark wave", "witch house", "night drive synth"], tagHints: ["wave", "witch", "dark", "trap", "drift", "night", "noir", "bass", "cyber", "synthwave", "phonk"]),
  WaveOptionMeta(id: "romantic", label: "Романтика", description: "Мелодичный R&B и соул", searchKeywords: ["alt rnb soul", "dream pop synth"], tagHints: ["r&b", "rnb", "soul", "dream", "love", "synthpop", "romantic", "velvet", "chillwave"]),
]

let WAVE_ACTIVITIES: [WaveOptionMeta] = [
  WaveOptionMeta(id: "any", label: "Любое", description: nil, searchKeywords: [], tagHints: []),
  WaveOptionMeta(id: "drive", label: "В дороге", description: nil, searchKeywords: ["night drive wave", "synthwave"], tagHints: ["wave", "synthwave", "night", "drive", "outrun", "retrowave", "cyber", "phonk"]),
  WaveOptionMeta(id: "workout", label: "Тренировка", description: nil, searchKeywords: ["workout drum and bass", "hard electronic"], tagHints: ["hard", "trap", "bass", "dnb", "techno", "workout", "gym", "rage", "phonk"]),
  WaveOptionMeta(id: "focus", label: "Фокус", description: nil, searchKeywords: ["deep focus ambient", "minimal dub techno"], tagHints: ["ambient", "minimal", "deep", "study", "focus", "downtempo", "lofi", "lo-fi"]),
  WaveOptionMeta(id: "party", label: "Вечеринка", description: nil, searchKeywords: ["uk garage dance", "tech house"], tagHints: ["house", "club", "party", "dance", "tech", "ukg", "garage", "disco"]),
  WaveOptionMeta(id: "sleep", label: "Отдых", description: nil, searchKeywords: ["ambient sleep", "chillout soundscape"], tagHints: ["ambient", "sleep", "drone", "chill", "calm", "meditation", "rain"]),
]

let WAVE_CHARACTERS: [(id: WaveCharacter, label: String, description: String)] = [
  (.balanced, "Баланс", "Похожее на лайки и новые открытия"),
  (.favorite, "Любимое", "Ближе к любимым артистам и жанрам"),
  (.discovery, "Новинки", "Свежие релизы под ваш вкус"),
  (.unfamiliar, "Незнакомое", "Только новые треки, которых ещё не было"),
]

let WAVE_GENRES: [WaveOptionMeta] = [
  WaveOptionMeta(id: "all", label: "Все", description: nil, searchKeywords: [], tagHints: []),
  WaveOptionMeta(id: "wave-electronic", label: "Wave / Electronic", description: nil, searchKeywords: ["wave electronic", "future garage"], tagHints: ["wave", "electronic", "future", "garage", "synth"]),
  WaveOptionMeta(id: "phonk", label: "Phonk", description: nil, searchKeywords: ["phonk drift"], tagHints: ["phonk", "drift", "memphis"]),
  WaveOptionMeta(id: "hiphop", label: "Hip-Hop / Rap", description: nil, searchKeywords: ["cloud rap", "alternative hip hop"], tagHints: ["hip-hop", "hip hop", "rap", "trap", "cloud"]),
  WaveOptionMeta(id: "house-techno", label: "House / Techno", description: nil, searchKeywords: ["deep house", "melodic techno"], tagHints: ["house", "techno", "tech", "deep"]),
  WaveOptionMeta(id: "dnb", label: "Drum & Bass", description: nil, searchKeywords: ["liquid drum and bass", "jungle dnb"], tagHints: ["drum", "bass", "dnb", "liquid", "jungle"]),
  WaveOptionMeta(id: "ambient-lofi", label: "Ambient / Lo-Fi", description: nil, searchKeywords: ["ambient electronic", "chillwave"], tagHints: ["ambient", "lofi", "lo-fi", "chill", "downtempo"]),
]

func findOption(_ list: [WaveOptionMeta], _ id: String) -> WaveOptionMeta {
  list.first(where: { $0.id == id }) ?? list[0]
}

private func regexMatches(_ pattern: String, _ text: String, options: NSRegularExpression.Options = []) -> Bool {
  guard let re = try? NSRegularExpression(pattern: pattern, options: options) else { return false }
  let range = NSRange(text.startIndex..<text.endIndex, in: text)
  return re.firstMatch(in: text, options: [], range: range) != nil
}

private func regexReplace(_ pattern: String, _ template: String, _ text: String, options: NSRegularExpression.Options = [.caseInsensitive]) -> String {
  guard let re = try? NSRegularExpression(pattern: pattern, options: options) else { return text }
  let range = NSRange(text.startIndex..<text.endIndex, in: text)
  return re.stringByReplacingMatches(in: text, options: [], range: range, withTemplate: template)
}

let NOISE_BRACKET_RE =
  #"\s*[\(\[]\s*(?:official(?:\s+(?:audio|video|music\s+video|lyric))?|original\s+mix|radio\s+edit|free\s+(?:dl|download)|prod\.?\s*[^)\]]*|feat\.?\s*[^)\]]*|ft\.?\s*[^)\]]*|explicit|remaster(?:ed)?(?:\s+\d{4})?|full\s+version)\s*[\)\]]"#
let FEAT_TAIL_RE = #"\s+(?:feat\.?|ft\.?|featuring)\s+.+$"#
let BEAT_TRASH_TITLE_RE = #"(?:\b(?:type\s*beats?|free\s*beats?|free\s*for\s*profit|beat\s*tape|beat\s*pack|drum\s*kit|loop\s*kit|sample\s*pack|fl\s*studio|flp\b|ableton\s*project|instrumental(?:\s+(?:beat|version|only))?|karaoke|acapella|a\s*capella|backing\s*track|melody(?:\s+loop)?|melodies|loop\s*pack|stems?\b|buy\s*\d+\s*get|lease\s*beats?|dj\s*mix|full\s*mix|live\s*set|dj\s*set|megamix|continuous\s*mix|podcast|interview|radio\s*show|episode\s*#?\d+|1\s*hour|30\s*min|mashup)\b|(?<!heart|dead|up|off|down)\bbeats?\b|(?:^|[\s([\-–.,])(?:бит(?:ы|ок|ами)?|минус(?:овка|ок)?|инструментал|мелодия|мелодии|караоке|акапелла|подкаст|интервью|радиошоу|сэмпл|луп)(?:$|[\s)\]\-–!.,]))"#
let BEAT_TRASH_GENRE_RE = #"^(?:beats?|instrumentals?|type\s*beat|podcast|audiobooks?|speech|spoken|sound\s*effects?|comedy|news|religion|business|storytelling)$"#
let BEAT_TRASH_USER_RE = #"(?:\b(?:type\s*beats?|free\s*beats?|beatmaker|beats?\s*(?:store|shop|channel))\b|битмейкер)"#
let BEAT_TAG_RE = #"\b(?:typebeat|type\s*beat|freebeat|free\s*beat|beatmaker|drumkit|loopkit|flstudio|биты|минус)\b"#
let SOUNDTRACK_RE = #"(?:\b(?:soundtrack|ost|original\s*(?:motion\s*picture\s*)?score|film\s*score|game\s*music|anime\s*ost)\b|(?:^|[\s([\-–])(?:саундтрек|ост)(?:$|[\s)\]\-–!.,]))"#

func normalizeTitleCore(_ rawTitle: String) -> String {
  var text = rawTitle.lowercased()
  text = regexReplace(NOISE_BRACKET_RE, " ", text, options: [.caseInsensitive])
  text = regexReplace(FEAT_TAIL_RE, "", text, options: [.caseInsensitive])
  text = regexReplace(#"[«»"'`~|!?.,:;()\[\]{}\\/\-_]+"#, " ", text, options: [])
  text = regexReplace(#"\s+"#, " ", text, options: [])
  return text.trimmingCharacters(in: .whitespacesAndNewlines)
}

struct TrackFingerprint {
  let exactKey: String
  let titleKey: String
  let durationBucket: Int
}

func normalizeTrackFingerprint(_ track: ScTrack) -> TrackFingerprint {
  let artist = (track.user?.username ?? "")
    .lowercased()
    .replacingOccurrences(of: #"[^a-zа-яё0-9]+"#, with: " ", options: .regularExpression)
    .trimmingCharacters(in: .whitespacesAndNewlines)
  let title = normalizeTitleCore(track.title)
  let bucket = Int((Double(track.duration ?? 0) / 8000).rounded())
  return TrackFingerprint(exactKey: "\(artist)::\(title)", titleKey: title, durationBucket: bucket)
}

func buildFingerprintString(_ track: ScTrack) -> String {
  let fp = normalizeTrackFingerprint(track)
  return "\(fp.exactKey)#\(fp.durationBucket)"
}

func isSnippedOrBlockedTrack(_ track: ScTrack) -> Bool {
  if track.policy == "BLOCK" || track.policy == "SNIP" { return true }
  if let trans = track.media?.transcodings, !trans.isEmpty, trans.allSatisfy({ ($0.snipped ?? false) }) {
    return true
  }
  return false
}

enum WaveTrackCategory {
  case track, soundtrack, exclude
}

func classifyWaveTrack(_ track: ScTrack) -> WaveTrackCategory {
  if track.title.isEmpty || track.policy == "BLOCK" { return .exclude }
  let dur = track.full_duration ?? track.duration ?? 0
  if dur > 0 && (dur < 55_000 || dur > 510_000) { return .exclude }
  let title = track.title
  let genre = (track.genre ?? "").trimmingCharacters(in: .whitespaces)
  let tags = track.tag_list ?? ""
  let username = track.user?.username ?? ""

  if regexMatches(BEAT_TRASH_TITLE_RE, title, options: [.caseInsensitive])
    || regexMatches(BEAT_TRASH_GENRE_RE, genre, options: [.caseInsensitive])
    || regexMatches(BEAT_TRASH_USER_RE, username, options: [.caseInsensitive])
    || regexMatches(BEAT_TAG_RE, tags, options: [.caseInsensitive]) {
    return .exclude
  }
  if regexMatches(SOUNDTRACK_RE, title, options: [.caseInsensitive])
    || regexMatches(#"soundtrack|score"#, genre, options: [.caseInsensitive])
    || regexMatches(#"\b(?:ost|soundtrack)\b"#, tags, options: [.caseInsensitive]) {
    return .soundtrack
  }
  return .track
}

struct WaveGenerationParams {
  var settings: WaveSettings
  var seedTrackIds: [Int] = []
  var excludeTrackIds: [Int] = []
  var excludeFingerprints: [String] = []
  var likedTrackIds: [Int] = []
  var historyTrackIds: [Int] = []
  var followingUserIds: [Int] = []
  var tasteGenres: [String] = []
  var tasteTags: [String] = []
  var likedArtistIds: [Int] = []
  var skippedArtistIds: [Int] = []
  var dislikedArtistIds: [Int] = []
  var dislikedTags: [String] = []
  var recentHistoryTrackIds: [Int] = []
  var allowExploration: Bool = true
  var limit: Int = 100
}

struct WaveGenerationResult {
  var tracks: [WaveTrackItem]
  var filteredDuplicatesCount: Int
  var poolSize: Int
}

func enforceArtistSpacing<T>(_ items: [T], minGap: Int, getArtistId: (T) -> Int?) -> [T] {
  var remaining = items
  if items.count <= 2 || minGap <= 0 { return items }
  var result: [T] = []
  var iterations = 0
  while !remaining.isEmpty, iterations < items.count * items.count + 10 {
    iterations += 1
    var recentArtists = Set<Int>()
    for item in result.suffix(minGap) {
      if let id = getArtistId(item) { recentArtists.insert(id) }
    }
    var chosenIdx = remaining.firstIndex(where: { item in
      guard let id = getArtistId(item) else { return true }
      return !recentArtists.contains(id)
    })
    if chosenIdx == nil {
      let lastArtist = result.last.flatMap(getArtistId)
      chosenIdx = remaining.firstIndex(where: { item in
        guard let id = getArtistId(item) else { return true }
        return id != lastArtist
      }) ?? 0
    }
    result.append(remaining.remove(at: chosenIdx!))
  }
  return result
}

func genreKeyOf(_ genre: String?) -> String {
  let g = (genre ?? "").lowercased().trimmingCharacters(in: .whitespaces)
  guard !g.isEmpty else { return "" }
  let parts = g.split(whereSeparator: { " /,_-".contains($0) })
  return parts.first.map(String.init) ?? ""
}

/// Greedy diversity pass: at most `maxPerGenre` tracks with the same leading genre token per sliding window.
func enforceGenreSpread<T>(_ items: [T], windowSize: Int, maxPerGenre: Int, genreOf: (T) -> String?) -> [T] {
  var out: [T] = []
  var deferred: [T] = []
  for item in items {
    let key = genreKeyOf(genreOf(item))
    if !key.isEmpty {
      let recent = out.suffix(windowSize)
      if recent.filter({ genreKeyOf(genreOf($0)) == key }).count >= maxPerGenre {
        deferred.append(item)
        continue
      }
    }
    out.append(item)
  }
  return out + deferred
}

struct ScoredCandidateInput {
  let track: ScTrack
  let sourceReason: String
  let sourceKind: String // 'station' | 'artist' | 'search'
  let coOccurrenceCount: Int
}

func dedupeAndRankWaveTracks(
  _ candidates: [ScoredCandidateInput],
  params: WaveGenerationParams,
  rng: () -> Double = { Double.random(in: 0..<1) }
) -> WaveGenerationResult {
  let settings = params.settings
  let excludeIdSet = Set(params.excludeTrackIds)
  let excludeFpSet = Set(params.excludeFingerprints)
  let likedSet = Set(params.likedTrackIds)
  let historySet = Set(params.historyTrackIds)
  let followingSet = Set(params.followingUserIds)
  let likedArtistSet = Set(params.likedArtistIds)
  let tasteGenreSet = Set(params.tasteGenres.map { $0.lowercased().trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty })
  let tasteTagSet = Set(params.tasteTags.map { $0.lowercased().trimmingCharacters(in: .whitespaces) }.filter { $0.count >= 3 })
  let recentHistorySet = Set(params.recentHistoryTrackIds)

  var skipWeight: [Int: Int] = [:]
  for id in params.skippedArtistIds { skipWeight[id, default: 0] += 1 }
  let dislikedArtistSet = Set(params.dislikedArtistIds)
  let dislikedTagSet = Set(params.dislikedTags.map { $0.lowercased().trimmingCharacters(in: .whitespaces) }.filter { $0.count >= 3 })

  let moodMeta = findOption(WAVE_MOODS, settings.mood.rawValue)
  let actMeta = findOption(WAVE_ACTIVITIES, settings.activity.rawValue)
  let genreMeta = findOption(WAVE_GENRES, settings.genre.rawValue)

  var seenIds = excludeIdSet
  var seenExact = Set<String>()
  var seenTitleDurations = Set<String>()
  var artistCountInBatch: [Int: Int] = [:]
  var filteredDuplicatesCount = 0

  struct Scored { let track: ScTrack; let reason: String; let score: Double; let isSoundtrack: Bool }
  var scored: [Scored] = []

  for entry in candidates {
    let t = entry.track
    if t.title.isEmpty { continue }

    let category = classifyWaveTrack(t)
    if category == .exclude { filteredDuplicatesCount += 1; continue }

    let fp = normalizeTrackFingerprint(t)
    let fullFpString = "\(fp.exactKey)#\(fp.durationBucket)"
    let titleDurKey = fp.titleKey.isEmpty ? "" : "\(fp.titleKey)::\(fp.durationBucket)"

    if seenIds.contains(t.id) || excludeFpSet.contains(fullFpString)
      || (!fp.titleKey.isEmpty && (seenExact.contains(fp.exactKey) || (!titleDurKey.isEmpty && seenTitleDurations.contains(titleDurKey)))) {
      filteredDuplicatesCount += 1; continue
    }

    if settings.character == .unfamiliar && (likedSet.contains(t.id) || historySet.contains(t.id)) {
      filteredDuplicatesCount += 1; continue
    }

    if settings.character != .favorite && recentHistorySet.contains(t.id) {
      filteredDuplicatesCount += 1; continue
    }

    seenIds.insert(t.id)
    if !fp.titleKey.isEmpty {
      seenExact.insert(fp.exactKey)
      seenTitleDurations.insert(titleDurKey)
    }

    let artistId = t.user?.id ?? 0
    let prevArtistCount = artistCountInBatch[artistId] ?? 0
    let maxPerArtist = max(2, Int(ceil(Double(params.limit) / 35.0)))
    if artistId != 0 && prevArtistCount >= maxPerArtist {
      filteredDuplicatesCount += 1; continue
    }
    if artistId != 0 { artistCountInBatch[artistId] = prevArtistCount + 1 }

    var score = 40.0
    let textBlob = "\(t.genre ?? "") \(t.tag_list ?? "") \(t.title)".lowercased()

    if isSnippedOrBlockedTrack(t) { score -= 35 }

    if entry.sourceKind == "station" {
      score += 20
      let coOcc = entry.coOccurrenceCount
      if coOcc > 1 { score += Double(min(48, (coOcc - 1) * 16)) }
    } else if entry.sourceKind == "artist" {
      score += 14
    }

    if category == .soundtrack { score -= 8 }

    if moodMeta.id != "any" {
      let hits = moodMeta.tagHints.filter { textBlob.contains($0) }.count
      score += hits > 0 ? Double(min(44, 18 + hits * 11)) : -18
    }
    if actMeta.id != "any" {
      let hits = actMeta.tagHints.filter { textBlob.contains($0) }.count
      score += hits > 0 ? Double(min(36, 14 + hits * 10)) : -14
    }
    if genreMeta.id != "all" {
      let hits = genreMeta.tagHints.filter { textBlob.contains($0) }.count
      score += hits > 0 ? Double(min(48, 28 + hits * 10)) : -28
    }

    let trackGenre = (t.genre ?? "").lowercased().trimmingCharacters(in: .whitespaces)
    if !trackGenre.isEmpty && tasteGenreSet.contains(trackGenre) { score += 18 }
    if !tasteTagSet.isEmpty {
      var tagHits = 0
      for tag in tasteTagSet where textBlob.contains(tag) { tagHits += 1 }
      if tagHits > 0 { score += Double(min(18, tagHits * 5)) }
    }

    if artistId != 0 && (likedArtistSet.contains(artistId) || followingSet.contains(artistId)) {
      score += settings.character == .favorite ? 24 : settings.character == .unfamiliar ? -10 : 14
    }

    if settings.character == .favorite && likedSet.contains(t.id) {
      score += 20
    } else if likedSet.contains(t.id) {
      score -= 8
    }

    // Older history no longer blocks: it is a soft demotion so the pool stays large.
    if settings.character != .favorite && historySet.contains(t.id) { score -= 12 }

    // Session skip telemetry: one skip is a nudge, repeats are a strong downvote.
    let skipCount = skipWeight[artistId] ?? 0
    if skipCount > 0 { score -= skipCount == 1 ? 12 : skipCount == 2 ? 25 : 36 }

    // Disliked-track siblings: down-weight the artist and shared tags.
    if artistId != 0 && dislikedArtistSet.contains(artistId) { score -= 15 }
    if !dislikedTagSet.isEmpty {
      var tagHits = 0
      for tag in dislikedTagSet where textBlob.contains(tag) { tagHits += 1 }
      if tagHits > 0 { score -= 8 }
    }

    if settings.character == .discovery {
      var ageDays = 365.0
      if let created = t.created_at {
        let fmt = ISO8601DateFormatter()
        fmt.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let date = fmt.date(from: created) {
          ageDays = max(0, Date().timeIntervalSince(date) / 86_400_000)
        }
      }
      if ageDays <= 60 { score += 16 } else if ageDays <= 180 { score += 8 }
      if !likedSet.contains(t.id) && !historySet.contains(t.id) { score += 10 }
    }

    let plays = t.playback_count ?? 0
    if plays > 1_000 && plays < 5_000_000 { score += 6 }
    score += rng() * 12

    scored.append(Scored(track: t, reason: "", score: (score * 10).rounded() / 10, isSoundtrack: category == .soundtrack))
  }

  scored.sort { $0.score > $1.score }

  // Enforce strict soundtrack quota (max ~8% of batch, minimum 2)
  let maxSoundtracks = max(2, Int(Double(params.limit) * 0.08))
  var soundtrackCount = 0
  var quotaFiltered: [WaveTrackItem] = []
  for item in scored {
    if item.isSoundtrack {
      if soundtrackCount >= maxSoundtracks { filteredDuplicatesCount += 1; continue }
      soundtrackCount += 1
    }
    quotaFiltered.append(WaveTrackItem(id: item.track.id, track: item.track, reason: item.reason, score: item.score))
  }

  // Reserve ~10% of the batch for genuinely unheard artists to widen the discovery loop.
  if params.allowExploration && quotaFiltered.count > params.limit {
    let exploreSlots = max(1, Int(Double(params.limit) * 0.1))
    let headLimit = params.limit - exploreSlots
    let head = Array(quotaFiltered.prefix(headLimit))
    let tail = Array(quotaFiltered.dropFirst(headLimit))
    let fresh = tail.filter { item in
      let artistId = item.track.user?.id ?? 0
      return artistId != 0
        && !likedArtistSet.contains(artistId)
        && !followingSet.contains(artistId)
        && !likedSet.contains(item.track.id)
        && !historySet.contains(item.track.id)
    }
    let chosen = Array(fresh.prefix(exploreSlots))
    let chosenIds = Set(chosen.map { $0.track.id })
    quotaFiltered = head + chosen + tail.filter { !chosenIds.contains($0.track.id) }
  }

  let spaced = enforceArtistSpacing(quotaFiltered, minGap: 3) { $0.track.user?.id }
  let spread = enforceGenreSpread(spaced, windowSize: 5, maxPerGenre: 2) { $0.track.genre }
  return WaveGenerationResult(
    tracks: Array(spread.prefix(params.limit)),
    filteredDuplicatesCount: filteredDuplicatesCount,
    poolSize: candidates.count
  )
}
