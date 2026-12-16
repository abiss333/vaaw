import SwiftUI

struct MainView: View {
  @EnvironmentObject var store: WaveCloudStore
  @EnvironmentObject var player: PlayerEngine
  @State private var selectedTab = 0
  @State private var showNowPlaying = false

  var body: some View {
    ZStack(alignment: .bottom) {
      TabView(selection: $selectedTab) {
        WaveView()
          .tabItem { Label("Волна", systemImage: "waveform") }
          .tag(0)
        SearchView()
          .tabItem { Label("Поиск", systemImage: "magnifyingglass") }
          .tag(1)
        SettingsView()
          .tabItem { Label("Ещё", systemImage: "gearshape") }
          .tag(2)
      }
      .tint(Theme.accent)

      if player.currentTrack != nil && !showNowPlaying {
        MiniPlayerBar { showNowPlaying = true }
          .padding(.horizontal, 10)
          .padding(.bottom, 54)
          .transition(.move(edge: .bottom).combined(with: .opacity))
      }
    }
    .fullScreenCover(isPresented: $showNowPlaying) {
      NowPlayingView()
    }
    .overlay(alignment: .top) {
      if let toast = store.toast {
        Text(toast)
          .font(.system(size: 13, weight: .medium))
          .foregroundStyle(.white)
          .multilineTextAlignment(.center)
          .padding(.horizontal, 16)
          .padding(.vertical, 10)
          .background(Capsule().fill(Color.black.opacity(0.85)))
          .padding(.top, 8)
          .padding(.horizontal, 30)
          .transition(.move(edge: .top).combined(with: .opacity))
          .onTapGesture { store.toast = nil }
          .task {
            try? await Task.sleep(nanoseconds: 2_600_000_000)
            if store.toast == toast { store.toast = nil }
          }
      }
    }
    .animation(.easeInOut(duration: 0.25), value: store.toast)
    .animation(.easeInOut(duration: 0.25), value: player.currentTrack?.id)
  }
}

private struct MiniPlayerBar: View {
  @EnvironmentObject var store: WaveCloudStore
  @EnvironmentObject var player: PlayerEngine
  let onOpen: () -> Void

  var body: some View {
    let progress = player.durationMs > 0 ? player.currentMs / player.durationMs : 0
    VStack(spacing: 0) {
      HStack(spacing: 10) {
        Button(action: onOpen) {
          HStack(spacing: 10) {
            ArtworkThumb(url: player.currentTrack?.artwork500, size: 44, corner: 8)
            VStack(alignment: .leading, spacing: 2) {
              Text(player.currentTrack?.title ?? "")
                .font(.system(size: 13, weight: .semibold))
                .foregroundStyle(.white)
                .lineLimit(1)
              Text(player.currentTrack?.user?.username ?? "")
                .font(.system(size: 11))
                .foregroundStyle(.secondary)
                .lineLimit(1)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .contentShape(Rectangle())
          }
        }
        .buttonStyle(.plain)

        Button { store.togglePlayPause() } label: {
          Image(systemName: player.isPlaying ? "pause.fill" : "play.fill")
            .font(.system(size: 18, weight: .bold))
            .foregroundStyle(.white)
            .frame(width: 40, height: 40)
        }
        Button { store.next() } label: {
          Image(systemName: "forward.fill")
            .font(.system(size: 15, weight: .bold))
            .foregroundStyle(.white)
            .frame(width: 40, height: 40)
        }
      }
      .padding(.horizontal, 10)
      .frame(height: 58)
      GeometryReader { proxy in
        Rectangle()
          .fill(Theme.accent)
          .frame(width: proxy.size.width * CGFloat(min(1, max(0, progress))), height: 2)
      }
      .frame(height: 2)
    }
    .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 16))
    .overlay(RoundedRectangle(cornerRadius: 16).stroke(.white.opacity(0.08), lineWidth: 1))
  }
}
