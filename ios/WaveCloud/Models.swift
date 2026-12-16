import Foundation

struct ScUser: Codable, Identifiable, Hashable {
  let id: Int
  let username: String
  let avatar_url: String?
  let permalink_url: String?
  let followers_count: Int?
  let city: String?
}

struct ScTrackUser: Codable, Hashable {
  let id: Int
  let username: String
  let avatar_url: String?
}

struct ScFormat: Codable, Hashable {
  let `protocol`: String?
  let mime_type: String?
}

struct ScTranscoding: Codable, Hashable {
  let url: String
  let preset: String?
  let duration: Int?
  let snipped: Bool?
  let format: ScFormat?
}

struct ScMedia: Codable, Hashable {
  let transcodings: [ScTranscoding]?
}

struct ScTrack: Codable, Identifiable, Hashable {
  let id: Int
  let title: String
  let duration: Int?
  let full_duration: Int?
  let permalink_url: String?
  let artwork_url: String?
  let genre: String?
  let tag_list: String?
  let policy: String?
  let track_authorization: String?
  let playback_count: Int?
  let created_at: String?
  let user: ScTrackUser?
  let media: ScMedia?
}

struct ScLikedTrackEntry: Codable, Hashable {
  let created_at: String
  let kind: String?
  let track: ScTrack
}

/// SoundCloud returns history rows with either unix-ms numbers or ISO strings depending on the endpoint.
struct ScPlayHistoryEntry: Codable, Hashable {
  let trackId: Int?
  let playedAt: Double // unix milliseconds, 0 when unknown
  let track: ScTrack?

  private enum CodingKeys: String, CodingKey {
    case played_at, track_id, track
  }

  init(from decoder: Decoder) throws {
    let container = try decoder.container(keyedBy: CodingKeys.self)
    trackId = try? container.decode(Int.self, forKey: .track_id)
    if let number = try? container.decode(Double.self, forKey: .played_at) {
      playedAt = number > 1e12 ? number : number * 1000
    } else if let raw = try? container.decode(String.self, forKey: .played_at) {
      if let number = Double(raw) {
        playedAt = number > 1e12 ? number : number * 1000
      } else {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let date = formatter.date(from: raw) {
          playedAt = date.timeIntervalSince1970 * 1000
        } else {
          playedAt = 0
        }
      }
    } else {
      playedAt = 0
    }
    track = try? container.decode(ScTrack.self, forKey: .track)
  }

  init(trackId: Int?, playedAt: Double, track: ScTrack?) {
    self.trackId = trackId
    self.playedAt = playedAt
    self.track = track
  }

  func encode(to encoder: Encoder) throws {
    var container = encoder.container(keyedBy: CodingKeys.self)
    try container.encodeIfPresent(trackId, forKey: .track_id)
    try container.encode(playedAt, forKey: .played_at)
    try container.encodeIfPresent(track, forKey: .track)
  }
}

struct WaveTrackItem: Identifiable, Hashable {
  let id: Int
  let track: ScTrack
  let reason: String
  let score: Double
}

/// Decodes one element, swallowing its failure so one bad row does not kill the batch.
struct FailableDecodable<Base: Decodable>: Decodable {
  let value: Base?
  init(from decoder: Decoder) throws {
    value = try? Base(from: decoder)
  }
}

struct ScLikesCollection: Decodable {
  let collection: [FailableDecodable<ScLikedTrackEntry>]?
  let next_href: String?
}

struct ScTracksCollection: Decodable {
  let collection: [FailableDecodable<ScTrack>]?
  let next_href: String?
}

struct ScHistoryCollection: Decodable {
  let collection: [FailableDecodable<ScPlayHistoryEntry>]?
  let next_href: String?
}

struct ScSystemPlaylist: Decodable {
  let tracks: [FailableDecodable<ScTrack>]?
}

struct ScUserLikesCollection: Decodable {
  let collection: [FailableDecodable<ScUserLikeEntry>]?
}

struct ScUserLikeEntry: Codable {
  let track: ScTrack?
}

struct ScRelatedArtistsCollection: Decodable {
  let collection: [FailableDecodable<ScUser>]?
}

struct ScStreamURL: Decodable {
  let url: String?
}

extension ScTrack {
  /// Higher-resolution artwork variant (SoundCloud serves -t500x500 / -large / -t300x300).
  var artwork500: String? {
    guard let raw = artwork_url else { return nil }
    return raw
      .replacingOccurrences(of: "-large", with: "-t500x500")
      .replacingOccurrences(of: "-t67x67", with: "-t500x500")
      .replacingOccurrences(of: "-t50x50", with: "-t500x500")
  }
}
