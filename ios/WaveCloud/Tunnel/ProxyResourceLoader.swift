import Foundation
import AVFoundation
import UniformTypeIdentifiers

/// AVURLAsset resource loader that serves `wcstream://` assets by fetching bytes
/// over HTTPS through the embedded sing-box proxy (CONNECT + TLS).
///
/// Why: AVPlayer cannot use a per-request proxy, and SoundCloud CDN is blocked on
/// RU/BY networks. This routes only this asset's traffic through the tunnel.
final class ProxyResourceLoader: NSObject, AVAssetResourceLoaderDelegate {
  static let scheme = "wcstream"

  private let sourceURL: URL
  private var cachedPlaylist: Data?

  init(sourceURL: URL) {
    self.sourceURL = sourceURL
  }

  // MARK: URL encoding

  static func proxyURL(for remote: URL) -> URL {
    URL(string: "\(scheme)://payload/\(base64URLEncode(remote.absoluteString))")!
  }

  static func remoteURL(from proxy: URL) -> URL? {
    guard proxy.scheme == scheme, proxy.host == "payload" else { return nil }
    let pathComponent = proxy.path.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
    guard !pathComponent.isEmpty,
          let decoded = base64URLDecode(pathComponent),
          let url = URL(string: decoded),
          url.scheme == "https" else { return nil }
    return url
  }

  private static func base64URLEncode(_ string: String) -> String {
    Data(string.utf8).base64EncodedString()
      .replacingOccurrences(of: "+", with: "-")
      .replacingOccurrences(of: "/", with: "_")
      .replacingOccurrences(of: "=", with: "")
  }

  private static func base64URLDecode(_ string: String) -> String? {
    var normalized = string.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
    let padding = (4 - (normalized.count % 4)) % 4
    normalized += String(repeating: "=", count: padding)
    guard let data = Data(base64Encoded: normalized) else { return nil }
    return String(data: data, encoding: .utf8)
  }

  /// AVPlayerItem that streams `remote` through the tunnel, or nil when the tunnel is off.
  static func makePlayerItem(for remote: URL) -> AVPlayerItem? {
    guard SingBoxTunnel.shared.isRunning, remote.scheme?.lowercased() == "https" else { return nil }
    let asset = AVURLAsset(url: proxyURL(for: remote))
    let loader = ProxyResourceLoader(sourceURL: remote)
    asset.resourceLoader.setDelegate(loader, queue: DispatchQueue(label: "wavecloud.proxy-loader"))
    // Keep the loader alive as long as the asset lives.
    objc_setAssociatedObject(asset, &ProxyResourceLoader.associationKey, loader, .OBJC_ASSOCIATION_RETAIN_NONATOMIC)
    return AVPlayerItem(asset: asset)
  }

  private static var associationKey: UInt8 = 0

  // MARK: delegate

  func resourceLoader(
    _ resourceLoader: AVAssetResourceLoader,
    shouldWaitForLoadingOfRequestedResource loadingRequest: AVAssetResourceLoadingRequest
  ) -> Bool {
    Task { await handle(loadingRequest) }
    return true
  }

  func resourceLoader(
    _ resourceLoader: AVAssetResourceLoader,
    didCancelLoadingRequest loadingRequest: AVAssetResourceLoadingRequest
  ) {}

  private var isM3U8: Bool {
    sourceURL.pathExtension.lowercased() == "m3u8"
  }

  private func handle(_ loadingRequest: AVAssetResourceLoadingRequest) async {
    do {
      if isM3U8 {
        try await handlePlaylist(loadingRequest)
        loadingRequest.finishLoading()
        return
      }
      if let infoRequest = loadingRequest.contentInformationRequest {
        let response = try await rangeRequest(range: "bytes=0-0")
        let total = contentRangeTotal(from: response.headers["content-range"]) ?? Int64(response.body.count)
        infoRequest.contentLength = total
        infoRequest.byteRangeAccessSupported = true
        infoRequest.contentType = uti(forContentType: response.headers["content-type"])
      }
      if let dataRequest = loadingRequest.dataRequest {
        let offset = Int64(dataRequest.currentOffset)
        let requested = Int64(dataRequest.requestedLength)
        let response = try await rangeRequest(range: "bytes=\(offset)-\(offset + requested - 1)")
        dataRequest.respond(with: response.body)
      }
      loadingRequest.finishLoading()
    } catch {
      loadingRequest.finishLoading(with: error)
    }
  }

  private func handlePlaylist(_ loadingRequest: AVAssetResourceLoadingRequest) async throws {
    let playlist: Data
    if let cached = cachedPlaylist {
      playlist = cached
    } else {
      let response = try await fetch(sourceURL)
      guard (200..<300).contains(response.status) else {
        throw ProxyHTTPError.badResponse("плейлист не загрузился (HTTP \(response.status))")
      }
      playlist = rewritePlaylist(response.body)
      cachedPlaylist = playlist
    }

    if let infoRequest = loadingRequest.contentInformationRequest {
      infoRequest.contentLength = Int64(playlist.count)
      infoRequest.byteRangeAccessSupported = false
      infoRequest.contentType = "public.m3u-playlist"
    }
    if let dataRequest = loadingRequest.dataRequest {
      dataRequest.respond(with: playlist)
    }
  }

  /// Rewrites relative/absolute playlist URIs to wcstream:// URLs so segments and keys
  /// also flow through the embedded proxy.
  private func rewritePlaylist(_ body: Data) -> Data {
    guard let text = String(data: body, encoding: .utf8) else { return body }
    let base = sourceURL
    var lines: [String] = []
    for rawLine in text.split(separator: "\n", omittingEmptySubsequences: false) {
      var line = String(rawLine)
      let trimmed = line.trimmingCharacters(in: .whitespaces)
      if trimmed.isEmpty {
        lines.append(line)
        continue
      }
      if trimmed.hasPrefix("#") {
        // Rewrite URI="..." attributes (EXT-X-KEY, EXT-X-MAP, EXT-X-MEDIA) to proxied URLs.
        line = Self.rewriteURIAttributes(in: line, base: base)
        lines.append(line)
        continue
      }
      if let segment = URL(string: trimmed, relativeTo: base)?.absoluteURL {
        lines.append(Self.proxyURL(for: segment).absoluteString)
      } else {
        lines.append(line)
      }
    }
    return Data(lines.joined(separator: "\n").utf8)
  }

  private static func rewriteURIAttributes(in line: String, base: URL) -> String {
    guard let regex = try? NSRegularExpression(pattern: #"URI="([^"]+)""#) else { return line }
    let nsRange = NSRange(line.startIndex..<line.endIndex, in: line)
    let matches = regex.matches(in: line, range: nsRange)
    guard !matches.isEmpty else { return line }
    var result = ""
    var cursor = line.startIndex
    for match in matches {
      guard let valueRange = Range(match.range(at: 1), in: line) else { continue }
      let fullRange = Range(match.range, in: line)!
      result += line[cursor..<fullRange.lowerBound]
      let value = String(line[valueRange])
      if let url = URL(string: value, relativeTo: base)?.absoluteURL {
        result += "URI=\"\(proxyURL(for: url).absoluteString)\""
      } else {
        result += String(line[fullRange])
      }
      cursor = fullRange.upperBound
    }
    result += line[cursor...]
    return result
  }

  // MARK: HTTP

  private func fetch(_ url: URL) async throws -> ProxyHTTPResponse {
    guard SingBoxTunnel.shared.isRunning else { throw ProxyHTTPError.proxyUnavailable }
    return try await SingBoxTunnel.shared.proxyRequest(ProxyHTTPRequest(
      method: "GET",
      url: url,
      headers: [
        ("User-Agent", SOUNDCLOUD_USER_AGENT),
        ("Accept", "*/*"),
      ],
      body: nil
    ))
  }

  private func rangeRequest(range: String) async throws -> ProxyHTTPResponse {
    guard SingBoxTunnel.shared.isRunning else { throw ProxyHTTPError.proxyUnavailable }
    return try await SingBoxTunnel.shared.proxyRequest(ProxyHTTPRequest(
      method: "GET",
      url: sourceURL,
      headers: [
        ("User-Agent", SOUNDCLOUD_USER_AGENT),
        ("Accept", "*/*"),
        ("Range", range),
      ],
      body: nil
    ))
  }

  private func contentRangeTotal(from header: String?) -> Int64? {
    guard let header else { return nil }
    guard let slash = header.lastIndex(of: "/") else { return nil }
    return Int64(header[header.index(after: slash)...])
  }

  private func uti(forContentType contentType: String?) -> String {
    let mime = contentType?.lowercased() ?? ""
    if let type = UTType(mimeType: mime)?.identifier, !type.isEmpty, mime.starts(with: "audio") {
      return type
    }
    if mime.contains("mpeg") || mime.contains("mp3") { return "public.mp3" }
    if mime.contains("mp4") || mime.contains("m4a") { return "public.mpeg-4-audio" }
    if mime.contains("aac") { return "public.aac-audio" }
    if mime.contains("mpegurl") { return "public.m3u-playlist" }
    let ext = sourceURL.pathExtension.lowercased()
    if ext == "mp3" { return "public.mp3" }
    if ext == "m4a" || ext == "mp4" { return "public.mpeg-4-audio" }
    if ext == "ts" { return "public.mpeg-2-transport-stream" }
    return "public.audio"
  }
}
