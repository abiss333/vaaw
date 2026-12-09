import Foundation
import NIOCore
import NIOPosix
import NIOHTTP1
import NIOSSL

/// HTTP request/response carried through the local sing-box mixed inbound via CONNECT.
struct ProxyHTTPRequest {
  var method: String
  var url: URL
  var headers: [(String, String)]
  var body: Data?
}

struct ProxyHTTPResponse {
  var status: Int
  var headers: [String: String]
  var body: Data
}

enum ProxyHTTPError: LocalizedError {
  case unsupportedScheme(String)
  case badURL(String)
  case proxyUnavailable
  case tunnelFailed(Int, String)
  case badResponse(String)
  case timeout

  var errorDescription: String? {
    switch self {
    case .unsupportedScheme(let scheme): return "Туннель поддерживает только https (получено: \(scheme))"
    case .badURL(let url): return "Некорректный URL: \(url)"
    case .proxyUnavailable: return "Встроенный прокси недоступен"
    case .tunnelFailed(let code, let body): return "Туннель отклонил CONNECT (HTTP \(code)): \(body)"
    case .badResponse(let what): return "Некорректный ответ через туннель: \(what)"
    case .timeout: return "Таймаут запроса через туннель"
    }
  }
}

/// Minimal HTTP/1.1 client that tunnels every request through the embedded sing-box
/// mixed inbound (CONNECT 127.0.0.1:<port>), then TLS with system trust (NIOSSL).
/// Used instead of URLSession, which cannot use a per-request proxy on iOS.
final class ProxyHTTPClient {
  static let shared = ProxyHTTPClient()

  private let group = MultiThreadedEventLoopGroup(numberOfThreads: 2)

  func request(
    _ request: ProxyHTTPRequest,
    proxyPort: Int,
    timeout: TimeAmount = .seconds(60)
  ) async throws -> ProxyHTTPResponse {
    guard let host = request.url.host, !host.isEmpty else {
      throw ProxyHTTPError.badURL(request.url.absoluteString)
    }
    let scheme = (request.url.scheme ?? "https").lowercased()
    guard scheme == "https" else {
      throw ProxyHTTPError.unsupportedScheme(scheme)
    }
    let targetPort = request.url.port ?? 443

    let promise = group.any().makePromise(of: ProxyHTTPResponse.self)
    let bootstrap = ClientBootstrap(group: group)
      .connectTimeout(.seconds(15))
      .channelOption(ChannelOptions.tcpNoDelay, value: true)
      .channelInitializer { channel in
        channel.pipeline.addHandler(ProxyConnectHandler(host: host, port: targetPort, request: request, promise: promise), name: "wavecloud-connect")
      }

    let channel: Channel
    do {
      channel = try await bootstrap.connect(host: "127.0.0.1", port: proxyPort).get()
    } catch {
      throw ProxyHTTPError.proxyUnavailable
    }

    let timeoutTask = group.next().scheduleTask(in: timeout) {
      promise.fail(ProxyHTTPError.timeout)
      channel.close(promise: nil)
    }

    do {
      let response = try await promise.futureResult.get()
      timeoutTask.cancel()
      try? await channel.close().get()
      return response
    } catch {
      timeoutTask.cancel()
      try? await channel.close().get()
      throw error
    }
  }
}

// MARK: - CONNECT stage

private let crlfcrlf = Data("\r\n\r\n".utf8)

private final class ProxyConnectHandler: ChannelInboundHandler {
  typealias InboundIn = ByteBuffer

  private let host: String
  private let port: Int
  private let request: ProxyHTTPRequest
  private let promise: EventLoopPromise<ProxyHTTPResponse>
  private var accumulated = Data()
  private var finished = false

  init(host: String, port: Int, request: ProxyHTTPRequest, promise: EventLoopPromise<ProxyHTTPResponse>) {
    self.host = host
    self.port = port
    self.request = request
    self.promise = promise
  }

  func channelActive(context: ChannelHandlerContext) {
    let target = "\(host):\(port)"
    var buffer = context.channel.allocator.buffer(capacity: 128)
    buffer.writeString("CONNECT \(target) HTTP/1.1\r\nHost: \(target)\r\nProxy-Connection: keep-alive\r\n\r\n")
    context.writeAndFlush(NIOAny(buffer), promise: nil)
  }

  func channelRead(context: ChannelHandlerContext, data: NIOAny) {
    var inbound = unwrapInboundIn(data)
    guard let bytes = inbound.readBytes(length: inbound.readableBytes) else { return }
    accumulated.append(contentsOf: bytes)

    guard let headRange = accumulated.range(of: crlfcrlf) else { return }
    let headData = accumulated[..<headRange.lowerBound]
    let head = String(decoding: headData, as: UTF8.self)
    let statusLine = head.split(separator: "\r\n", maxSplits: 1).first.map(String.init) ?? head
    let status = statusLine.split(separator: " ").dropFirst().first.flatMap { Int($0) } ?? -1

    guard (200..<300).contains(status) else {
      finish(.failure(ProxyHTTPError.tunnelFailed(status, String(head.prefix(200)))))
      context.close(promise: nil)
      return
    }

    let leftoverBytes = accumulated.count - headRange.upperBound
    beginTLSThenHTTP(context: context, leftover: leftoverBytes > 0)
  }

  func errorCaught(context: ChannelHandlerContext, error: Error) {
    finish(.failure(error))
    context.close(promise: nil)
  }

  func channelInactive(context: ChannelHandlerContext) {
    finish(.failure(ProxyHTTPError.badResponse("Прокси закрыл соединение во время CONNECT")))
  }

  private func beginTLSThenHTTP(context: ChannelHandlerContext, leftover: Bool) {
    let channel = context.channel
    let promise = self.promise
    let host = self.host
    let request = self.request

    let configuration = TLSConfiguration.makeClientConfiguration()

    let tlsHandler: NIOSSLClientHandler
    do {
      let sslContext = try NIOSSLContext(configuration: configuration)
      tlsHandler = try NIOSSLClientHandler(context: sslContext, serverHostname: host)
    } catch {
      finish(.failure(error))
      channel.close(promise: nil)
      return
    }

    if leftover {
      // sing-box answers CONNECT with a bare head; extra bytes would confuse the
      // TLS handshake. Fail loudly instead of stalling.
      finish(.failure(ProxyHTTPError.badResponse("Прокси вернул лишние данные после CONNECT")))
      context.close(promise: nil)
      return
    }

    let collector = FinalResponseHandler(request: request, promise: promise)
    // Pipeline order: outbound request parts flow collector -> responseDecoder -> encoder -> TLS.
    // The response decoder must sit *after* the request encoder (it observes outbound heads).
    context.pipeline.removeHandler(name: "wavecloud-connect").flatMap {
      channel.pipeline.addHandler(tlsHandler, name: "wavecloud-tls")
    }.flatMap {
      channel.pipeline.addHandler(HTTPRequestEncoder(), name: "wavecloud-http-encoder")
    }.flatMap {
      channel.pipeline.addHandler(HTTPResponseDecoder(), name: "wavecloud-http-decoder")
    }.flatMap {
      channel.pipeline.addHandler(collector, name: "wavecloud-collector")
    }.whenComplete { result in
      switch result {
      case .success:
        break
      case .failure(let error):
        promise.fail(error)
        channel.close(promise: nil)
      }
    }
  }

  private func finish(_ result: Result<ProxyHTTPResponse, Error>) {
    guard !finished else { return }
    finished = true
    switch result {
    case .success(let response): promise.succeed(response)
    case .failure(let error): promise.fail(error)
    }
  }
}

private extension Data {
  func range(of needle: Data) -> Range<Int>? {
    guard !needle.isEmpty, count >= needle.count else { return nil }
    outer: for start in 0...(count - needle.count) {
      for offset in 0..<needle.count where self[start + offset] != needle[offset] {
        continue outer
      }
      return start..<(start + needle.count)
    }
    return nil
  }
}

// MARK: - HTTP stage

private final class FinalResponseHandler: ChannelInboundHandler {
  typealias InboundIn = HTTPClientResponsePart

  private let request: ProxyHTTPRequest
  private let promise: EventLoopPromise<ProxyHTTPResponse>
  private var head: HTTPResponseHead?
  private var body = Data()
  private var finished = false

  init(request: ProxyHTTPRequest, promise: EventLoopPromise<ProxyHTTPResponse>) {
    self.request = request
    self.promise = promise
  }

  func handlerAdded(context: ChannelHandlerContext) {
    writeRequest(context: context)
  }

  private func writeRequest(context: ChannelHandlerContext) {
    var uri = request.url.path.isEmpty ? "/" : request.url.path
    if let query = request.url.query, !query.isEmpty {
      uri += "?\(query)"
    }

    var headers = HTTPHeaders()
    for (name, value) in request.headers {
      headers.add(name: name, value: value)
    }
    if headers["Host"].first == nil, let host = request.url.host {
      let port = request.url.port.map { ":\($0)" } ?? ""
      headers.add(name: "Host", value: "\(host)\(port)")
    }
    headers.add(name: "Accept-Encoding", value: "identity")
    headers.add(name: "Connection", value: "close")
    if let body = request.body {
      headers.add(name: "Content-Length", value: String(body.count))
    } else if request.method != "GET", request.method != "HEAD", headers["Content-Length"].first == nil {
      headers.add(name: "Content-Length", value: "0")
    }
    let head = HTTPRequestHead(version: .http1_1, method: HTTPMethod(rawValue: request.method), uri: uri, headers: headers)

    context.write(NIOAny(HTTPClientRequestPart.head(head)), promise: nil)
    if let body = request.body, !body.isEmpty {
      var buffer = context.channel.allocator.buffer(capacity: body.count)
      buffer.writeBytes(body)
      context.write(NIOAny(HTTPClientRequestPart.body(.byteBuffer(buffer))), promise: nil)
    }
    context.writeAndFlush(NIOAny(HTTPClientRequestPart.end(nil)), promise: nil)
  }

  func channelRead(context: ChannelHandlerContext, data: NIOAny) {
    let part = unwrapInboundIn(data)
    switch part {
    case .head(let head):
      self.head = head
    case .body(var buffer):
      if let bytes = buffer.readBytes(length: buffer.readableBytes) {
        body.append(contentsOf: bytes)
      }
    case .end:
      finishWithHead(fallback: false)
    }
  }

  func channelInactive(context: ChannelHandlerContext) {
    // Close-delimited response without a final .end frame.
    finishWithHead(fallback: true)
  }

  func errorCaught(context: ChannelHandlerContext, error: Error) {
    finish(.failure(error))
  }

  private func finishWithHead(fallback: Bool) {
    guard !finished else { return }
    if let head {
      var headers: [String: String] = [:]
      for (name, value) in head.headers {
        let key = name.lowercased()
        if headers[key] == nil { headers[key] = value }
      }
      finished = true
      promise.succeed(ProxyHTTPResponse(status: Int(head.status.code), headers: headers, body: body))
    } else if fallback {
      finished = true
      promise.fail(ProxyHTTPError.badResponse("Соединение закрыто без ответа"))
    }
  }

  private func finish(_ result: Result<ProxyHTTPResponse, Error>) {
    guard !finished else { return }
    finished = true
    switch result {
    case .success(let response): promise.succeed(response)
    case .failure(let error): promise.fail(error)
    }
  }
}
