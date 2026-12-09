import SwiftUI
import WebKit

/// Official SoundCloud web login hosted in WKWebView.
/// We never see the password: the page sets the `oauth_token` cookie, we capture it
/// from WKHTTPCookieStore and keep it in the Keychain. Same flow as the desktop app.
struct LoginView: View {
  @EnvironmentObject var store: WaveCloudStore
  @State private var status = "Открываем soundcloud.com…"
  @State private var isValidating = false

  var body: some View {
    ZStack {
      Theme.background.ignoresSafeArea()
      VStack(spacing: 0) {
        VStack(spacing: 10) {
          ZStack {
            Circle()
              .fill(LinearGradient(colors: [Color(red: 1, green: 0.48, blue: 0.1), Theme.accent], startPoint: .topLeading, endPoint: .bottomTrailing))
              .frame(width: 64, height: 64)
            Image(systemName: "waveform")
              .font(.system(size: 28, weight: .bold))
              .foregroundStyle(.white)
          }
          Text("WaveCloud")
            .font(.system(size: 26, weight: .bold))
            .foregroundStyle(.white)
          Text("Войди через официальный SoundCloud — пароль вводишь на странице SoundCloud, приложение его не видит.")
            .font(.system(size: 13))
            .foregroundStyle(.secondary)
            .multilineTextAlignment(.center)
            .padding(.horizontal, 28)
        }
        .padding(.top, 18)
        .padding(.bottom, 10)

        SoundCloudLoginWebView { token in
          guard !isValidating else { return }
          isValidating = true
          status = "Проверяем аккаунт…"
          Task {
            do {
              try await store.signIn(token: token)
            } catch {
              status = "Сессия получена, но SoundCloud её отклонил: \(error.localizedDescription). Попробуй войти ещё раз."
              isValidating = false
            }
          }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)

        HStack(spacing: 8) {
          if isValidating {
            ProgressView().tint(.white).scaleEffect(0.8)
          }
          Text(status)
            .font(.system(size: 12))
            .foregroundStyle(.secondary)
            .lineLimit(2)
        }
        .padding(.vertical, 10)

        Text("Токен хранится только в Keychain на этом устройстве и отправляется только на api-v2.soundcloud.com.")
          .font(.system(size: 10))
          .foregroundStyle(.tertiary)
          .padding(.bottom, 10)
      }
    }
  }
}

private struct SoundCloudLoginWebView: UIViewRepresentable {
  let onToken: (String) -> Void

  func makeCoordinator() -> Coordinator {
    Coordinator(onToken: onToken)
  }

  func makeUIView(context: Context) -> WKWebView {
    let configuration = WKWebViewConfiguration()
    configuration.websiteDataStore = .default()
    let webView = WKWebView(frame: .zero, configuration: configuration)
    webView.customUserAgent = SOUNDCLOUD_USER_AGENT
    webView.scrollView.bounces = false
    context.coordinator.attach(to: webView)
    if let url = URL(string: "https://soundcloud.com/") {
      webView.load(URLRequest(url: url))
    }
    return webView
  }

  func updateUIView(_ webView: WKWebView, context: Context) {}

  final class Coordinator: NSObject {
    private let onToken: (String) -> Void
    private weak var webView: WKWebView?
    private var timer: Timer?
    private var fired = false

    init(onToken: @escaping (String) -> Void) {
      self.onToken = onToken
    }

    func attach(to webView: WKWebView) {
      self.webView = webView
      timer = Timer.scheduledTimer(withTimeInterval: 1.2, repeats: true) { [weak self] _ in
        self?.checkCookies()
      }
    }

    private func checkCookies() {
      guard !fired, let webView else { return }
      webView.configuration.websiteDataStore.httpCookieStore.getAllCookies { [weak self] cookies in
        DispatchQueue.main.async {
          guard let self, !self.fired else { return }
          let token = cookies
            .first(where: { $0.name == "oauth_token" && $0.domain.hasSuffix("soundcloud.com") })?
            .value ?? ""
          let cleaned = token.trimmingCharacters(in: CharacterSet(charactersIn: "\""))
          guard !cleaned.isEmpty else { return }
          self.fired = true
          self.timer?.invalidate()
          self.onToken(cleaned)
        }
      }
    }

    deinit {
      timer?.invalidate()
    }
  }
}
