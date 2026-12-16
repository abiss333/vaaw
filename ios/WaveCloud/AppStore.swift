import Foundation
import SwiftUI
import WebKit

@MainActor
final class WaveCloudStore: ObservableObject {
  enum Phase: Equatable {
    case loading
    case signedOut
    case signedIn
  }

  @Published var phase: Phase = .loading
  @Published var me: ScUser?
  @Published var waveTracks: [WaveTrackItem] = []
  @Published var isWaveLoading = false
  @Published var queue: [ScTrack] = []
  @Published var playIndex: Int = -1
  @Published var likedIds: Set<Int> = []
  @Published var followingIds: Set<Int> = []
  @Published var toast: String?
  @Published var waveSettings: WaveSettings {
    didSet { persistSettings() }
  }

  let player = PlayerEngine()
  let memory = WaveMemoryStore()
  private let client = SoundCloudClient()

  private var likedEntries: [ScLikedTrackEntry] = []
  private var remoteHistoryRecentIds: [Int] = []
  private var allHistoryIds: [Int] = []
  private var localHistory: [ScPlayHistoryEntry] = []

  private static let settingsKey = "wavecloud_wave_settings_v1"
  private static let localHistoryKey = "wavecloud_history_v1"

  init() {
    waveSettings = Self.loadSettings()
    localHistory = Self.loadLocalHistory()
    player.onTrackEnded = { [weak self] in self?.handleTrackEnded() }
    player.onNext = { [weak self] in self?.next() }
    player.onPrevious = { [weak self] in self?.previous() }
    Task { await bootstrap() }
  }

  private static func loadSettings() -> WaveSettings {
    guard let data = UserDefaults.standard.data(forKey: settingsKey),
          let decoded = try? JSONDecoder().decode(WaveSettings.self, from: data) else {
      return .default
    }
    return decoded
  }

  private func persistSettings() {
    if let data = try? JSONEncoder().encode(waveSettings) {
      UserDefaults.standard.set(data, forKey: Self.settingsKey)
    }
  }

  private static func loadLocalHistory() -> [ScPlayHistoryEntry] {
    guard let data = UserDefaults.standard.data(forKey: localHistoryKey),
          let decoded = try? JSONDecoder().decode([ScPlayHistoryEntry].self, from: data) else {
      return []
    }
    return decoded
  }

  private static func saveLocalHistory(_ entries: [ScPlayHistoryEntry]) {
    if let data = try? JSONEncoder().encode(Array(entries.prefix(300))) {
      UserDefaults.standard.set(data, forKey: localHistoryKey)
    }
  }

  // MARK: Bootstrap & auth

  private func bootstrap() async {
    // Bring the embedded tunnel up first so the session refresh rides it.
    await SingBoxTunnel.shared.autoStartIfEnabled()
    guard let token = KeychainStore.loadToken(), !token.isEmpty else {
      phase = .signedOut
      return
    }
    do {
      me = try await client.getMe(tokenOverride: token)
      phase = .signedIn
      await reloadLibrary()
    } catch {
      if case SoundCloudError.badStatus(401, _) = error {
        KeychainStore.deleteToken()
      }
      phase = .signedOut
    }
  }

  func signIn(token: String) async throws {
    let user = try await client.getMe(tokenOverride: token)
    try KeychainStore.saveToken(token)
    me = user
    phase = .signedIn
    await reloadLibrary()
  }

  /// Removes the soundcloud.com web session kept by the login WKWebView. Without
  /// this the login screen would pick the old `oauth_token` cookie up again and
  /// it would be impossible to sign in as another account after signing out.
  private func clearWebSession() {
    let dataStore = WKWebsiteDataStore.default()
    let types = WKWebsiteDataStore.allWebsiteDataTypes()
    dataStore.fetchDataRecords(ofTypes: types) { records in
      let mine = records.filter { $0.displayName.lowercased().contains("soundcloud") }
      guard !mine.isEmpty else { return }
      dataStore.removeData(ofTypes: types, for: mine) {}
    }
  }

  func signOut() {
    KeychainStore.deleteToken()
    clearWebSession()
    player.stop()
    me = nil
    waveTracks = []
    queue = []
    playIndex = -1
    likedEntries = []
    likedIds = []
    followingIds = []
    phase = .signedOut
  }

  func resetWaveMemory() {
    memory.resetAll()
    showToast("Память волны очищена")
  }

  private func reloadLibrary() async {
    async let likes = try? await client.getLikedTracks()
    async let history = try? await client.getPlayHistory()
    async let following = try? await client.getFollowedUserIds()

    likedEntries = await likes ?? []
    likedIds = Set(likedEntries.map { $0.track.id })
    followingIds = Set(await following ?? [])

    let remoteHistory = await history ?? []
    let sevenDaysAgo = Date().timeIntervalSince1970 * 1000 - 7 * 86_400_000
    let merged: [(id: Int, at: Double)] = remoteHistory.compactMap { entry -> (id: Int, at: Double)? in
      guard let trackId = entry.trackId ?? entry.track?.id else { return nil }
      return (id: trackId, at: entry.playedAt)
    } + localHistory.compactMap { entry -> (id: Int, at: Double)? in
      guard let trackId = entry.trackId ?? entry.track?.id else { return nil }
      return (id: trackId, at: entry.playedAt)
    }
    var seen = Set<Int>()
    allHistoryIds = []
    remoteHistoryRecentIds = []
    for (id, at) in merged.sorted(by: { $0.at > $1.at }) {
      if seen.insert(id).inserted {
        allHistoryIds.append(id)
        if at >= sevenDaysAgo { remoteHistoryRecentIds.append(id) }
      }
    }
  }

  // MARK: Wave seeds & taste

  private var activeHints: [String] {
    var hints: [String] = []
    let mood = findOption(WAVE_MOODS, waveSettings.mood.rawValue)
    if mood.id != "any" { hints += mood.tagHints }
    let activity = findOption(WAVE_ACTIVITIES, waveSettings.activity.rawValue)
    if activity.id != "any" { hints += activity.tagHints }
    let genre = findOption(WAVE_GENRES, waveSettings.genre.rawValue)
    if genre.id != "all" { hints += genre.tagHints }
    return hints
  }

  private func trackMatchesHints(_ track: ScTrack, _ hints: [String]) -> Bool {
    if hints.isEmpty { return false }
    let blob = "\(track.genre ?? "") \(track.tag_list ?? "") \(track.title)".lowercased()
    return hints.contains { blob.contains($0) }
  }

  private func uniquePreservingOrder(_ ids: [Int]) -> [Int] {
    var seen = Set<Int>()
    return ids.filter { seen.insert($0).inserted }
  }

  private func makeSeeds() -> [Int] {
    let hints = activeHints
    let recentLikedIds = Set(
      likedEntries
        .sorted { ($0.created_at) > ($1.created_at) }
        .prefix(25)
        .map { $0.track.id }
    )

    var matched: [Int] = []
    var other: [Int] = []
    for entry in likedEntries {
      if trackMatchesHints(entry.track, hints) {
        matched.append(entry.track.id)
      } else {
        other.append(entry.track.id)
      }
    }

    func recentFirst(_ ids: [Int]) -> [Int] {
      ids.filter { recentLikedIds.contains($0) }.shuffled() + ids.filter { !recentLikedIds.contains($0) }.shuffled()
    }

    var rawSeeds = recentFirst(uniquePreservingOrder(matched)) + recentFirst(uniquePreservingOrder(other))
    let likedAll = Array(likedIds)
    if rawSeeds.count < 10 {
      for id in likedAll.shuffled() where !rawSeeds.contains(id) {
        rawSeeds.append(id)
        if rawSeeds.count >= 10 { break }
      }
    }
    return uniquePreservingOrder(rawSeeds).prefix(10).map { $0 }
  }

  private func tasteProfile() -> (genres: [String], tags: [String], artistIds: [Int]) {
    var genreCounts: [String: Int] = [:]
    var tagCounts: [String: Int] = [:]
    var artistCounts: [Int: Int] = [:]

    for entry in likedEntries {
      let track = entry.track
      if let genre = track.genre?.lowercased().trimmingCharacters(in: .whitespaces), !genre.isEmpty {
        genreCounts[genre, default: 0] += 1
      }
      for tag in trackTagHints(track) {
        tagCounts[tag, default: 0] += 1
      }
      if let artistId = track.user?.id {
        artistCounts[artistId, default: 0] += 1
      }
    }

    let genres = genreCounts.sorted { $0.value > $1.value }.prefix(8).map(\.key)
    let tags = tagCounts.sorted { $0.value > $1.value }.prefix(14).map(\.key)
    let artistIds = artistCounts.sorted { $0.value > $1.value }.prefix(25).map(\.key)
    return (genres, tags, artistIds)
  }

  // MARK: Wave generation

  func refreshWave() {
    Task { await generateWave(append: false) }
  }

  func loadMoreWave() {
    Task { await generateWave(append: true) }
  }

  func generateWave(append: Bool) async {
    guard phase == .signedIn else { return }
    isWaveLoading = true
    defer { isWaveLoading = false }

    do {
      if likedEntries.isEmpty && followingIds.isEmpty {
        await reloadLibrary()
      }

      let limit = append ? 50 : 100
      let seeds = makeSeeds()
      let taste = tasteProfile()
      let hasCustomFilter = waveSettings.mood != .any || waveSettings.activity != .any || waveSettings.genre != .all

      var candidateMap: [Int: ScoredCandidateInput] = [:]
      func addCandidate(_ track: ScTrack, kind: String) {
        if let existing = candidateMap[track.id] {
          candidateMap[track.id] = ScoredCandidateInput(
            track: existing.track,
            sourceReason: existing.sourceReason,
            sourceKind: existing.sourceKind == "station" ? "station" : existing.sourceKind,
            coOccurrenceCount: existing.coOccurrenceCount + 1
          )
        } else {
          candidateMap[track.id] = ScoredCandidateInput(track: track, sourceReason: "", sourceKind: kind, coOccurrenceCount: 1)
        }
      }

      // 1. Liked-track stations
      let stationTracks: [[ScTrack]] = await withTaskGroup(of: [ScTrack].self) { group in
        for seedId in seeds {
          group.addTask { (try? await self.client.relatedTracks(trackId: seedId, limit: 40)) ?? [] }
        }
        for seedId in seeds.prefix(3) {
          group.addTask { (try? await self.client.trackStation(seedId: seedId)) ?? [] }
        }
        var collected: [[ScTrack]] = []
        for await tracks in group { collected.append(tracks) }
        return collected
      }
      for tracks in stationTracks {
        for track in tracks { addCandidate(track, kind: "station") }
      }

      // 2. Artist stations: likes by the artists you like + the tracks of related artists
      let artistSeeds = Array(taste.artistIds.prefix(3))
      let artistTracks: [[ScTrack]] = await withTaskGroup(of: [ScTrack].self) { group in
        for artistId in artistSeeds {
          group.addTask { (try? await self.client.userLikedTracks(userId: artistId, limit: 25)) ?? [] }
          group.addTask {
            guard let related = try? await self.client.relatedArtists(userId: artistId, limit: 4) else { return [] }
            var collected: [ScTrack] = []
            for ra in related.prefix(2) {
              if let tracks = try? await self.client.userTracks(userId: ra.id, limit: 15) {
                collected += tracks
              }
            }
            return collected
          }
        }
        var collected: [[ScTrack]] = []
        for await tracks in group { collected.append(tracks) }
        return collected
      }
      for tracks in artistTracks {
        for track in tracks { addCandidate(track, kind: "artist") }
      }

      // 3. Targeted search when a filter is set or the pool is thin
      if hasCustomFilter || candidateMap.count < max(35, Int(Double(limit) * 0.55)) {
        var queries = findOption(WAVE_MOODS, waveSettings.mood.rawValue).searchKeywords
        queries += findOption(WAVE_ACTIVITIES, waveSettings.activity.rawValue).searchKeywords
        queries += findOption(WAVE_GENRES, waveSettings.genre.rawValue).searchKeywords
        if queries.isEmpty { queries = Array(taste.genres.prefix(2)) }
        var seenQuery = Set<String>()
        let uniqueQueries = queries.filter { seenQuery.insert($0).inserted }.prefix(3)
        let searchTracks: [[ScTrack]] = await withTaskGroup(of: [ScTrack].self) { group in
          for query in uniqueQueries {
            group.addTask { (try? await self.client.searchTracks(query, limit: 35)) ?? [] }
          }
          var collected: [[ScTrack]] = []
          for await tracks in group { collected.append(tracks) }
          return collected
        }
        for tracks in searchTracks {
          for track in tracks { addCandidate(track, kind: "search") }
        }
      }

      var excludeIds = memory.excludeIds
      var excludeFps = memory.excludeFps
      if append {
        excludeIds += waveTracks.map { $0.track.id }
        excludeFps += waveTracks.map { buildFingerprintString($0.track) }
        excludeIds += queue.map { $0.id }
        excludeFps += queue.map { buildFingerprintString($0) }
      }

      let orderedCandidates = candidateMap.values.sorted { $0.track.id < $1.track.id }
      let result = dedupeAndRankWaveTracks(orderedCandidates, params: WaveGenerationParams(
        settings: waveSettings,
        seedTrackIds: seeds,
        excludeTrackIds: excludeIds,
        excludeFingerprints: excludeFps,
        likedTrackIds: Array(likedIds),
        historyTrackIds: allHistoryIds,
        followingUserIds: Array(followingIds.prefix(100)),
        tasteGenres: taste.genres,
        tasteTags: taste.tags,
        likedArtistIds: taste.artistIds,
        skippedArtistIds: memory.skipTally,
        dislikedArtistIds: memory.dislikedArtistIds,
        dislikedTags: memory.dislikedTags,
        recentHistoryTrackIds: remoteHistoryRecentIds,
        allowExploration: true,
        limit: limit
      ))

      if append {
        let existing = Set(waveTracks.map { $0.track.id })
        let fresh = result.tracks.filter { !existing.contains($0.track.id) }
        waveTracks.append(contentsOf: fresh)
        let existingQueueIds = Set(queue.map { $0.id })
        queue.append(contentsOf: fresh.map { $0.track }.filter { !existingQueueIds.contains($0.id) })
        if fresh.isEmpty {
          showToast("Новых треков под этот вайб пока не нашлось")
        }
      } else {
        waveTracks = result.tracks
        queue = result.tracks.map { $0.track }
        playIndex = -1
        if !queue.isEmpty {
          playQueueItem(at: 0, startPlaying: true)
        }
      }
    } catch {
      showToast(error.localizedDescription)
    }
  }

  // MARK: Playback

  private var currentTrack: ScTrack? {
    playIndex >= 0 && playIndex < queue.count ? queue[playIndex] : nil
  }

  func isCurrentTrackPlaying(_ track: ScTrack) -> Bool {
    currentTrack?.id == track.id && player.isPlaying
  }

  func playTrack(_ track: ScTrack) {
    guard let index = queue.firstIndex(where: { $0.id == track.id }) else {
      Task { await playExternal(track) }
      return
    }
    playQueueItem(at: index, startPlaying: true)
  }

  private func playExternal(_ track: ScTrack) async {
    do {
      let url = try await client.resolveStreamURL(track)
      player.load(track: track, url: url, autoplay: true)
      recordPlay(track)
    } catch {
      showToast(error.localizedDescription)
    }
  }

  private func playQueueItem(at index: Int, startPlaying: Bool) {
    guard queue.indices.contains(index) else { return }
    // Skip telemetry: bailing on a wave track inside 15s down-votes its artist.
    // Gate on player.currentTrack so programmatic queue swaps (e.g. after a dislike) don't log phantom skips.
    if let leaving = currentTrack, leavePlayedTooEarly(), player.currentTrack?.id == leaving.id {
      if let artistId = leaving.user?.id {
        memory.recordSkip(artistId: artistId)
      }
    }
    let track = queue[index]
    playIndex = index
    Task {
      do {
        let url = try await client.resolveStreamURL(track)
        player.load(track: track, url: url, autoplay: startPlaying)
        recordPlay(track)
      } catch {
        showToast(error.localizedDescription)
      }
    }
  }

  private func leavePlayedTooEarly() -> Bool {
    player.currentMs < 15_000
  }

  private func handleTrackEnded() {
    next()
  }

  func next() {
    guard !queue.isEmpty else { return }
    let target = playIndex + 1
    if target < queue.count {
      playQueueItem(at: target, startPlaying: true)
    } else if !appendInFlight {
      appendInFlight = true
      Task {
        await generateWave(append: true)
        if playIndex + 1 < queue.count {
          playQueueItem(at: playIndex + 1, startPlaying: true)
        } else {
          showToast("Волна закончилась — обнови, чтобы продолжить")
        }
        appendInFlight = false
      }
    }
  }

  func previous() {
    guard playIndex > 0 else { return }
    playQueueItem(at: playIndex - 1, startPlaying: true)
  }

  private var appendInFlight = false

  private func recordPlay(_ track: ScTrack) {
    let fingerprint = buildFingerprintString(track)
    memory.recordPlayed(trackId: track.id, fingerprint: fingerprint)
    let entry = ScPlayHistoryEntry(trackId: track.id, playedAt: Date().timeIntervalSince1970 * 1000, track: track)
    localHistory.removeAll { ($0.trackId ?? $0.track?.id) == track.id }
    localHistory.insert(entry, at: 0)
    Self.saveLocalHistory(localHistory)
    allHistoryIds = uniquePreservingOrder([track.id] + allHistoryIds)
    remoteHistoryRecentIds = uniquePreservingOrder([track.id] + remoteHistoryRecentIds)
  }

  func togglePlayPause() {
    player.togglePlay()
  }

  func seek(to ms: Double) {
    player.seek(to: ms)
  }

  // MARK: Search

  func search(_ query: String) async throws -> [ScTrack] {
    try await client.searchTracks(query, limit: 40)
  }

  // MARK: Likes & dislikes

  func isLiked(_ track: ScTrack) -> Bool { likedIds.contains(track.id) }

  func toggleLike(_ track: ScTrack) {
    let shouldLike = !likedIds.contains(track.id)
    if shouldLike { likedIds.insert(track.id) } else { likedIds.remove(track.id) }
    Task {
      do {
        try await client.toggleLike(trackId: track.id, liked: shouldLike)
        if shouldLike {
          likedEntries.insert(ScLikedTrackEntry(created_at: ISO8601DateFormatter().string(from: Date()), kind: "like", track: track), at: 0)
        } else {
          likedEntries.removeAll { $0.track.id == track.id }
        }
      } catch {
        if shouldLike { likedIds.remove(track.id) } else { likedIds.insert(track.id) }
        showToast("Не удалось обновить лайк: \(error.localizedDescription)")
      }
    }
  }

  func dislikeTrack(_ track: ScTrack) {
    let wasCurrent = currentTrack?.id == track.id
    let playedMs = player.currentMs
    let playingId = player.currentTrack?.id

    memory.recordDislike(
      trackId: track.id,
      fingerprint: buildFingerprintString(track),
      artistId: track.user?.id,
      tags: trackTagHints(track)
    )
    if wasCurrent && playedMs < 15_000, let artistId = track.user?.id {
      memory.recordSkip(artistId: artistId)
    }

    waveTracks.removeAll { $0.track.id == track.id }
    queue.removeAll { $0.id == track.id }

    if wasCurrent {
      player.stop() // currentTrack -> nil so the next play does not log a phantom skip
      if queue.isEmpty {
        playIndex = -1
      } else {
        let target = min(playIndex, queue.count - 1)
        playIndex = target
        playQueueItem(at: target, startPlaying: true)
      }
    } else if let playingId {
      playIndex = queue.firstIndex { $0.id == playingId } ?? -1
    }
    showToast("Убрано из вашей волны: \(track.title)")
  }

  // MARK: Toast

  func showToast(_ message: String) {
    toast = message
  }
}
