import SwiftUI
import UIKit

struct NowPlayingView: View {
  @EnvironmentObject var store: WaveCloudStore
  @EnvironmentObject var player: PlayerEngine
  @Environment(\.dismiss) private var dismiss

  private var track: ScTrack? { player.currentTrack }

  var body: some View {
    ZStack {
      Theme.background.ignoresSafeArea()
      if let artwork = track?.artwork500 {
        AsyncImage(url: URL(string: artwork)) { image in
          image.resizable().scaledToFill()
        } placeholder: { Color.clear }
        .scaleEffect(1.2)
        .blur(radius: 60)
        .opacity(0.45)
        .offset(y: -80)
        .clipped()
        .ignoresSafeArea()
      }

      if let track {
        VStack(spacing: 0) {
          HStack {
            Button { dismiss() } label: {
              Image(systemName: "chevron.down")
                .font(.system(size: 18, weight: .semibold))
                .foregroundStyle(.white)
                .frame(width: 44, height: 44)
            }
            Spacer()
            Text("МОЯ ВОЛНА")
              .font(.system(size: 11, weight: .bold))
              .tracking(2)
              .foregroundStyle(.white.opacity(0.7))
            Spacer()
            Button { store.dislikeTrack(track); dismiss() } label: {
              Image(systemName: "hand.thumbsdown")
                .font(.system(size: 17, weight: .semibold))
                .foregroundStyle(.white)
                .frame(width: 44, height: 44)
            }
          }
          .padding(.horizontal, 6)
          .padding(.top, 6)

          Spacer()

          ArtworkThumb(url: track.artwork500 ?? track.user?.avatar_url, size: min(UIScreen.main.bounds.width - 96, 320), corner: 20)
            .shadow(color: .black.opacity(0.6), radius: 30, y: 12)

          Spacer()

          VStack(alignment: .leading, spacing: 6) {
            Text(track.title)
              .font(.system(size: 21, weight: .bold))
              .foregroundStyle(.white)
              .lineLimit(2)
            HStack {
              Text(track.user?.username ?? "")
                .font(.system(size: 15, weight: .medium))
                .foregroundStyle(.white.opacity(0.75))
                .lineLimit(1)
              Spacer()
              Button { store.toggleLike(track) } label: {
                Image(systemName: store.isLiked(track) ? "heart.fill" : "heart")
                  .font(.system(size: 22))
                  .foregroundStyle(store.isLiked(track) ? Theme.accent : .white.opacity(0.85))
                  .frame(width: 44, height: 44)
              }
            }
          }
          .frame(maxWidth: .infinity, alignment: .leading)
          .padding(.horizontal, 28)

          // Progress
          VStack(spacing: 6) {
            Slider(
              value: Binding(
                get: { player.currentMs },
                set: { store.seek(to: $0) }
              ),
              in: 0...max(1, player.durationMs)
            )
            .tint(Theme.accent)
            HStack {
              Text(formatClock(player.currentMs)).font(.system(size: 11, weight: .medium)).foregroundStyle(.white.opacity(0.65))
              Spacer()
              Text(formatClock(player.durationMs)).font(.system(size: 11, weight: .medium)).foregroundStyle(.white.opacity(0.65))
            }
          }
          .padding(.horizontal, 26)
          .padding(.top, 8)

          // Transport
          HStack(spacing: 34) {
            Button { store.previous() } label: {
              Image(systemName: "backward.fill")
                .font(.system(size: 26))
                .foregroundStyle(.white)
            }
            Button { store.togglePlayPause() } label: {
              ZStack {
                Circle().fill(.white).frame(width: 76, height: 76)
                Image(systemName: player.isPlaying ? "pause.fill" : "play.fill")
                  .font(.system(size: 30, weight: .bold))
                  .foregroundStyle(.black)
              }
            }
            Button { store.next() } label: {
              Image(systemName: "forward.fill")
                .font(.system(size: 26))
                .foregroundStyle(.white)
            }
          }
          .padding(.top, 16)
          .padding(.bottom, 30)
        }
      } else {
        VStack(spacing: 12) {
          ProgressView().tint(.white)
          Text("Загружаем трек…").foregroundStyle(.secondary)
        }
      }
    }
  }
}
