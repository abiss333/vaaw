import SwiftUI

@main
struct WaveCloudApp: App {
  @StateObject private var store = WaveCloudStore()

  var body: some Scene {
    WindowGroup {
      Group {
        switch store.phase {
        case .loading:
          splash
        case .signedOut:
          LoginView()
            .environmentObject(store)
            .environmentObject(store.player)
        case .signedIn:
          MainView()
            .environmentObject(store)
            .environmentObject(store.player)
        }
      }
      .environmentObject(store)
      .preferredColorScheme(.dark)
      .tint(Theme.accent)
    }
  }

  private var splash: some View {
    ZStack {
      Theme.background.ignoresSafeArea()
      VStack(spacing: 16) {
        ZStack {
          Circle()
            .fill(LinearGradient(colors: [Color(red: 1, green: 0.48, blue: 0.1), Theme.accent], startPoint: .topLeading, endPoint: .bottomTrailing))
            .frame(width: 84, height: 84)
          Image(systemName: "waveform")
            .font(.system(size: 36, weight: .bold))
            .foregroundStyle(.white)
        }
        Text("WaveCloud")
          .font(.system(size: 30, weight: .heavy))
          .foregroundStyle(.white)
        ProgressView().tint(.white)
      }
    }
  }
}
