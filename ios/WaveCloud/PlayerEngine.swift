import Foundation
import Combine
import AVFoundation
import MediaPlayer
import UIKit

/// AVPlayer wrapper: queue-agnostic single-track playback with lock-screen controls.
@MainActor
final class PlayerEngine: ObservableObject {
  @Published private(set) var currentTrack: ScTrack?
  @Published private(set) var isPlaying = false
  @Published private(set) var currentMs: Double = 0
  @Published private(set) var durationMs: Double = 0

  private var player: AVPlayer?
  private var timeObserver: Any?
  private var endObserver: NSObjectProtocol?

  var onTrackEnded: (() -> Void)?
  var onNext: (() -> Void)?
  var onPrevious: (() -> Void)?

  init() {
    configureAudioSession()
    configureRemoteCommands()
  }

  private func configureAudioSession() {
    do {
      try AVAudioSession.sharedInstance().setCategory(.playback, mode: .default, options: [.allowAirPlay])
      try AVAudioSession.sharedInstance().setActive(true)
    } catch {
      // Non-fatal: playback may still work while the app is in foreground.
    }
  }

  private func configureRemoteCommands() {
    let center = MPRemoteCommandCenter.shared()
    center.playCommand.isEnabled = true
    center.pauseCommand.isEnabled = true
    center.togglePlayPauseCommand.isEnabled = true
    center.nextTrackCommand.isEnabled = true
    center.previousTrackCommand.isEnabled = true
    center.changePlaybackPositionCommand.isEnabled = true

    center.playCommand.addTarget { [weak self] _ in
      self?.resume()
      return .success
    }
    center.pauseCommand.addTarget { [weak self] _ in
      self?.pause()
      return .success
    }
    center.togglePlayPauseCommand.addTarget { [weak self] _ in
      self?.togglePlay()
      return .success
    }
    center.nextTrackCommand.addTarget { [weak self] _ in
      self?.onNext?()
      return .success
    }
    center.previousTrackCommand.addTarget { [weak self] _ in
      self?.onPrevious?()
      return .success
    }
    center.changePlaybackPositionCommand.addTarget { [weak self] event in
      guard let self,
            let positionEvent = event as? MPChangePlaybackPositionCommandEvent else { return .commandFailed }
      self.seek(to: positionEvent.positionTime * 1000)
      return .success
    }
  }

  func load(track: ScTrack, url: URL, autoplay: Bool = true) {
    stopObservers()

    let item = ProxyResourceLoader.makePlayerItem(for: url) ?? AVPlayerItem(url: url)
    let player = AVPlayer(playerItem: item)
    player.automaticallyWaitsToMinimizeStalling = true
    self.player = player
    self.currentTrack = track
    self.durationMs = Double(track.duration ?? 0)
    self.currentMs = 0

    timeObserver = player.addPeriodicTimeObserver(
      forInterval: CMTime(value: 250, timescale: 1000),
      queue: .main
    ) { [weak self] time in
      guard let self else { return }
      Task { @MainActor in
        self.currentMs = time.seconds * 1000
        if let seconds = self.player?.currentItem?.duration.seconds, seconds.isFinite, seconds > 0 {
          self.durationMs = seconds * 1000
        }
      }
    }

    endObserver = NotificationCenter.default.addObserver(
      forName: .AVPlayerItemDidPlayToEndTime,
      object: item,
      queue: .main
    ) { [weak self] _ in
      self?.onTrackEnded?()
    }

    if autoplay {
      player.play()
      isPlaying = true
    } else {
      isPlaying = false
    }
    updateNowPlayingInfo()
    updateNowPlayingPlaybackRate()
  }

  func resume() {
    player?.play()
    isPlaying = true
    updateNowPlayingPlaybackRate()
  }

  func pause() {
    player?.pause()
    isPlaying = false
    updateNowPlayingPlaybackRate()
  }

  func togglePlay() {
    if isPlaying { pause() } else { resume() }
  }

  func seek(to ms: Double) {
    guard let player else { return }
    let clamped = max(0, ms)
    player.seek(to: CMTime(value: CMTimeValue(clamped), timescale: 1000))
    currentMs = clamped
    updateNowPlayingElapsed()
  }

  func stop() {
    stopObservers()
    player?.pause()
    player = nil
    currentTrack = nil
    isPlaying = false
    currentMs = 0
    durationMs = 0
  }

  private func stopObservers() {
    if let timeObserver {
      player?.removeTimeObserver(timeObserver)
      self.timeObserver = nil
    }
    if let endObserver {
      NotificationCenter.default.removeObserver(endObserver)
      self.endObserver = nil
    }
  }

  // MARK: Lock screen / Control Center

  private func updateNowPlayingInfo() {
    guard let track = currentTrack else {
      MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
      return
    }
    var info: [String: Any] = [
      MPMediaItemPropertyTitle: track.title,
      MPMediaItemPropertyArtist: track.user?.username ?? "SoundCloud",
      MPMediaItemPropertyPlaybackDuration: durationMs / 1000,
      MPNowPlayingInfoPropertyElapsedPlaybackTime: currentMs / 1000,
      MPNowPlayingInfoPropertyPlaybackRate: isPlaying ? 1.0 : 0.0,
    ]
    if let artworkURL = track.artwork500 {
      info[MPMediaItemPropertyArtwork] = Self.placeholderArtwork
      // Load the real artwork lazily and patch the dictionary when it arrives.
      Task { [weak self] in
        guard let url = URL(string: artworkURL) else { return }
        let artworkData: Data?
        if SingBoxTunnel.shared.isRunning {
          artworkData = try? await SingBoxTunnel.shared.proxyRequest(
            ProxyHTTPRequest(method: "GET", url: url, headers: [
              ("User-Agent", SOUNDCLOUD_USER_AGENT),
              ("Accept", "image/*"),
            ], body: nil)
          ).body
        } else {
          artworkData = try? await URLSession.shared.data(from: url).0
        }
        guard let data = artworkData, let image = UIImage(data: data) else { return }
        await MainActor.run {
          guard self?.currentTrack?.id == track.id else { return }
          var updated = MPNowPlayingInfoCenter.default().nowPlayingInfo ?? info
          let artwork = MPMediaItemArtwork(boundsSize: image.size) { _ in image }
          updated[MPMediaItemPropertyArtwork] = artwork
          MPNowPlayingInfoCenter.default().nowPlayingInfo = updated
        }
      }
    }
    MPNowPlayingInfoCenter.default().nowPlayingInfo = info
  }

  private static let placeholderArtwork = MPMediaItemArtwork(boundsSize: CGSize(width: 512, height: 512)) { size in
    UIGraphicsBeginImageContextWithOptions(size, true, 1)
    UIColor(red: 1.0, green: 0.33, blue: 0.0, alpha: 1).setFill()
    UIRectFill(CGRect(origin: .zero, size: size))
    return UIGraphicsGetImageFromCurrentImageContext() ?? UIImage()
  }

  private func updateNowPlayingElapsed() {
    guard var info = MPNowPlayingInfoCenter.default().nowPlayingInfo else { return }
    info[MPNowPlayingInfoPropertyElapsedPlaybackTime] = currentMs / 1000
    MPNowPlayingInfoCenter.default().nowPlayingInfo = info
  }

  private func updateNowPlayingPlaybackRate() {
    guard var info = MPNowPlayingInfoCenter.default().nowPlayingInfo else { return }
    info[MPNowPlayingInfoPropertyPlaybackRate] = isPlaying ? 1.0 : 0.0
    info[MPNowPlayingInfoPropertyElapsedPlaybackTime] = currentMs / 1000
    MPNowPlayingInfoCenter.default().nowPlayingInfo = info
  }
}
