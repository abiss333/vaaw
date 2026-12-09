import SwiftUI

struct SettingsView: View {
  @EnvironmentObject var store: WaveCloudStore
  @State private var confirmReset = false
  @State private var confirmSignOut = false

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

          // VPN notice (RU networks)
          VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 8) {
              Image(systemName: "shield.lefthalf.filled")
                .foregroundStyle(Theme.accent)
              Text("Сеть в РФ / РБ")
                .font(.system(size: 14, weight: .bold))
                .foregroundStyle(.white)
            }
            Text("SoundCloud заблокирован на уровне сети. Эта iOS-версия не встраивает свой туннель — включи системный VPN (sing-box, WireGuard и т.п.) и работай через него. Тогда и API, и музыка, и вход в аккаунт пойдут через туннель.")
              .font(.system(size: 12))
              .foregroundStyle(.secondary)
              .fixedSize(horizontal: false, vertical: true)
            Text("Без VPN приложение покажет ошибку загрузки — это сеть, а не аккаунт.")
              .font(.system(size: 11))
              .foregroundStyle(.tertiary)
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
}
