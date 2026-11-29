import Foundation
import AppKit
import AVFoundation
import Darwin

/// Native microphone capture helper. It emits acoustic features only; it never
/// transcribes, stores, or writes raw microphone samples to stdout or disk.
final class MicrophonePatternEngine {
    private let outputLock = NSLock()
    private var audioEngine: AVAudioEngine?
    private var isStopping = false
    private var lastAudioFeatureEmissionAt: TimeInterval = 0

    func begin() {
        let status = AVCaptureDevice.authorizationStatus(for: .audio)
        switch status {
        case .authorized:
            emit(["type": "state", "state": "starting", "message": "Microphone authorized. Starting audio input…"])
            configureAndStartAudioInput()
        case .notDetermined:
            emit(["type": "state", "state": "starting", "message": "Requesting microphone permission…"])
            NSApp.activate(ignoringOtherApps: true)
            AVCaptureDevice.requestAccess(for: .audio) { [weak self] granted in
                guard let self else { return }
                DispatchQueue.main.async {
                    guard !self.isStopping else { return }
                    guard granted else {
                        self.fail("Microphone access was denied. Allow Terminal / LiveFX in System Settings → Privacy & Security → Microphone.")
                        return
                    }
                    self.configureAndStartAudioInput()
                }
            }
        case .denied, .restricted:
            fail("Microphone permission is denied. Enable Terminal / Electron / LiveFX in System Settings → Privacy & Security → Microphone, then toggle Voice again.")
        @unknown default:
            fail("Unknown microphone permission state.")
        }
    }

    private func configureAndStartAudioInput() {
        guard !isStopping, audioEngine == nil else { return }
        let engine = AVAudioEngine()
        let inputNode = engine.inputNode
        let inputFormat = inputNode.outputFormat(forBus: 0)
        guard inputFormat.sampleRate > 0 else {
            fail("The selected microphone does not provide a usable audio format.")
            return
        }
        audioEngine = engine
        inputNode.installTap(onBus: 0, bufferSize: 2048, format: inputFormat) { [weak self] buffer, _ in
            self?.emitAudioFeatures(from: buffer)
        }
        engine.prepare()
        do {
            try engine.start()
            emit(["type": "state", "state": "listening", "message": "Listening for a sharp clap, a sustained powerful yell, or a deliberate rhythmic evil laugh. No speech transcription is used."])
        } catch {
            fail("Could not start the microphone input: \(error.localizedDescription)")
        }
    }

    /// Emits only small acoustic features; never microphone samples or raw audio.
    private func emitAudioFeatures(from buffer: AVAudioPCMBuffer) {
        let now = Date().timeIntervalSince1970 * 1000
        guard now - lastAudioFeatureEmissionAt >= 40,
              buffer.frameLength > 0,
              let channels = buffer.floatChannelData else { return }
        lastAudioFeatureEmissionAt = now

        let frameCount = Int(buffer.frameLength)
        let channelCount = max(1, Int(buffer.format.channelCount))
        let strideSize = max(1, frameCount / 1024)
        var sumSquares = 0.0
        var peak = 0.0
        var crossings = 0
        var previous = 0.0
        var sampleCount = 0
        for channel in 0..<channelCount {
            let samples = channels[channel]
            var index = 0
            while index < frameCount {
                let value = Double(samples[index])
                let magnitude = abs(value)
                sumSquares += value * value
                if magnitude > peak { peak = magnitude }
                if sampleCount > 0 && ((previous < 0 && value >= 0) || (previous >= 0 && value < 0)) { crossings += 1 }
                previous = value
                sampleCount += 1
                index += strideSize
            }
        }
        guard sampleCount > 0 else { return }
        let rms = sqrt(sumSquares / Double(sampleCount))
        let zeroCrossingRate = sampleCount > 1 ? Double(crossings) / Double(sampleCount - 1) : 0
        let payload: [String: Any] = [
            "type": "audioFeatures", "at": now, "rms": rms,
            "peak": peak, "zeroCrossingRate": zeroCrossingRate
        ]
        DispatchQueue.main.async { [weak self] in
            guard let self, !self.isStopping else { return }
            self.emit(payload)
        }
    }

    func stop() {
        guard !isStopping else { return }
        isStopping = true
        if let audioEngine {
            audioEngine.inputNode.removeTap(onBus: 0)
            audioEngine.stop()
        }
        audioEngine = nil
        emit(["type": "state", "state": "off", "message": "Microphone detection is off. The microphone is not being used."])
    }

    private func fail(_ message: String) {
        DispatchQueue.main.async {
            guard !self.isStopping else { return }
            self.emit(["type": "error", "message": message])
            self.stop()
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) { exit(2) }
        }
    }

    private func emit(_ value: [String: Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: value, options: [.sortedKeys]) else { return }
        outputLock.lock()
        defer { outputLock.unlock() }
        FileHandle.standardOutput.write(data)
        FileHandle.standardOutput.write(Data([0x0A]))
    }
}

let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let engine = MicrophonePatternEngine()
signal(SIGTERM, SIG_IGN)
signal(SIGINT, SIG_IGN)
let terminateSource = DispatchSource.makeSignalSource(signal: SIGTERM, queue: .main)
let interruptSource = DispatchSource.makeSignalSource(signal: SIGINT, queue: .main)
terminateSource.setEventHandler { engine.stop(); exit(0) }
interruptSource.setEventHandler { engine.stop(); exit(0) }
terminateSource.resume()
interruptSource.resume()
engine.begin()
app.run()
