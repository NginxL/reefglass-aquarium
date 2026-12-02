import SwiftUI
import UIKit

@main @MainActor struct ReefglassTVApp: App {
    private let reef = Result { try TVTank() }

    var body: some Scene {
        WindowGroup {
            switch reef {
            case .success(let tank): TVAquarium(tank: tank)
            case .failure(let error):
                VStack(spacing: 20) {
                    Text("Reefglass").font(.largeTitle)
                    Text(error.localizedDescription)
                }
            }
        }
    }
}

private struct TVReefDisplay: UIViewRepresentable {
    let tank: TVTank
    let active: Bool

    func makeUIView(context: Context) -> ReefTVView {
        ReefTVView(context: tank.context, step: { [weak tank] elapsed in tank?.step(elapsed) })
    }
    func updateUIView(_ view: ReefTVView, context: Context) { view.isPaused = !active }
}

// A bare focusable view receives Select without drawing a full-screen button bezel.
private struct TVWatchControl: UIViewRepresentable {
    var activate: () -> Void

    final class Receiver: UIView {
        var activate: (() -> Void)?
        override var canBecomeFocused: Bool { true }

        override func pressesEnded(_ presses: Set<UIPress>, with event: UIPressesEvent?) {
            if presses.contains(where: { $0.type == .select }) { activate?() }
            else { super.pressesEnded(presses, with: event) }
        }
        override func accessibilityActivate() -> Bool { activate?(); return true }
    }

    func makeUIView(context: Context) -> Receiver {
        let view = Receiver()
        view.isOpaque = false
        view.isAccessibilityElement = true
        view.accessibilityLabel = "Aquarium controls"
        view.accessibilityTraits = .button
        return view
    }
    func updateUIView(_ view: Receiver, context: Context) { view.activate = activate }
}

private struct TVAquarium: View {
    private enum Panel { case watching, controls, catalog, privacy }
    @ObservedObject var tank: TVTank
    @Environment(\.scenePhase) private var phase
    @State private var panel = Panel.watching
    @State private var showHint = true
    @State private var sound = TVSurf()
    @State private var audioError: String?

    var body: some View {
        ZStack(alignment: .trailing) {
            Color.black.ignoresSafeArea()
            TVReefDisplay(tank: tank, active: phase == .active)
                .ignoresSafeArea().accessibilityHidden(true)
            switch panel {
            case .watching:
                TVWatchControl { panel = .controls }
                .overlay(alignment: .bottomTrailing) {
                    if showHint {
                        Label("Press Select for controls", systemImage: "circle.circle")
                            .font(.callout).padding(.horizontal, 28).padding(.vertical, 14)
                            .background(.black.opacity(0.56), in: Capsule())
                            .allowsHitTesting(false).accessibilityHidden(true)
                    }
                }
                .task {
                    try? await Task.sleep(nanoseconds: 6_000_000_000)
                    if !Task.isCancelled { withAnimation { showHint = false } }
                }
            case .controls:
                controls.onExitCommand { panel = .watching }
            case .catalog:
                TVCatalog(tank: tank, done: { panel = .controls })
            case .privacy:
                privacyPolicy.onExitCommand { panel = .controls }
            }
        }
        .preferredColorScheme(.dark)
        .onAppear { activate(phase) }
        .onChange(of: phase) { activate($0) }
        .onChange(of: tank.waves) { _ in updateAudio() }
        .alert("Ocean waves", isPresented: Binding(get: { audioError != nil }, set: { if !$0 { audioError = nil } })) {
            Button("OK") { audioError = nil }
        } message: { Text(audioError ?? "") }
    }

    private var controls: some View {
        VStack(alignment: .leading, spacing: 26) {
            Text("Reefglass").font(.system(size: 76, weight: .regular, design: .serif))
            Text(tank.drifting && tank.fishCount + tank.invertCount == 0 ? "Awaiting the first visitor" :
                    "\(tank.fishCount) fish · \(tank.invertCount) \(tank.invertCount == 1 ? "invertebrate" : "invertebrates")")
                .font(.callout).foregroundStyle(.secondary)
                .padding(.bottom, 12)
            Button { panel = .watching } label: { menuLabel("Watch reef", "play") }
                .accessibilityIdentifier("watchReef")
            if !tank.drifting {
                Button { panel = .catalog } label: { menuLabel("Animal collection", "fish") }
                    .accessibilityIdentifier("collection")
            }
            Button { tank.setDrifting(!tank.drifting) } label: {
                menuLabel(tank.drifting ? "Return to My Reef" : "Start Drifting Reef", "water.waves")
            }
            Button { tank.setWaves(!tank.waves) } label: {
                menuLabel(tank.waves ? "Ocean waves on" : "Ocean waves off", tank.waves ? "speaker.wave.2" : "speaker.slash")
            }
            Button { panel = .privacy } label: { menuLabel("Privacy Policy", "hand.raised") }
        }
        .frame(width: 490, alignment: .leading).padding(48)
        .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 32))
        .padding(.trailing, 20)
    }

    private var privacyPolicy: some View {
        let fileURL = Bundle.main.url(forResource: "PrivacyPolicy", withExtension: "txt", subdirectory: "Aquarium")
        let policy = fileURL.flatMap { try? String(contentsOf: $0, encoding: .utf8) }
        return VStack(alignment: .leading, spacing: 24) {
            Text("Privacy Policy").font(.largeTitle)
            if let policy {
                Text(policy).foregroundStyle(.secondary)
            }
                Text("github.com/opethlike/reefglass-aquarium")
                .font(.callout)
            Button("Done") { panel = .controls }
        }
        .frame(maxWidth: 1050, alignment: .leading)
        .padding(52)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(.black.opacity(0.9))
    }

    private func menuLabel(_ text: String, _ icon: String) -> some View {
        Label(text, systemImage: icon).frame(maxWidth: .infinity, alignment: .leading)
    }
    private func updateAudio() {
        sound.set(phase == .active && tank.waves, immediately: phase != .active) { error in
            guard tank.waves else { return }
            audioError = error.localizedDescription
            tank.setWaves(false)
        }
    }
    private func activate(_ phase: ScenePhase) {
        UIApplication.shared.isIdleTimerDisabled = phase == .active
        if phase != .active { tank.save() }
        updateAudio()
    }
}
