import SwiftUI

enum Theme {
  static let accent = Color(red: 1.0, green: 0.333, blue: 0.0)
  static let surface = Color(red: 0.09, green: 0.09, blue: 0.12)
  static let surfaceHigh = Color(red: 0.13, green: 0.13, blue: 0.17)
  static let background = Color(red: 0.035, green: 0.035, blue: 0.055)
}

func formatClock(_ ms: Double) -> String {
  guard ms.isFinite, ms > 0 else { return "0:00" }
  let total = Int(ms / 1000)
  let minutes = total / 60
  let seconds = total % 60
  return String(format: "%d:%02d", minutes, seconds)
}

struct ArtworkThumb: View {
  let url: String?
  let size: CGFloat
  let corner: CGFloat

  var body: some View {
    ZStack {
      RoundedRectangle(cornerRadius: corner)
        .fill(Theme.surfaceHigh)
      if let url, let parsed = URL(string: url) {
        AsyncImage(url: parsed) { phase in
          switch phase {
          case .success(let image):
            image.resizable().scaledToFill()
          case .failure:
            Image(systemName: "music.note")
              .font(.system(size: size * 0.38))
              .foregroundStyle(.secondary)
          default:
            ProgressView().tint(.white)
          }
        }
      } else {
        Image(systemName: "music.note")
          .font(.system(size: size * 0.38))
          .foregroundStyle(.secondary)
      }
    }
    .frame(width: size, height: size)
    .clipShape(RoundedRectangle(cornerRadius: corner))
  }
}

struct TrackRow: View {
  let track: ScTrack
  let isPlaying: Bool
  let isLiked: Bool
  let onPlay: () -> Void
  let onToggleLike: () -> Void
  let onDislike: (() -> Void)?

  var body: some View {
    HStack(spacing: 12) {
      ArtworkThumb(url: track.artwork500 ?? track.user?.avatar_url, size: 52, corner: 10)
        .overlay(alignment: .center) {
          if isPlaying {
            Circle().fill(.black.opacity(0.55)).frame(width: 30, height: 30)
            Image(systemName: "waveform").font(.system(size: 13, weight: .bold)).foregroundStyle(Theme.accent)
          }
        }
      Button(action: onPlay) {
        VStack(alignment: .leading, spacing: 3) {
          Text(track.title)
            .font(.system(size: 14, weight: .semibold))
            .foregroundStyle(isPlaying ? Theme.accent : .white)
            .lineLimit(1)
          Text(track.user?.username ?? "")
            .font(.system(size: 12))
            .foregroundStyle(.secondary)
            .lineLimit(1)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .contentShape(Rectangle())
      }
      .buttonStyle(.plain)
      Button(action: onToggleLike) {
        Image(systemName: isLiked ? "heart.fill" : "heart")
          .font(.system(size: 17))
          .foregroundStyle(isLiked ? Theme.accent : .secondary)
          .frame(width: 38, height: 38)
      }
      .buttonStyle(.plain)
      if let onDislike {
        Button(action: onDislike) {
          Image(systemName: "hand.thumbsdown")
            .font(.system(size: 15))
            .foregroundStyle(.secondary)
            .frame(width: 38, height: 38)
        }
        .buttonStyle(.plain)
      }
    }
    .padding(.vertical, 5)
  }
}
