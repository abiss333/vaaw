import SwiftUI

struct SettingsView: View {
  @EnvironmentObject var store: WaveCloudStore
  @StateObject private var tunnel = SingBoxTunnel.shared
  @State private var confirmReset = false
  @State private var confirmSignOut = false
  @State private var importText = ""
  @State private var isImporting = false
  @State private var confirmClearTunnel = false

  var body: some View {
    ZStack {
      Theme.background.ignoresSafeArea()
      ScrollView {
        VStack(alignment: .leading, spacing: 18) {
          Text("НАСТРОЙКИ")
            .font(.system(size: 10, weight: .semibold))
            .tracking(1.8)
            .foregroundStyle(Theme.accent)
            .padding(.top, 14)

          // Account
          HStack(spacing: 14) {
            ArtworkThumb(url: store.me?.avatar_url, size: 60, corner: 30)
            VStack(alignment: .leading, spacing: 3) {
              Text(store.me?.username ?? "SoundCloud")
                .font(.system(size: 17, weight: .bold))
                .foregroundStyle(.white)
              Text("Аккаунт подключён")
                .font(.system(size: 12))
                .foregroundStyle(.secondary)
              if let followers = store.me?.followers_count {
                Text("\(followers) подписчиков")
                  .font(.system(size: 11))
                  .foregroundStyle(.tertiary)
              }
            }
            Spacer()
          }
          .padding(14)
          .background(RoundedRectangle(cornerRadius: 18).fill(Theme.surface))

          // Embedded tunnel (experimental)
          VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 8) {
              Image(systemName: "shield.lefthalf.filled")
                .foregroundStyle(Theme.accent)
              Text("ВСТРОЕННЫЙ ТУННЕЛЬ (ЭКСПЕРИМЕНТ)")
                .font(.system(size: 12, weight: .bold))
                .tracking(1.2)
                .foregroundStyle(.white)
              Spacer()
              Circle()
                .fill(tunnelStatusColor)
                .frame(width: 9, height: 9)
            }

            Text("SoundCloud заблокирован на уровне сети. Туннель работает внутри приложения (sing-box, mixed inbound на 127.0.0.1): API, вход по сохранённому токену и музыка идут через него. Системные приложения и WKWebView-вход им не затрагиваются.")
              .font(.system(size: 12))
              .foregroundStyle(.secondary)
              .fixedSize(horizontal: false, vertical: true)

            // Status
            HStack(spacing: 8) {
              Text("Статус:")
                .font(.system(size: 12, weight: .semibold))
                .foregroundStyle(.secondary)
              Text(tunnelStatusText)
                .font(.system(size: 12, weight: .medium))
                .foregroundStyle(tunnelStatusColor)
                .lineLimit(2)
            }

            if let label = tunnel.selectedNodeLabel {
              VStack(alignment: .leading, spacing: 2) {
                Text("Узел: \(label)")
                  .font(.system(size: 12, weight: .medium))
                  .foregroundStyle(.white)
                  .lineLimit(2)
                if let summary = tunnel.selectedNodeSummary {
                  Text(summary)
                    .font(.system(size: 10))
                    .foregroundStyle(.tertiary)
                    .lineLimit(2)
                }
              }
            }

            if tunnel.importedNodes.count > 1 {
              Menu {
                ForEach(Array(tunnel.importedNodes.enumerated()), id: \.offset) { index, node in
                  Button("\(index + 1). \(node.label)") { tunnel.selectNode(node) }
                }
              } label: {
                Label("Выбрать другой узел (\(tunnel.importedNodes.count))", systemImage: "list.bullet")
                  .font(.system(size: 12, weight: .semibold))
                  .foregroundStyle(Theme.accent)
              }
            }

            // Import
            VStack(alignment: .leading, spacing: 6) {
              Text("ССЫЛКА УЗЛА ИЛИ ПОДПИСКИ")
                .font(.system(size: 10, weight: .semibold))
                .tracking(1.4)
                .foregroundStyle(.secondary)
              TextField("vless://… · ss://… · trojan://… · vmess://… · https://…/sub", text: $importText)
                .font(.system(size: 12, design: .monospaced))
                .autocorrectionDisabled()
                .textInputAutocapitalization(.never)
                .padding(10)
                .background(RoundedRectangle(cornerRadius: 10).fill(Color.black.opacity(0.35)))
              HStack(spacing: 10) {
                Button {
                  importNow()
                } label: {
                  HStack(spacing: 6) {
                    if isImporting { ProgressView().scaleEffect(0.7).tint(.white) }
                    Text("Импортировать")
                      .font(.system(size: 12, weight: .semibold))
                  }
                  .foregroundStyle(.white)
                  .padding(.horizontal, 14)
                  .frame(height: 36)
                  .background(RoundedRectangle(cornerRadius: 10).fill(Theme.accent.opacity(0.85)))
                }
                .disabled(isImporting || importText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)

                if tunnel.hasConfiguration {
                  Button(role: .destructive) {
                    confirmClearTunnel = true
                  } label: {
                    Text("Удалить")
                      .font(.system(size: 12, weight: .semibold))
                      .foregroundStyle(.red)
                      .padding(.horizontal, 12)
                      .frame(height: 36)
                      .background(RoundedRectangle(cornerRadius: 10).fill(.red.opacity(0.08)))
                  }
                }
              }
            }

            // Enable toggle
            HStack {
              Toggle(isOn: Binding(
                get: { tunnel.enabled },
                set: { _ in Task { await tunnel.toggle() } }
              )) {
                Text("Туннель включён")
                  .font(.system(size: 13, weight: .medium))
                  .foregroundStyle(.white)
              }
              .tint(Theme.accent)
              .disabled(!tunnel.hasConfiguration)
            }

            // Logs
            if !tunnel.logLines.isEmpty {
              DisclosureGroup("Лог sing-box (\(tunnel.logLines.count))") {
                VStack(alignment: .leading, spacing: 3) {
                  ForEach(Array(tunnel.logLines.suffix(14).enumerated()), id: \.offset) { _, line in
                    Text(line)
                      .font(.system(size: 9, design: .monospaced))
                      .foregroundStyle(.tertiary)
                      .fixedSize(horizontal: false, vertical: true)
                  }
                }
                .padding(.top, 4)
              }
              .font(.system(size: 11, weight: .medium))
              .foregroundStyle(.secondary)
            }

            Text("Полноценный VPN (весь трафик iOS) требует платного Apple Developer ($99/год) и NetworkExtension — бесплатная личная подпись его не выдаёт. Ещё раз: вход через WebView на заблокированной сети не заработает — войди в приложение по токену (экран входа → «У меня есть токен»).")
              .font(.system(size: 10))
              .foregroundStyle(.tertiary)
              .fixedSize(horizontal: false, vertical: true)
          }
          .padding(14)
          .background(RoundedRectangle(cornerRadius: 18).fill(Theme.surface))

          // Wave memory
          VStack(alignment: .leading, spacing: 10) {
            Text("ПАМЯТЬ ВОЛНЫ")
              .font(.system(size: 10, weight: .semibold))
              .tracking(1.6)
              .foregroundStyle(.secondary)
            Text("Скипы, дизлайки и прослушанное сохраняются на устройстве и влияют на подбор. Сбросить всё:")
              .font(.system(size: 12))
              .foregroundStyle(.secondary)
            Button {
              confirmReset = true
            } label: {
              Label("Сбросить память волны", systemImage: "trash")
                .font(.system(size: 13, weight: .semibold))
                .foregroundStyle(.orange)
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.horizontal, 14)
                .frame(height: 44)
                .background(RoundedRectangle(cornerRadius: 12).fill(.orange.opacity(0.1)))
            }
          }

          // Sign out
          Button {
            confirmSignOut = true
          } label: {
            Label("Отключить аккаунт", systemImage: "rectangle.portrait.and.arrow.right")
              .font(.system(size: 13, weight: .semibold))
              .foregroundStyle(.red)
              .frame(maxWidth: .infinity, alignment: .leading)
              .padding(.horizontal, 14)
              .frame(height: 44)
              .background(RoundedRectangle(cornerRadius: 12).fill(.red.opacity(0.08)))
          }

          Spacer(minLength: 8)
          VStack(spacing: 4) {
            Text("WaveCloud iOS · 0.1.0 (личная сборка)")
              .font(.system(size: 11))
              .foregroundStyle(.tertiary)
            Text("Leather Robot")
              .font(.system(size: 10))
              .foregroundStyle(.quaternary)
            Text("SoundCloud и логотип — товарные знаки правообладателя. Неофициальный клиент для личного использования.")
              .font(.system(size: 9))
              .foregroundStyle(.quaternary)
              .multilineTextAlignment(.center)
          }
          .frame(maxWidth: .infinity)
        }
        .padding(.horizontal, 18)
        .padding(.bottom, 120)
      }
    }
    .navigationBarHidden(true)
    .confirmationDialog("Удалить конфигурацию туннеля?", isPresented: $confirmClearTunnel, titleVisibility: .visible) {
      Button("Удалить", role: .destructive) { tunnel.clearConfiguration() }
      Button("Отмена", role: .cancel) {}
    } message: {
      Text("Ссылка узла будет удалена из Keychain, туннель остановлен.")
    }
    .confirmationDialog("Сбросить память волны?", isPresented: $confirmReset, titleVisibility: .visible) {
      Button("Сбросить", role: .destructive) { store.resetWaveMemory() }
      Button("Отмена", role: .cancel) {}
    } message: {
      Text("Удалятся дизлайки, счётчики скипов и история прослушанных в волне треков. Аккаунт SoundCloud не пострадает.")
    }
    .confirmationDialog("Отключить аккаунт?", isPresented: $confirmSignOut, titleVisibility: .visible) {
      Button("Отключить", role: .destructive) { store.signOut() }
      Button("Отмена", role: .cancel) {}
    } message: {
      Text("Токен будет удалён с устройства. Память волны останется.")
    }
    }

    private var tunnelStatusColor: Color {
      switch tunnel.state {
      case .running: return .green
      case .starting: return .yellow
      case .failed: return .red
      case .stopped: return .orange
      case .unconfigured: return .gray
      }
    }

    private var tunnelStatusText: String {
      switch tunnel.state {
      case .unconfigured: return "Не настроен — импортируй ссылку"
      case .stopped: return "Выключен"
      case .starting: return "Запускается…"
      case .running(let port): return "Работает на 127.0.0.1:\(port)"
      case .failed(let message): return "Ошибка: \(message)"
      }
    }

    private func importNow() {
      let text = importText.trimmingCharacters(in: .whitespacesAndNewlines)
      guard !text.isEmpty else { return }
      let lowered = text.lowercased()
      let isSubscriptionURL = (lowered.hasPrefix("https://") || lowered.hasPrefix("http://"))
        && !["vless://", "ss://", "trojan://", "vmess://"].contains(where: { lowered.hasPrefix($0) })
      isImporting = true
      Task {
        if isSubscriptionURL {
          await tunnel.importSubscription(urlString: text)
        } else {
          tunnel.importNodes(text)
        }
        await MainActor.run {
          isImporting = false
          importText = ""
        }
      }
    }
  }
