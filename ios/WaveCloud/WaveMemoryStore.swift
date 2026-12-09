import Foundation

/// Persisted wave memory: survives app restarts (mirrors the desktop localStorage behavior).
struct WaveMemory: Codable {
  var playedIds: [Int] = []
  var playedFps: [String] = []
  /// Skipped-artist ids, repeated per skip (max 3 per artist), oldest first.
  var skips: [Int] = []
  var dislikedIds: [Int] = []
  var dislikedFps: [String] = []
  var dislikedArtistIds: [Int] = []
  var dislikedTags: [String] = []

  static let playedCap = 600
  static let fpsCap = 600
  static let skipCap = 240
  static let dislikedCap = 600
  static let dislikedArtistCap = 200
  static let dislikedTagCap = 80
}

@MainActor
final class WaveMemoryStore: ObservableObject {
  private let key = "wavecloud_wave_memory_v1"
  @Published private(set) var memory: WaveMemory

  init() {
    memory = WaveMemoryStore.load(key: key)
  }

  private static func load(key: String) -> WaveMemory {
    guard let data = UserDefaults.standard.data(forKey: key),
          let decoded = try? JSONDecoder().decode(WaveMemory.self, from: data) else {
      return WaveMemory()
    }
    return decoded
  }

  private func save() {
    if let data = try? JSONEncoder().encode(memory) {
      UserDefaults.standard.set(data, forKey: key)
    }
  }

  private static func tail<T: Equatable>(_ list: [T], _ value: T, cap: Int) -> [T] {
    var next = list.filter { $0 != value }
    next.append(value)
    if next.count > cap { next = Array(next.suffix(cap)) }
    return next
  }

  func recordPlayed(trackId: Int, fingerprint: String) {
    memory.playedIds = WaveMemoryStore.tail(memory.playedIds, trackId, cap: WaveMemory.playedCap)
    memory.playedFps = WaveMemoryStore.tail(memory.playedFps, fingerprint, cap: WaveMemory.fpsCap)
    save()
  }

  func recordSkip(artistId: Int) {
    var counts: [Int: Int] = [:]
    for id in memory.skips { counts[id, default: 0] += 1 }
    counts[artistId, default: 0] += 1
    let skips = counts.keys.sorted().flatMap { id in
      Array(repeating: id, count: min(3, counts[id] ?? 0))
    }
    memory.skips = Array(skips.suffix(WaveMemory.skipCap))
    save()
  }

  func recordDislike(trackId: Int, fingerprint: String, artistId: Int?, tags: [String]) {
    memory.dislikedIds = WaveMemoryStore.tail(memory.dislikedIds, trackId, cap: WaveMemory.dislikedCap)
    memory.dislikedFps = WaveMemoryStore.tail(memory.dislikedFps, fingerprint, cap: WaveMemory.fpsCap)
    if let artistId {
      memory.dislikedArtistIds = WaveMemoryStore.tail(memory.dislikedArtistIds, artistId, cap: WaveMemory.dislikedArtistCap)
    }
    var tagSet = memory.dislikedTags
    for tag in tags {
      let normalized = tag.lowercased().trimmingCharacters(in: .whitespaces)
      if normalized.count >= 3 && !tagSet.contains(normalized) { tagSet.append(normalized) }
    }
    memory.dislikedTags = Array(tagSet.suffix(WaveMemory.dislikedTagCap))
    memory.playedIds = WaveMemoryStore.tail(memory.playedIds, trackId, cap: WaveMemory.playedCap)
    memory.playedFps = WaveMemoryStore.tail(memory.playedFps, fingerprint, cap: WaveMemory.fpsCap)
    save()
  }

  var excludeIds: [Int] { Array(Set(memory.dislikedIds + memory.playedIds)) }
  var excludeFps: [String] { Array(Set(memory.dislikedFps + memory.playedFps)) }

  var skipTally: [Int] { memory.skips }
  var dislikedArtistIds: [Int] { memory.dislikedArtistIds }
  var dislikedTags: [String] { memory.dislikedTags }

  func resetAll() {
    memory = WaveMemory()
    save()
  }
}
