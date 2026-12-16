import SwiftUI

struct SearchView: View {
  @EnvironmentObject var store: WaveCloudStore
  @State private var query = ""
  @State private var results: [ScTrack] = []
  @State private var isSearching = false
  @State private var searched = false
  @State private var errorText: String?

  var body: some View {
    ZStack {
      Theme.background.ignoresSafeArea()
      VStack(spacing: 0) {
        VStack(alignment: .leading, spacing: 10) {
          Text("ПОИСК")
            .font(.system(size: 10, weight: .semibold))
            .tracking(1.8)
            .foregroundStyle(Theme.accent)
          Text("Что звучит?")
            .font(.system(size: 30, weight: .heavy))
            .foregroundStyle(.white)
          HStack(spacing: 10) {
            Image(systemName: "magnifyingglass").foregroundStyle(.secondary)
            TextField("Артист, трек, жанр…", text: $query)
              .foregroundStyle(.white)
              .submitLabel(.search)
              .autocorrectionDisabled()
              .onSubmit(runSearch)
            if !query.isEmpty {
              Button { query = ""; results = []; searched = false } label: {
                Image(systemName: "xmark.circle.fill").foregroundStyle(.secondary)
              }
            }
          }
          .padding(.horizontal, 14)
          .frame(height: 46)
          .background(RoundedRectangle(cornerRadius: 12).fill(Theme.surface))
        }
        .padding(.horizontal, 18)
        .padding(.top, 14)
        .padding(.bottom, 10)

        if isSearching {
          Spacer()
          ProgressView().tint(.white).scaleEffect(1.4)
          Spacer()
        } else if let errorText {
          Spacer()
          Text(errorText).foregroundStyle(.secondary).padding(.horizontal, 30).multilineTextAlignment(.center)
          Spacer()
        } else if results.isEmpty && searched {
          Spacer()
          Text("Ничего не найдено").foregroundStyle(.secondary)
          Spacer()
        } else {
          List {
            ForEach(results) { track in
              TrackRow(
                track: track,
                isPlaying: store.isCurrentTrackPlaying(track),
                isLiked: store.isLiked(track),
                onPlay: { store.playTrack(track) },
                onToggleLike: { store.toggleLike(track) },
                onDislike: nil
              )
              .listRowBackground(Color.clear)
              .listRowSeparatorTint(.white.opacity(0.06))
            }
          }
          .listStyle(.plain)
          .scrollContentBackground(.hidden)
        }
      }
      .padding(.bottom, 76)
    }
    .navigationBarHidden(true)
  }

  private func runSearch() {
    let trimmed = query.trimmingCharacters(in: .whitespacesAndNewlines)
    guard trimmed.count >= 2, !isSearching else { return }
    isSearching = true
    errorText = nil
    Task {
      do {
        results = try await store.search(trimmed)
        searched = true
      } catch {
        errorText = "Поиск недоступен: \(error.localizedDescription)"
      }
      isSearching = false
    }
  }
}
