import Foundation

let SOUNDCLOUD_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36"
let API_BASE = "https://api-v2.soundcloud.com"

enum SoundCloudError: LocalizedError {
  case notAuthenticated
  case badStatus(Int, String)
  case decoding(String)
  case message(String)

  var errorDescription: String? {
    switch self {
    case .notAuthenticated: return "Не подключён аккаунт SoundCloud"
    case .badStatus(let code, let body): return "SoundCloud вернул HTTP \(code): \(body)"
    case .decoding(let what): return "Не удалось разобрать ответ SoundCloud (\(what))"
    case .message(let text): return text
    }
  }
}

func trackTagHints(_ track: ScTrack) -> [String] {
  let pieces = (track.tag_list ?? "")
    .split(whereSeparator: { $0 == " " || $0 == "," })
    .map { String($0).replacingOccurrences(of: "\"", with: "").trimmingCharacters(in: .whitespaces).lowercased() }
    .filter { $0.count >= 3 && $0.count <= 24 }
  let genre = (track.genre ?? "").trimmingCharacters(in: .whitespaces).lowercased()
  var hints = pieces
  if !genre.isEmpty { hints.append(genre) }
  var seen = Set<String>()
  return hints.filter { seen.insert($0).inserted }.prefix(8).map { $0 }
}

/// SoundCloud web API client (api-v2.soundcloud.com), ported from the desktop app.
/// When the embedded tunnel (Settings → Встроенный туннель) is running, every request
/// goes through sing-box (CONNECT + TLS); otherwise through URLSession/system network.
actor SoundCloudClient {
  private let session: URLSession
  private var cachedClientId: String?

  init(session: URLSession = .shared) {
    self.session = session
    self.cachedClientId = UserDefaults.standard.string(forKey: "wavecloud.client_id")
  }

  /// Fetches via the embedded sing-box proxy when it is running (iOS has no per-request
  /// proxy API), otherwise via URLSession (system network / system VPN).
  private func httpFetch(_ request: URLRequest) async throws -> (Data, HTTPURLResponse) {
    if SingBoxTunnel.shared.isRunning {
      let headers: [(String, String)] = (request.allHTTPHeaderFields ?? [:]).map { ($0.key, $0.value) }
      let proxyRequest = ProxyHTTPRequest(
        method: request.httpMethod ?? "GET",
        url: request.url!,
        headers: headers,
        body: request.httpBody
      )
      let proxyResponse = try await SingBoxTunnel.shared.proxyRequest(proxyRequest)
      guard let http = HTTPURLResponse(url: request.url!, statusCode: proxyResponse.status, httpVersion: "HTTP/1.1", headerFields: proxyResponse.headers) else {
        throw SoundCloudError.message("Не удалось сформировать ответ через туннель")
      }
      return (proxyResponse.body, http)
    }
    let (data, response) = try await session.data(for: request)
    guard let http = response as? HTTPURLResponse else {
      throw SoundCloudError.message("Пустой ответ от SoundCloud")
    }
    return (data, http)
  }

  // MARK: client_id bootstrap

  func clientId() async throws -> String {
    if let cached = cachedClientId { return cached }

    var homeRequest = URLRequest(url: URL(string: "https://soundcloud.com/")!)
    homeRequest.setValue(SOUNDCLOUD_USER_AGENT, forHTTPHeaderField: "User-Agent")
    let (homeData, homeResponse) = try await httpFetch(homeRequest)
    guard (200..<400).contains(homeResponse.statusCode) else {
      throw SoundCloudError.message("Не удалось загрузить soundcloud.com — проверьте VPN/сеть")
    }
    let html = String(data: homeData, encoding: .utf8) ?? ""

    let scriptPattern = #"<script[^>]+src=["']([^"']+\.js(?:\?[^"']*)?)["']"#
    guard let scriptRe = try? NSRegularExpression(pattern: scriptPattern, options: [.caseInsensitive]) else {
      throw SoundCloudError.message("Внутренняя ошибка разбора soundcloud.com")
    }
    let nsRange = NSRange(html.startIndex..<html.endIndex, in: html)
    let matches = scriptRe.matches(in: html, range: nsRange)
    let scriptURLs: [URL] = matches.compactMap { match in
      guard let range = Range(match.range(at: 1), in: html) else { return nil }
      let raw = String(html[range])
      guard let url = URL(string: raw, relativeTo: URL(string: "https://soundcloud.com/"))?.absoluteURL,
            url.host == "a-v2.sndcdn.com" else { return nil }
      return url
    }
    guard !scriptURLs.isEmpty else {
      throw SoundCloudError.message("Не найдены JS-бандлы SoundCloud для получения client_id")
    }

    let clientIdPatterns = [
      #"["']?client_id["']?\s*:\s*["']([a-zA-Z0-9]{20,40})["']"#,
      #"client_id\s*=\s*["']?([a-zA-Z0-9]{20,40})["']?"#,
      #"["']([a-zA-Z0-9]{32})["']"#,
    ]
    for scriptURL in scriptURLs.reversed().prefix(24) {
      var scriptRequest = URLRequest(url: scriptURL)
      scriptRequest.setValue(SOUNDCLOUD_USER_AGENT, forHTTPHeaderField: "User-Agent")
      scriptRequest.timeoutInterval = 10
      guard let (data, scriptResponse) = try? await httpFetch(scriptRequest),
            (200..<400).contains(scriptResponse.statusCode),
            let text = String(data: data, encoding: .utf8) else { continue }
      let fullRange = NSRange(text.startIndex..<text.endIndex, in: text)
      for pattern in clientIdPatterns {
        guard let re = try? NSRegularExpression(pattern: pattern) else { continue }
        for match in re.matches(in: text, range: fullRange) {
          guard let range = Range(match.range(at: 1), in: text) else { continue }
          let candidate = String(text[range])
          if await testClientId(candidate) {
            cachedClientId = candidate
            UserDefaults.standard.set(candidate, forKey: "wavecloud.client_id")
            return candidate
          }
        }
      }
    }
    throw SoundCloudError.message("Не удалось получить client_id SoundCloud")
  }

  private func testClientId(_ clientId: String) async -> Bool {
    guard let url = URL(string: "https://api-v2.soundcloud.com/resolve?url=https%3A%2F%2Fsoundcloud.com%2Fsoundcloud&client_id=\(clientId)") else { return false }
    var request = URLRequest(url: url)
    request.setValue(SOUNDCLOUD_USER_AGENT, forHTTPHeaderField: "User-Agent")
    request.timeoutInterval = 8
    guard let (_, response) = try? await httpFetch(request) else { return false }
    return (200..<400).contains(response.statusCode)
  }

  // MARK: Generic request helpers

  private func authorizedRequest(
    _ path: String,
    method: String = "GET",
    tokenOverride: String? = nil,
    omitAuth: Bool = false,
    includeClientId: Bool = true
  ) async throws -> URLRequest {
    var url: URL
    if path.hasPrefix("http"), let absolute = URL(string: path) {
      url = absolute
    } else if let base = URL(string: API_BASE + path) {
      url = base
    } else {
      throw SoundCloudError.message("Некорректный URL: \(path)")
    }

    if includeClientId, url.host == "api-v2.soundcloud.com" || url.host == "api.soundcloud.com" {
      var components = URLComponents(url: url, resolvingAgainstBaseURL: false)
      var items = components?.queryItems ?? []
      if !items.contains(where: { $0.name == "client_id" }) {
        items.append(URLQueryItem(name: "client_id", value: try await clientId()))
      }
      components?.queryItems = items
      url = components?.url ?? url
    }

    var request = URLRequest(url: url)
    request.httpMethod = method
    request.setValue(SOUNDCLOUD_USER_AGENT, forHTTPHeaderField: "User-Agent")
    request.setValue("application/json, text/plain, */*", forHTTPHeaderField: "Accept")
    if !omitAuth {
      guard let token = tokenOverride ?? KeychainStore.loadToken(), !token.isEmpty else {
        throw SoundCloudError.notAuthenticated
      }
      request.setValue("OAuth \(token)", forHTTPHeaderField: "Authorization")
    }
    return request
  }

  private func perform(
    _ path: String,
    method: String = "GET",
    tokenOverride: String? = nil,
    omitAuth: Bool = false
  ) async throws -> Data {
    let request = try await authorizedRequest(path, method: method, tokenOverride: tokenOverride, omitAuth: omitAuth)
    let (data, http) = try await httpFetch(request)
    guard (200..<300).contains(http.statusCode) else {
      let body = String(data: data, encoding: .utf8)?.prefix(300) ?? ""
      if http.statusCode == 401 {
        throw SoundCloudError.badStatus(401, "сессия отклонена — войди заново")
      }
      throw SoundCloudError.badStatus(http.statusCode, String(body))
    }
    return data
  }

  private func decode<T: Decodable>(_ data: Data, _ what: String) throws -> T {
    do {
      return try JSONDecoder().decode(T.self, from: data)
    } catch {
      throw SoundCloudError.decoding(what)
    }
  }

  // MARK: Account

  func getMe(tokenOverride: String? = nil) async throws -> ScUser {
    let data = try await perform("/me", tokenOverride: tokenOverride)
    return try decode(data, "me")
  }

  func getLikedTracks(tokenOverride: String? = nil, limit: Int = 200) async throws -> [ScLikedTrackEntry] {
    let me = try await getMe(tokenOverride: tokenOverride)
    var entries: [ScLikedTrackEntry] = []
    var seen = Set<Int>()
    var path: String? = "/users/\(me.id)/track_likes?limit=50&offset=0&linked_partitioning=1"
    for _ in 0..<4 {
      guard let current = path else { break }
      let data = try await perform(current, tokenOverride: tokenOverride)
      let page: ScLikesCollection = try decode(data, "track_likes")
      for wrapped in page.collection ?? [] {
        guard let entry = wrapped.value, !seen.contains(entry.track.id) else { continue }
        seen.insert(entry.track.id)
        entries.append(entry)
      }
      path = page.next_href
    }
    return Array(entries.prefix(max(1, limit)))
  }

  func getFollowedUserIds(tokenOverride: String? = nil) async throws -> [Int] {
    let me = try await getMe(tokenOverride: tokenOverride)
    let data = try await perform("/users/\(me.id)/followings/ids?limit=200&linked_partitioning=1", tokenOverride: tokenOverride)
    struct FollowingsIds: Codable { let collection: [Int]? }
    let decoded: FollowingsIds = try decode(data, "followings/ids")
    return decoded.collection ?? []
  }

  func getPlayHistory(tokenOverride: String? = nil, limit: Int = 100) async throws -> [ScPlayHistoryEntry] {
    let data = try await perform("/me/play-history/tracks?limit=\(limit)&offset=0&linked_partitioning=1", tokenOverride: tokenOverride)
    let page: ScHistoryCollection = try decode(data, "play-history")
    return (page.collection ?? []).compactMap { $0.value }
  }

  func toggleLike(trackId: Int, liked: Bool) async throws {
    let me = try await getMe()
    let method = liked ? "PUT" : "DELETE"
    _ = try await perform("/users/\(me.id)/track_likes/\(trackId)", method: method)
  }

  // MARK: Search & stations (for My Wave)

  func searchTracks(_ query: String, limit: Int = 35) async throws -> [ScTrack] {
    let encoded = query.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? query
    let data = try await perform("/search/tracks?q=\(encoded)&limit=\(limit)")
    let page: ScTracksCollection = try decode(data, "search")
    return (page.collection ?? []).compactMap { $0.value }
  }

  func relatedTracks(trackId: Int, limit: Int = 40) async throws -> [ScTrack] {
    let data = try await perform("/tracks/\(trackId)/related?limit=\(limit)")
    let page: ScTracksCollection = try decode(data, "related")
    return (page.collection ?? []).compactMap { $0.value }
  }

  func trackStation(seedId: Int) async throws -> [ScTrack] {
    let urn = "soundcloud:system-playlists:track-stations:\(seedId)"
    let encoded = urn.replacingOccurrences(of: ":", with: "%3A")
    let data = try await perform("/system-playlists/\(encoded)")
    let playlist: ScSystemPlaylist = try decode(data, "track-station")
    return (playlist.tracks ?? []).compactMap { $0.value }
  }

  func userLikedTracks(userId: Int, limit: Int = 25) async throws -> [ScTrack] {
    let data = try await perform("/users/\(userId)/likes?limit=\(limit)")
    let page: ScUserLikesCollection = try decode(data, "user likes")
    return (page.collection ?? []).compactMap { $0.value }.compactMap { $0.track }
  }

  func relatedArtists(userId: Int, limit: Int = 4) async throws -> [ScUser] {
    let data = try await perform("/users/\(userId)/relatedartists?limit=\(limit)")
    let page: ScRelatedArtistsCollection = try decode(data, "relatedartists")
    return (page.collection ?? []).compactMap { $0.value }
  }

  func userTracks(userId: Int, limit: Int = 15) async throws -> [ScTrack] {
    let data = try await perform("/users/\(userId)/tracks?limit=\(limit)")
    let page: ScTracksCollection = try decode(data, "user tracks")
    return (page.collection ?? []).compactMap { $0.value }
  }

  // MARK: Streaming

  /// Picks the best unencrypted transcoding and resolves the CDN URL (same rules as desktop).
  func resolveStreamURL(_ track: ScTrack) async throws -> URL {
    let transcodings = track.media?.transcodings ?? []
    let unencrypted = transcodings.filter {
      $0.format?.protocol == "hls" || $0.format?.protocol == "progressive"
    }
    // Progressive MP3 works with byte ranges in the AVAssetResourceLoader path; prefer it.
    let progressive = unencrypted.filter { $0.format?.protocol == "progressive" }
    let nonSnipped = unencrypted.filter { !($0.snipped ?? false) }
    let nonSnippedProgressive = progressive.filter { !($0.snipped ?? false) }
    guard let chosen = nonSnippedProgressive.first ?? progressive.first ?? nonSnipped.first ?? unencrypted.first else {
      throw SoundCloudError.message("Трек недоступен для стриминга (только зашифрованные версии)")
    }
    var urlString = chosen.url
    if let authorization = track.track_authorization, !authorization.isEmpty {
      let separator = urlString.contains("?") ? "&" : "?"
      urlString += "\(separator)track_authorization=\(authorization.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? authorization)"
    }
    let data = try await perform(urlString, omitAuth: false)
    let resolved: ScStreamURL = try decode(data, "stream resolve")
    guard let raw = resolved.url, let url = URL(string: raw) else {
      throw SoundCloudError.message("SoundCloud не вернул ссылку на поток")
    }
    return url
  }
}
