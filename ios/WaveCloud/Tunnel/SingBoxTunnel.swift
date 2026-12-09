import Foundation
import Libbox

/// Embedded sing-box proxy: runs a `mixed` inbound on 127.0.0.1 inside the app process.
///
/// Why in-process and not a VPN profile (NEPacketTunnelProvider):
/// a NetworkExtension tunnel requires the NetworkExtension entitlement, which a free
/// personal Apple ID provisioning profile cannot include — iOS refuses to start the
/// extension. The in-process mixed proxy needs no entitlements and works with
/// free 7-day signing. Trade-off: other apps and iOS itself cannot use the tunnel;
/// only this app's API + media traffic goes through it.
final class SingBoxTunnel: ObservableObject {
  static let shared = SingBoxTunnel()

  enum State: Equatable {
    case unconfigured
    case stopped
    case starting
    case running(port: Int)
    case failed(String)
  }

  @Published private(set) var state: State = .unconfigured
  @Published private(set) var logLines: [String] = []
  @Published private(set) var importedNodes: [ParsedNode] = []
  @Published private(set) var selectedNodeLabel: String?
  @Published private(set) var selectedNodeSummary: String?

  private static let keychainAccount = "singbox_uri"
  private static let enabledKey = "wavecloud.tunnel.enabled"
  private static let labelKey = "wavecloud.tunnel.nodeLabel"

  private var service: LibboxBoxService?
  private var platform: TunnelPlatformInterface?
  private var didSetup = false
  private(set) var proxyPort: Int?

  var isRunning: Bool {
    if case .running = state { return true }
    return false
  }

  var enabled: Bool {
    get { UserDefaults.standard.bool(forKey: Self.enabledKey) }
    set { UserDefaults.standard.set(newValue, forKey: Self.enabledKey) }
  }

  init() {
    selectedNodeLabel = UserDefaults.standard.string(forKey: Self.labelKey)
    state = (enabled && storedURI() != nil) ? .stopped : .unconfigured
  }

  // MARK: persistence

  private func storedURI() -> String? {
    KeychainStore.loadSecret(account: Self.keychainAccount)
  }

  var hasConfiguration: Bool { storedURI() != nil }

  // MARK: lifecycle

  /// Called at app launch: starts the tunnel when the user previously enabled it.
  func autoStartIfEnabled() async {
    guard enabled, storedURI() != nil else { return }
    await start()
  }

  @MainActor
  func start() async {
    guard let uri = storedURI() else {
      state = .unconfigured
      return
    }
    guard let node = try? ProxyProfile.parseNodeURI(uri) else {
      state = .failed("Сохранённый узел не разобрался — импортируй ссылку заново")
      return
    }
    beginStarting()

    let port = Int.random(in: 20480...45000)
    proxyPort = port
    let config = ProxyProfile.singBoxConfigJSON(for: node, localPort: port)

    do {
      try setupLibboxIfNeeded()
      let platform = TunnelPlatformInterface { [weak self] line in
        self?.appendLogLine(line)
      }
      var newServiceError: NSError?
      guard let service = LibboxNewService(config, platform, &newServiceError) else {
        throw newServiceError ?? NSError(domain: "WaveCloud.SingBox", code: -1,
                                         userInfo: [NSLocalizedDescriptionKey: "libbox не создал сервис"])
      }
      try service.start()
      self.platform = platform
      self.service = service
      state = .running(port: port)
      selectedNodeSummary = node.redactedSummary
      appendLogLine("Туннель запущен на 127.0.0.1:\(port) · \(node.redactedSummary)")
    } catch {
      self.service = nil
      self.platform = nil
      proxyPort = nil
      state = .failed("Не удалось запустить: \(error.localizedDescription)")
      appendLogLine("Ошибка запуска: \(error.localizedDescription)")
    }
  }

  @MainActor
  func stop() {
    try? service?.close()
    service = nil
    platform = nil
    proxyPort = nil
    if storedURI() != nil {
      state = .stopped
    } else {
      state = .unconfigured
    }
  }

  @MainActor
  func toggle() async {
    if enabled {
      enabled = false
      stop()
      appendLogLine("Туннель выключен пользователем")
    } else {
      enabled = true
      await start()
    }
  }

  @MainActor
  func restart() async {
    stop()
    await start()
  }

  // MARK: import

  /// Imports nodes parsed from user input (single URI, multiple URIs or plain subscription body).
  @MainActor
  func importNodes(_ text: String) {
    do {
      let nodes = try ProxyProfile.parseImportText(text)
      importedNodes = nodes
      appendLogLine("Импортировано узлов: \(nodes.count)")
      if let first = nodes.first {
        selectNode(first)
      }
    } catch {
      state = .failed("Импорт: \(error.localizedDescription)")
    }
  }

  /// Downloads a subscription URL and imports its nodes.
  @MainActor
  func importSubscription(urlString: String) async {
    let trimmed = urlString.trimmingCharacters(in: .whitespacesAndNewlines)
    guard let url = URL(string: trimmed), let scheme = url.scheme?.lowercased(),
          scheme == "https" || scheme == "http" else {
      state = .failed("Некорректный URL подписки")
      return
    }
    appendLogLine("Скачиваю подписку…")
    do {
      var request = URLRequest(url: url)
      request.setValue(SOUNDCLOUD_USER_AGENT, forHTTPHeaderField: "User-Agent")
      request.timeoutInterval = 20
      let (data, response) = try await URLSession.shared.data(for: request)
      guard let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode) else {
        let code = (response as? HTTPURLResponse)?.statusCode ?? -1
        state = .failed("Подписка вернула HTTP \(code)")
        return
      }
      guard let body = String(data: data, encoding: .utf8) else {
        state = .failed("Подписка не в UTF-8")
        return
      }
      importNodes(body)
    } catch {
      state = .failed("Не скачать подписку: \(error.localizedDescription). Попробуй вставить ссылку узла (vless://…) напрямую.")
    }
  }

  @MainActor
  func selectNode(_ node: ParsedNode) {
    do {
      try KeychainStore.saveSecret(node.raw, account: Self.keychainAccount)
      selectedNodeLabel = node.label
      selectedNodeSummary = node.redactedSummary
      UserDefaults.standard.set(node.label, forKey: Self.labelKey)
      enabled = true
      appendLogLine("Выбран узел: \(node.redactedSummary)")
      Task { await restart() }
    } catch {
      state = .failed("Не сохранить узел: \(error.localizedDescription)")
    }
  }

  @MainActor
  func clearConfiguration() {
    stop()
    KeychainStore.deleteSecret(account: Self.keychainAccount)
    UserDefaults.standard.removeObject(forKey: Self.labelKey)
    enabled = false
    importedNodes = []
    selectedNodeLabel = nil
    selectedNodeSummary = nil
    state = .unconfigured
    appendLogLine("Конфигурация туннеля удалена")
  }

  // MARK: proxy access

  /// Port of the mixed inbound when the tunnel is running, else nil.
  func currentProxyPort() -> Int? {
    guard case .running(let port) = state else { return nil }
    return port
  }

  func proxyRequest(_ request: ProxyHTTPRequest) async throws -> ProxyHTTPResponse {
    guard let port = currentProxyPort() else {
      throw ProxyHTTPError.proxyUnavailable
    }
    return try await ProxyHTTPClient.shared.request(request, proxyPort: port)
  }

  // MARK: internals

  private func beginStarting() {
    state = .starting
  }

  private func setupLibboxIfNeeded() throws {
    if didSetup { return }

    let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first!
      .appendingPathComponent("WaveCloud", isDirectory: true)
      .appendingPathComponent("singbox", isDirectory: true)
    let working = base.appendingPathComponent("work", isDirectory: true)
    let temp = base.appendingPathComponent("tmp", isDirectory: true)
    try FileManager.default.createDirectory(at: working, withIntermediateDirectories: true)
    try FileManager.default.createDirectory(at: temp, withIntermediateDirectories: true)

    let options = LibboxSetupOptions()
    options.basePath = base.path
    options.workingPath = working.path
    options.tempPath = temp.path

    var setupError: NSError?
    LibboxSetup(options, &setupError)
    if let setupError {
      throw setupError
    }
    didSetup = true
  }

  fileprivate func appendLogLine(_ line: String) {
    let stamped = line
    DispatchQueue.main.async { [weak self] in
      guard let self else { return }
      self.logLines.append(stamped)
      if self.logLines.count > 150 {
        self.logLines.removeFirst(self.logLines.count - 150)
      }
    }
  }
}

// MARK: - Platform interface implementation

/// Minimal platform for the in-process mixed inbound. TUN is intentionally
/// unsupported — it needs the NetworkExtension entitlement, which the personal
/// (free-signing) build cannot have.
final class TunnelPlatformInterface: NSObject, LibboxPlatformInterfaceProtocol {
  private let logHandler: (String) -> Void

  init(logHandler: @escaping (String) -> Void) {
    self.logHandler = logHandler
  }

  func usePlatformAutoDetectInterfaceControl() -> Bool { false }

  func autoDetectInterfaceControl(_ fd: Int32) throws {}

  func openTun(_ options: (any LibboxTunOptionsProtocol)?, ret0_: UnsafeMutablePointer<Int32>?) throws {
    throw NSError(domain: "WaveCloud.SingBox", code: 1, userInfo: [
      NSLocalizedDescriptionKey: "TUN недоступен без системного расширения. Встроенный туннель работает только как локальный прокси внутри приложения.",
    ])
  }

  func writeLog(_ message: String?) {
    guard let message else { return }
    logHandler(message)
    #if DEBUG
    print("[sing-box] \(message)")
    #endif
  }

  func useProcFS() -> Bool { false }

  func findConnectionOwner(_ ipProtocol: Int32, sourceAddress: String?, sourcePort: Int32, destinationAddress: String?, destinationPort: Int32, ret0_: UnsafeMutablePointer<Int32>?) throws {
    ret0_?.pointee = -1
  }

  func packageNameByUid(_ uid: Int32) throws -> String { "" }

  func uIDByPackageName(_ packageName: String?, ret0_: UnsafeMutablePointer<Int32>?) throws {
    ret0_?.pointee = -1
  }

  func startDefaultInterfaceMonitor(_ listener: (any LibboxInterfaceUpdateListenerProtocol)?) throws {}

  func closeDefaultInterfaceMonitor(_ listener: (any LibboxInterfaceUpdateListenerProtocol)?) throws {}

  func getInterfaces() throws -> (any LibboxNetworkInterfaceIteratorProtocol)? {
    EmptyNetworkInterfaceIterator()
  }

  func underNetworkExtension() -> Bool { false }

  func includeAllNetworks() -> Bool { false }

  func readWIFIState() -> LibboxWIFIState? { nil }

  func clearDNSCache() {}

  func sendNotification(_ notification: LibboxNotification?) throws {}
}

private final class EmptyNetworkInterfaceIterator: NSObject, LibboxNetworkInterfaceIteratorProtocol {
  func hasNext() -> Bool { false }
  func next() -> LibboxNetworkInterface? { nil }
}
