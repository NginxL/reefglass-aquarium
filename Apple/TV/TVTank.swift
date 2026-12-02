import Foundation
import Combine
import JavaScriptCore

struct TVAnimal: Identifiable, Decodable {
    let id: String
    let name: String
    let latin: String
    let cm: Double
    let fish: Bool
    let portrait: String
    let measure: String?
    let rating: String?

    func length(at stage: String) -> Double {
        fish && stage == "young" ? (cm * 5).rounded() / 10 : cm
    }
}

struct TVTankError: LocalizedError {
    let detail: String
    var errorDescription: String? { detail }
}

// JavaScriptCore runs the same catalog, stocking, growth and visitor rules as the Mac.
@MainActor final class TVTank: ObservableObject {
    let context: JSContext
    let catalog: [TVAnimal]
    @Published private(set) var counts = [String: Int]()
    @Published private(set) var fishCount = 0
    @Published private(set) var invertCount = 0
    @Published private(set) var drifting = false
    @Published private(set) var waves = false
    private let bridge: JSValue
    private let defaults: UserDefaults
    private let saveKey = "reefglass-display-v2"
    private var sinceSave = 0.0

    init(bundle: Bundle = .main, defaults: UserDefaults = .standard) throws {
        guard let js = JSContext() else { throw TVTankError(detail: "Could not start the aquarium.") }
        self.context = js
        self.defaults = defaults
        for script in ["catalog", "diets", "predation", "swimming", "tank"] {
            guard let url = bundle.url(forResource: script, withExtension: "js", subdirectory: "Aquarium")
            else { throw TVTankError(detail: "Could not find the aquarium’s \(script) file.") }
            js.evaluateScript(try String(contentsOf: url, encoding: .utf8), withSourceURL: url)
            if let error = js.exception { throw TVTankError(detail: error.toString()) }
        }
        let saved = defaults.string(forKey: saveKey).flatMap { value in
            try? JSONSerialization.jsonObject(with: Data(value.utf8)) as? [String: Any]
        }
        js.setObject(saved ?? [:], forKeyedSubscript: "savedReefTV" as NSString)
        let api = js.evaluateScript("""
            var tvTank = Reef.restore(savedReefTV);
            ({
              catalog: JSON.stringify(Object.entries(animals).map(([id,s])=>({
                  id, name:s.name, latin:s.latin, cm:s.cm, fish:!!species[id],
                  portrait:s.portrait ?? id, measure:s.measure, rating:s.rating
              }))),
              step(dt){tvTank.time+=dt;return Reef.tickDrift(tvTank);},
              save(){return JSON.stringify(tvTank);},
              mode(drifting){Reef.setDrift(tvTank,drifting);},
              sound(on){tvTank.waterSound=on;},
              status(){
                const r=tvTank.drift ?? tvTank,counts={};
                for(const f of r.fish){const k=f.type+'/'+Reef.stageAt(f,tvTank.time);counts[k]=(counts[k]??0)+1;}
                for(const f of r.inverts){counts[f.type]=(counts[f.type]??0)+1;}
                return {fish:r.fish.length,inverts:r.inverts.length,counts,drifting:!!tvTank.drift,waves:tvTank.waterSound};
              },
              risks(type,stage){
                if(tvTank.drift || (species[type]?tvTank.fish.length>=Reef.limit:tvTank.inverts.length>=Reef.invertLimit))return [];
                return Reef.predationWarnings(tvTank,type,stage);
              },
              change(type,stage,adding){
                return !tvTank.drift && (adding?Reef.add(tvTank,type,stage):Reef.remove(tvTank,type,stage));
              }
            })
            """)
        guard let api, js.exception == nil, let json = api.forProperty("catalog")?.toString()
        else { throw TVTankError(detail: js.exception?.toString() ?? "Could not load the species catalog.") }
        bridge = api
        catalog = try JSONDecoder().decode([TVAnimal].self, from: Data(json.utf8))
        refresh()
    }

    func step(_ seconds: Double) {
        let changed = bridge.invokeMethod("step", withArguments: [seconds])?.toBool() == true
        sinceSave += seconds
        if changed || sinceSave >= 10 {
            refresh()
            save()
        }
    }

    func save() {
        if let snapshot = bridge.invokeMethod("save", withArguments: [])?.toString() {
            defaults.set(snapshot, forKey: saveKey)
        }
        sinceSave = 0
    }

    func setDrifting(_ on: Bool) {
        bridge.invokeMethod("mode", withArguments: [on])
        refresh()
        save()
    }

    func setWaves(_ on: Bool) {
        bridge.invokeMethod("sound", withArguments: [on])
        refresh()
        save()
    }

    func warnings(_ animal: TVAnimal, stage: String) -> [String] {
        bridge.invokeMethod("risks", withArguments: [animal.id, stage])?.toArray() as? [String] ?? []
    }

    func change(_ animal: TVAnimal, stage: String, adding: Bool) -> Bool {
        let changed = bridge.invokeMethod("change", withArguments: [animal.id, stage, adding])?.toBool() == true
        if changed { refresh(); save() }
        return changed
    }

    func number(_ animal: TVAnimal, stage: String) -> Int {
        counts[animal.fish ? animal.id + "/" + stage : animal.id] ?? 0
    }

    private func refresh() {
        guard let state = bridge.invokeMethod("status", withArguments: []) else { return }
        let newCounts = state.forProperty("counts")?.toDictionary() as? [String: Int] ?? [:]
        if newCounts != counts { counts = newCounts }
        let fish = Int(state.forProperty("fish").toInt32()), inverts = Int(state.forProperty("inverts").toInt32())
        if fish != fishCount { fishCount = fish }
        if inverts != invertCount { invertCount = inverts }
        let drift = state.forProperty("drifting").toBool(), sound = state.forProperty("waves").toBool()
        if drift != drifting { drifting = drift }
        if sound != waves { waves = sound }
    }
}
