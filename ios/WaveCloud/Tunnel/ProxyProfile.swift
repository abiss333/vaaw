import Foundation

/// Swift port of the desktop app's proxy URI parser (src/shared/proxyParser.ts).
/// Supported node URIs: vless://, ss://, trojan://, vmess://.
/// Subscriptions: base64 or plain-text bodies containing node URIs.
struct ParsedNode {
  enum Proto: String {
    case vless, ss = "shadowsocks", trojan, vmess
  }

  var proto: Proto
  var label: String
  var server: String
  var port: Int
  var raw: String

  // vless / vmess
  var uuid: String?
  // ss / trojan
  var password: String?
  var method: String?

  var transport: String // tcp | ws | grpc | httpupgrade
  var security: String // vless: none|tls|reality ; trojan: tls|none ; ss: method ; vmess: auto/none/tls
  var flow: String?
  var sni: String?
  var fp: String?
  var pbk: String?
  var sid: String?
  var alpn: [String]?
  var allowInsecure: Bool
  var wsPath: String?
  var wsHost: String?
  var grpcServiceName: String?
  var alterId: Int
  var vmessTLS: Bool

  var redactedSummary: String {
    "\(proto.rawValue.uppercased()) · \(server):\(port)\(sni.map { " · SNI \($0)" } ?? "")"
  }
}

enum ProxyParseError: LocalizedError {
  case empty
  case unsupported
  case message(String)

  var errorDescription: String? {
    switch self {
    case .empty: return "Пустой ввод"
    case .unsupported: return "Поддерживаются ссылки vless://, ss://, trojan://, vmess://"
    case .message(let text): return text
    }
  }
}

enum ProxyProfile {
  // MARK: helpers

  static func decodeBase64Flexible(_ input: String) -> String? {
    let cleaned = input
      .trimmingCharacters(in: .whitespacesAndNewlines)
      .components(separatedBy: CharacterSet.whitespacesAndNewlines)
      .joined()
    guard !cleaned.isEmpty else { return nil }
    var normalized = cleaned.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
    let padding = (4 - (normalized.count % 4)) % 4
    normalized += String(repeating: "=", count: padding)
    guard let data = Data(base64Encoded: normalized) else { return nil }
    return String(data: data, encoding: .utf8)
  }

  static func splitHostPort(_ hostPort: String) -> (host: String, port: Int)? {
    let trimmed = hostPort.trimmingCharacters(in: .whitespaces)
    guard !trimmed.isEmpty else { return nil }

    if trimmed.hasPrefix("[") {
      guard let close = trimmed.firstIndex(of: "]") else { return nil }
      let host = String(trimmed[trimmed.index(after: trimmed.startIndex)..<close])
      let rest = trimmed[trimmed.index(after: close)...]
      guard rest.hasPrefix(":"), let port = Int(rest.dropFirst()), !host.isEmpty, port >= 1, port <= 65535 else { return nil }
      return (host, port)
    }

    guard let colon = trimmed.lastIndex(of: ":") else { return nil }
    let host = String(trimmed[..<colon])
    guard let port = Int(trimmed[trimmed.index(after: colon)...]), !host.isEmpty, port >= 1, port <= 65535 else { return nil }
    return (host, port)
  }

  static func safeDecode(_ value: String) -> String {
    value.removingPercentEncoding ?? value
  }

  static func normalizeUtlsFingerprint(_ value: String?) -> String? {
    guard let raw = value?.trimmingCharacters(in: .whitespaces).lowercased(), !raw.isEmpty else { return nil }
    let supported = ["chrome", "firefox", "edge", "safari", "360", "qq", "ios", "android", "random", "randomized"]
    if supported.contains(raw) { return raw }
    if raw.contains("firefox") { return "firefox" }
    if raw.contains("safari") || raw.contains("ios") { return "safari" }
    if raw.contains("edge") { return "edge" }
    if raw.contains("android") { return "android" }
    return "chrome"
  }

  static func queryItems(_ query: String) -> [String: String] {
    var result: [String: String] = [:]
    for pair in query.split(separator: "&") {
      let parts = pair.split(separator: "=", maxSplits: 1, omittingEmptySubsequences: false)
      guard let key = parts.first else { continue }
      let value = parts.count > 1 ? String(parts[1]) : ""
      result[String(key)] = safeDecode(value)
    }
    return result
  }

  // MARK: node URI parsing

  static func parseNodeURI(_ input: String) throws -> ParsedNode {
    let uri = input.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !uri.isEmpty else { throw ProxyParseError.empty }

    let hashIdx = uri.firstIndex(of: "#")
    let label = hashIdx.map { safeDecode(String(uri[uri.index(after: $0)...])) } ?? ""
    let withoutHash = hashIdx.map { String(uri[..<$0]) } ?? uri

    if withoutHash.hasPrefix("vless://") { return try parseVless(withoutHash, label: label, raw: uri) }
    if withoutHash.hasPrefix("ss://") { return try parseShadowsocks(withoutHash, label: label, raw: uri) }
    if withoutHash.hasPrefix("trojan://") { return try parseTrojan(withoutHash, label: label, raw: uri) }
    if withoutHash.hasPrefix("vmess://") { return try parseVmess(withoutHash, label: label, raw: uri) }
    throw ProxyParseError.unsupported
  }

  private static func parseVless(_ uri: String, label: String, raw: String) throws -> ParsedNode {
    let body = String(uri.dropFirst("vless://".count))
    let qIdx = body.firstIndex(of: "?")
    let authority = qIdx.map { String(body[..<$0]) } ?? body
    let queryStr = qIdx.map { String(body[body.index(after: $0)...]) } ?? ""
    guard let atIdx = authority.firstIndex(of: "@") else {
      throw ProxyParseError.message("Некорректный VLESS URI: отсутствует UUID@server:port")
    }
    let uuid = safeDecode(String(authority[..<atIdx]))
    guard !uuid.isEmpty, let hostPort = splitHostPort(String(authority[authority.index(after: atIdx)...])) else {
      throw ProxyParseError.message("Некорректный адрес сервера или порт в VLESS URI")
    }
    let params = queryItems(queryStr)
    let security = params["security"] ?? "none"
    let alpnRaw = params["alpn"]
    let node = ParsedNode(
      proto: .vless,
      label: label.isEmpty ? "VLESS (\(hostPort.host))" : label,
      server: hostPort.host,
      port: hostPort.port,
      raw: raw,
      uuid: uuid,
      password: nil,
      method: nil,
      transport: params["type"] ?? "tcp",
      security: security,
      flow: params["flow"],
      sni: params["sni"],
      fp: normalizeUtlsFingerprint(params["fp"] ?? params["fingerprint"]),
      pbk: params["pbk"],
      sid: params["sid"],
      alpn: alpnRaw?.split(separator: ",").map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty },
      allowInsecure: params["allowInsecure"] == "1" || params["insecure"] == "1",
      wsPath: params["path"],
      wsHost: params["host"],
      grpcServiceName: params["serviceName"],
      alterId: 0,
      vmessTLS: false
    )
    if security == "reality" && (node.pbk ?? "").isEmpty {
      throw ProxyParseError.message("Для VLESS + Reality не указан параметр pbk (Public Key)")
    }
    return node
  }

  private static func parseShadowsocks(_ uri: String, label: String, raw: String) throws -> ParsedNode {
    let body = String(uri.dropFirst("ss://".count))
    let qIdx = body.firstIndex(of: "?")
    let mainPart = qIdx.map { String(body[..<$0]) } ?? body

    var method = ""
    var password = ""
    var hostPort: (host: String, port: Int)?

    if let atIdx = mainPart.firstIndex(of: "@") {
      let userInfoRaw = safeDecode(String(mainPart[..<atIdx]))
      hostPort = splitHostPort(String(mainPart[mainPart.index(after: atIdx)...]))
      let decoded = userInfoRaw.contains(":") ? userInfoRaw : (decodeBase64Flexible(userInfoRaw) ?? "")
      guard let colon = decoded.firstIndex(of: ":") else {
        throw ProxyParseError.message("Некорректные данные метода/пароля Shadowsocks")
      }
      method = String(decoded[..<colon])
      password = String(decoded[decoded.index(after: colon)...])
    } else {
      guard let decoded = decodeBase64Flexible(mainPart), let decAt = decoded.lastIndex(of: "@") else {
        throw ProxyParseError.message("Некорректный формат Shadowsocks ss://")
      }
      let creds = String(decoded[..<decAt])
      hostPort = splitHostPort(String(decoded[decoded.index(after: decAt)...]))
      guard let colon = creds.firstIndex(of: ":") else {
        throw ProxyParseError.message("Некорректный формат метода/пароля в ss://")
      }
      method = String(creds[..<colon])
      password = String(creds[creds.index(after: colon)...])
    }

    guard let hp = hostPort, !method.isEmpty else {
      throw ProxyParseError.message("Некорректный адрес или метод шифрования Shadowsocks")
    }
    return ParsedNode(
      proto: .ss,
      label: label.isEmpty ? "Shadowsocks (\(hp.host))" : label,
      server: hp.host,
      port: hp.port,
      raw: raw,
      uuid: nil,
      password: password,
      method: method,
      transport: "tcp",
      security: method,
      flow: nil,
      sni: nil,
      fp: nil,
      pbk: nil,
      sid: nil,
      alpn: nil,
      allowInsecure: false,
      wsPath: nil,
      wsHost: nil,
      grpcServiceName: nil,
      alterId: 0,
      vmessTLS: false
    )
  }

  private static func parseTrojan(_ uri: String, label: String, raw: String) throws -> ParsedNode {
    let body = String(uri.dropFirst("trojan://".count))
    let qIdx = body.firstIndex(of: "?")
    let authority = qIdx.map { String(body[..<$0]) } ?? body
    let queryStr = qIdx.map { String(body[body.index(after: $0)...]) } ?? ""
    guard let atIdx = authority.firstIndex(of: "@") else {
      throw ProxyParseError.message("Некорректный Trojan URI: отсутствует password@server:port")
    }
    let password = safeDecode(String(authority[..<atIdx]))
    guard !password.isEmpty, let hostPort = splitHostPort(String(authority[authority.index(after: atIdx)...])) else {
      throw ProxyParseError.message("Некорректный адрес сервера или порт в Trojan URI")
    }
    let params = queryItems(queryStr)
    let alpnRaw = params["alpn"]
    return ParsedNode(
      proto: .trojan,
      label: label.isEmpty ? "Trojan (\(hostPort.host))" : label,
      server: hostPort.host,
      port: hostPort.port,
      raw: raw,
      uuid: nil,
      password: password,
      method: nil,
      transport: params["type"] ?? "tcp",
      security: params["security"] ?? "tls",
      flow: nil,
      sni: params["sni"] ?? hostPort.host,
      fp: normalizeUtlsFingerprint(params["fp"] ?? params["fingerprint"]),
      pbk: nil,
      sid: nil,
      alpn: alpnRaw?.split(separator: ",").map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty },
      allowInsecure: params["allowInsecure"] == "1" || params["insecure"] == "1",
      wsPath: params["path"],
      wsHost: params["host"],
      grpcServiceName: params["serviceName"],
      alterId: 0,
      vmessTLS: false
    )
  }

  private static func parseVmess(_ uri: String, label: String, raw: String) throws -> ParsedNode {
    let body = String(uri.dropFirst("vmess://".count))
    guard let decoded = decodeBase64Flexible(body),
          let objData = decoded.data(using: .utf8),
          let obj = try? JSONSerialization.jsonObject(with: objData) as? [String: Any] else {
      throw ProxyParseError.message("Некорректный JSON внутри ссылки vmess://")
    }
    let server = (obj["add"] as? String ?? "").trimmingCharacters(in: .whitespaces)
    let uuid = (obj["id"] as? String ?? "").trimmingCharacters(in: .whitespaces)
    let portRaw = obj["port"]
    let port = Int("\(portRaw ?? "")") ?? 0
    guard !server.isEmpty, (1...65535).contains(port), !uuid.isEmpty else {
      throw ProxyParseError.message("Некорректные поля сервера/порта/UUID в vmess://")
    }
    let alterId = Int("\(obj["aid"] ?? "0")") ?? 0
    let scy = (obj["scy"] as? String) ?? "auto"
    let net = (obj["net"] as? String) ?? "tcp"
    let tls = ((obj["tls"] as? String) ?? "").lowercased() == "tls"
    let hostField = obj["host"] as? String
    let pathField = obj["path"] as? String
    let ps = (obj["ps"] as? String) ?? ""
    return ParsedNode(
      proto: .vmess,
      label: ps.isEmpty ? (label.isEmpty ? "VMess (\(server))" : label) : ps,
      server: server,
      port: port,
      raw: raw,
      uuid: uuid,
      password: nil,
      method: nil,
      transport: net,
      security: scy,
      flow: nil,
      sni: (obj["sni"] as? String) ?? hostField,
      fp: nil,
      pbk: nil,
      sid: nil,
      alpn: nil,
      allowInsecure: false,
      wsPath: pathField,
      wsHost: hostField,
      grpcServiceName: net == "grpc" ? (pathField ?? "grpc") : nil,
      alterId: alterId,
      vmessTLS: tls
    )
  }

  // MARK: subscription import

  /// Parses a subscription body (base64-wrapped or plain) into nodes.
  static func parseSubscriptionBody(_ raw: String) -> [ParsedNode] {
    var content = raw.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !content.isEmpty else { return [] }

    let hasDirectScheme = ["vless://", "ss://", "trojan://", "vmess://"].contains {
      content.lowercased().contains($0)
    }
    if !hasDirectScheme, let decoded = decodeBase64Flexible(content) {
      let lower = decoded.lowercased()
      if ["vless://", "ss://", "trojan://", "vmess://"].contains(where: { lower.contains($0) }) {
        content = decoded
      }
    }

    return content
      .components(separatedBy: CharacterSet(charactersIn: "\r\n"))
      .map { $0.trimmingCharacters(in: .whitespaces) }
      .filter { !$0.isEmpty }
      .compactMap { try? parseNodeURI($0) }
  }

  /// Parses arbitrary user input: subscription URL contents, multiple node URIs, or a single URI.
  static func parseImportText(_ text: String) throws -> [ParsedNode] {
    let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !trimmed.isEmpty else { throw ProxyParseError.empty }
    let nodes = parseSubscriptionBody(trimmed)
    if !nodes.isEmpty { return nodes }
    // Direct single URI that parseSubscriptionBody may have missed (e.g. with markdown junk).
    let single = try parseNodeURI(trimmed)
    return [single]
  }

  // MARK: sing-box config generation

  /// Generates a sing-box 1.11 config JSON with a mixed inbound on 127.0.0.1:localPort.
  static func singBoxConfigJSON(for node: ParsedNode, localPort: Int) -> String {
    let outbound: [String: Any]

    switch node.proto {
    case .vless:
      var tls: [String: Any]?
      if node.security == "tls" || node.security == "reality" {
        var value: [String: Any] = [
          "enabled": true,
          "server_name": node.sni ?? node.server,
          "insecure": node.allowInsecure,
        ]
        if let alpn = node.alpn, !alpn.isEmpty { value["alpn"] = alpn }
        if let fp = node.fp {
          value["utls"] = ["enabled": true, "fingerprint": fp]
        }
        if node.security == "reality" {
          var reality: [String: Any] = [
            "enabled": true,
            "public_key": node.pbk ?? "",
          ]
          if let sid = node.sid, !sid.isEmpty { reality["short_id"] = sid }
          value["reality"] = reality
        }
        tls = value
      }

      var transport: [String: Any]?
      if node.transport == "ws" {
        var value: [String: Any] = ["type": "ws", "path": node.wsPath ?? "/"]
        if let wsHost = node.wsHost, !wsHost.isEmpty { value["headers"] = ["Host": wsHost] }
        transport = value
      } else if node.transport == "grpc" {
        transport = ["type": "grpc", "service_name": node.grpcServiceName ?? "grpc"]
      } else if node.transport == "httpupgrade" {
        var value: [String: Any] = ["type": "httpupgrade", "path": node.wsPath ?? "/"]
        if let wsHost = node.wsHost, !wsHost.isEmpty { value["host"] = wsHost }
        transport = value
      }

      var value: [String: Any] = [
        "type": "vless",
        "tag": "proxy",
        "server": node.server,
        "server_port": node.port,
        "uuid": node.uuid ?? "",
      ]
      if let flow = node.flow, !flow.isEmpty { value["flow"] = flow }
      if let tls { value["tls"] = tls }
      if let transport { value["transport"] = transport }
      outbound = value

    case .shadowsocks:
      outbound = [
        "type": "shadowsocks",
        "tag": "proxy",
        "server": node.server,
        "server_port": node.port,
        "method": node.method ?? "",
        "password": node.password ?? "",
      ]

    case .trojan:
      var tls: [String: Any]? = [
        "enabled": true,
        "server_name": node.sni ?? node.server,
        "insecure": node.allowInsecure,
      ]
      if let alpn = node.alpn, !alpn.isEmpty { tls?["alpn"] = alpn }
      if let fp = node.fp {
        tls?["utls"] = ["enabled": true, "fingerprint": fp]
      }
      if node.security == "none" { tls = nil }

      var transport: [String: Any]?
      if node.transport == "ws" {
        var value: [String: Any] = ["type": "ws", "path": node.wsPath ?? "/"]
        if let wsHost = node.wsHost, !wsHost.isEmpty { value["headers"] = ["Host": wsHost] }
        transport = value
      } else if node.transport == "grpc" {
        transport = ["type": "grpc", "service_name": node.grpcServiceName ?? "grpc"]
      }

      var value: [String: Any] = [
        "type": "trojan",
        "tag": "proxy",
        "server": node.server,
        "server_port": node.port,
        "password": node.password ?? "",
      ]
      if let tls { value["tls"] = tls }
      if let transport { value["transport"] = transport }
      outbound = value

    case .vmess:
      var transport: [String: Any]?
      if node.transport == "ws" {
        var value: [String: Any] = ["type": "ws", "path": node.wsPath ?? "/"]
        if let wsHost = node.wsHost, !wsHost.isEmpty { value["headers"] = ["Host": wsHost] }
        transport = value
      } else if node.transport == "grpc" {
        transport = ["type": "grpc", "service_name": node.grpcServiceName ?? "grpc"]
      }

      var value: [String: Any] = [
        "type": "vmess",
        "tag": "proxy",
        "server": node.server,
        "server_port": node.port,
        "uuid": node.uuid ?? "",
        "security": node.security.isEmpty ? "auto" : node.security,
        "alter_id": node.alterId,
      ]
      if node.vmessTLS {
        value["tls"] = [
          "enabled": true,
          "server_name": node.sni ?? node.server,
        ] as [String: Any]
      }
      if let transport { value["transport"] = transport }
      outbound = value
    }

    let config: [String: Any] = [
      "log": ["level": "warn", "timestamp": true],
      "inbounds": [
        [
          "type": "mixed",
          "tag": "mixed-in",
          "listen": "127.0.0.1",
          "listen_port": localPort,
        ],
      ],
      "outbounds": [
        outbound,
        ["type": "direct", "tag": "direct"],
      ],
      "route": [
        "rules": [
          ["ip_is_private": true, "outbound": "direct"],
        ],
        "final": "proxy",
      ],
    ]

    guard let data = try? JSONSerialization.data(withJSONObject: config, options: [.sortedKeys]),
          let json = String(data: data, encoding: .utf8) else {
      return "{}"
    }
    return json
  }
}
