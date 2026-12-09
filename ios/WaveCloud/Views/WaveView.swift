import SwiftUI

struct WaveView: View {
  @EnvironmentObject var store: WaveCloudStore
  @EnvironmentObject var player: PlayerEngine
  @State private var tuningOpen = false

  private var currentTrack: ScTrack? { player.currentTrack }
  private var waveIsActive: Bool { currentTrack != nil }

  var body: some View {
    ZStack(alignment: .bottom) {
      Theme.background.ignoresSafeArea()
      ScrollView(showsIndicators: false) {
        VStack(alignment: .leading, spacing: 18) {
          heroCard
          trackListHeader
          if store.waveTracks.isEmpty {
            emptyState
          } else {
            LazyVStack(spacing: 2) {
              ForEach(store.waveTracks) { item in
                TrackRow(
                  track: item.track,
                  isPlaying: store.isCurrentTrackPlaying(item.track),
                  isLiked: store.isLiked(item.track),
                  onPlay: { store.playTrack(item.track) },
                  onToggleLike: { store.toggleLike(item.track) },
                  onDislike: { store.dislikeTrack(item.track) }
                )
              }
            }
            .padding(.horizontal, 14)
          }
        }
        .padding(.bottom, 120)
      }
    }
    .sheet(isPresented: $tuningOpen) { tuningSheet }
    .navigationBarHidden(true)
  }

  // MARK: Hero

  private var heroCard: some View {
    ZStack {
      RoundedRectangle(cornerRadius: 26)
        .fill(
          LinearGradient(
            colors: [Color(red: 0.16, green: 0.14, blue: 0.19), Color(red: 0.05, green: 0.05, blue: 0.08)],
            startPoint: .topLeading,
            endPoint: .bottomTrailing
          )
        )
      if let artwork = currentTrack?.artwork500 {
        AsyncImage(url: URL(string: artwork)) { image in
          image.resizable().scaledToFill()
        } placeholder: { Color.clear }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .blur(radius: 40)
        .opacity(0.35)
        .clipShape(RoundedRectangle(cornerRadius: 26))
      }
      VStack(spacing: 14) {
        Text("ВАША МУЗЫКА · ВАШЕ НАСТРОЕНИЕ")
          .font(.system(size: 10, weight: .semibold))
          .tracking(2)
          .foregroundStyle(Theme.accent)
        Text("Моя волна")
          .font(.system(size: 40, weight: .heavy))
          .foregroundStyle(.white)
        if let currentTrack, waveIsActive {
          Text(currentTrack.title)
            .font(.system(size: 13, weight: .medium))
            .foregroundStyle(.white.opacity(0.85))
            .lineLimit(1)
        }
        HStack(spacing: 14) {
          Button {
            if waveIsActive {
              store.togglePlayPause()
            } else {
              store.refreshWave()
            }
          } label: {
            ZStack {
              Circle().fill(Theme.accent).frame(width: 72, height: 72)
              if store.isWaveLoading {
                ProgressView().tint(.white)
              } else {
                Image(systemName: waveIsActive && player.isPlaying ? "pause.fill" : "play.fill")
                  .font(.system(size: 28, weight: .bold))
                  .foregroundStyle(.white)
              }
            }
          }
          Button { tuningOpen = true } label: {
            HStack(spacing: 6) {
              Image(systemName: "slider.horizontal.3")
              Text("Настроить")
            }
            .font(.system(size: 13, weight: .semibold))
            .foregroundStyle(.white)
            .padding(.horizontal, 16)
            .frame(height: 40)
            .background(Capsule().fill(.white.opacity(0.12)))
          }
          if let currentTrack, waveIsActive {
            Button { store.dislikeTrack(currentTrack) } label: {
              Image(systemName: "hand.thumbsdown")
                .font(.system(size: 17, weight: .semibold))
                .foregroundStyle(.white)
                .frame(width: 44, height: 44)
                .background(Circle().fill(.white.opacity(0.12)))
            }
          }
        }
      }
      .padding(.vertical, 26)
      .padding(.horizontal, 18)
    }
    .padding(.horizontal, 14)
    .padding(.top, 10)
  }

  // MARK: List header & empty state

  private var trackListHeader: some View {
    HStack {
      VStack(alignment: .leading, spacing: 2) {
        Text("СОЗДАНО ДЛЯ ВАС")
          .font(.system(size: 10, weight: .semibold))
          .tracking(1.6)
          .foregroundStyle(Theme.accent)
        Text("Треки вашей волны")
          .font(.system(size: 21, weight: .bold))
          .foregroundStyle(.white)
      }
      Spacer()
      Button { store.refreshWave() } label: {
        Image(systemName: "arrow.clockwise")
          .font(.system(size: 15, weight: .semibold))
          .foregroundStyle(.white)
          .frame(width: 40, height: 40)
          .background(Circle().fill(.white.opacity(0.08)))
      }
      Button { store.loadMoreWave() } label: {
        HStack(spacing: 5) {
          Image(systemName: "plus")
          Text("Ещё 50")
        }
        .font(.system(size: 12, weight: .semibold))
        .foregroundStyle(.white)
        .padding(.horizontal, 14)
        .frame(height: 40)
        .background(Capsule().fill(.white.opacity(0.08)))
      }
    }
    .padding(.horizontal, 18)
  }

  private var emptyState: some View {
    VStack(spacing: 14) {
      Image(systemName: "dot.radiowaves.left.and.right")
        .font(.system(size: 42))
        .foregroundStyle(.secondary)
      Text("Волна ещё не собрана")
        .font(.system(size: 17, weight: .semibold))
        .foregroundStyle(.white)
      Text("Нажми «Моя волна» — подберём треки под твои лайки и историю.")
        .font(.system(size: 13))
        .foregroundStyle(.secondary)
        .multilineTextAlignment(.center)
      Button { store.refreshWave() } label: {
        Label("Слушать волну", systemImage: "play.fill")
          .font(.system(size: 15, weight: .bold))
          .foregroundStyle(.white)
          .padding(.horizontal, 26)
          .frame(height: 46)
          .background(Capsule().fill(Theme.accent))
      }
    }
    .frame(maxWidth: .infinity)
    .padding(.top, 30)
  }

  // MARK: Tuning sheet

  private var tuningSheet: some View {
    NavigationStack {
      Form {
        Section("Настроение") {
          Picker("Настроение", selection: $store.waveSettings.mood) {
            ForEach(WAVE_MOODS, id: \.id) { Text($0.label).tag(WaveMood(rawValue: $0.id) ?? .any) }
          }
        }
        Section("Занятие") {
          Picker("Занятие", selection: $store.waveSettings.activity) {
            ForEach(WAVE_ACTIVITIES, id: \.id) { Text($0.label).tag(WaveActivity(rawValue: $0.id) ?? .any) }
          }
        }
        Section("Жанр") {
          Picker("Жанр", selection: $store.waveSettings.genre) {
            ForEach(WAVE_GENRES, id: \.id) { Text($0.label).tag(WaveGenreFilter(rawValue: $0.id) ?? .all) }
          }
        }
        Section("Характер") {
          ForEach(WAVE_CHARACTERS, id: \.id) { item in
            Button {
              store.waveSettings.character = item.id
            } label: {
              HStack {
                VStack(alignment: .leading, spacing: 2) {
                  Text(item.label).foregroundStyle(.primary)
                  Text(item.description).font(.caption).foregroundStyle(.secondary)
                }
                Spacer()
                if store.waveSettings.character == item.id {
                  Image(systemName: "checkmark.circle.fill").foregroundStyle(Theme.accent)
                }
              }
            }
          }
        }
      }
      .navigationTitle("Настроить волну")
      .navigationBarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .confirmationAction) {
          Button("Слушать") {
            tuningOpen = false
            store.refreshWave()
          }
        }
      }
    }
    .preferredColorScheme(.dark)
  }

}
