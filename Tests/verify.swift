import Cocoa
import WebKit

struct VerificationError: Error, CustomStringConvertible {
    let description: String
    init(_ text: String) {description = text}
}

@MainActor func runReefVerification(_ app: ReefApp) {
    Task { @MainActor in
        let dir = app.saveURL.deletingLastPathComponent()
        @MainActor func js(_ code: String) async throws -> Any? {
            try await app.web.callAsyncJavaScript(code, arguments:[:], in:nil, contentWorld:.page)
        }
        func check(_ condition: Bool,_ detail: String) throws {
            guard condition else {throw VerificationError(detail)}
            print("PASS " + detail)
            fflush(stdout)
        }
        func wait(_ ms: UInt64) async throws {try await Task.sleep(nanoseconds:ms*1_000_000)}
        @MainActor func snapshot(_ name: String) async throws {
            let config = WKSnapshotConfiguration()
            config.snapshotWidth = 1280
            let image = try await app.web.takeSnapshot(configuration:config)
            guard let tiff=image.tiffRepresentation,let data=NSBitmapImageRep(data:tiff)?.representation(using:.png,properties:[:]) else {throw VerificationError("Cannot capture window")}
            try data.write(to:dir.appendingPathComponent(name+".png"))
        }
        do {
            let ready=try await js("""
                for(let i=0;i<100&&!scene;i++)await new Promise(r=>setTimeout(r,100));
                return !!scene;
                """) as? Bool
            try check(ready==true,"reef artwork and animated wildlife loaded")
            if ProcessInfo.processInfo.environment["REEF_TEST_PHASE"]=="reopen" {
                for _ in 0..<30 {if app.desktopMode {break};try await wait(100)}
                try check(app.desktopMode,"reopening restores desktop mode")
                try check((try await js("return state.waterSound && water.playing;") as? Bool)==true && app.waterSound,"ocean waves resume at the saved setting")
                _ = try await js("return await reefSetWaterSound(false);")
                let expected=try String(contentsOf:dir.appendingPathComponent("expected.json"),encoding:.utf8)
                try check((try await js("return JSON.stringify([state.fish,state.inverts]);") as? String)==expected,"both collections and individual life stages survive quit and relaunch")
                try check((try await js("return state.fish.some(f=>f.type==='kole-tang' && Math.abs(Reef.growth(f,state.time)-.5)<.01);") as? Bool)==true,"a half-grown kole tang reopens at its saved age")
                let visitors=try String(contentsOf:dir.appendingPathComponent("visitors.json"),encoding:.utf8)
                try check((try await js("return JSON.stringify([state.drift.fish,state.drift.inverts]);") as? String)==visitors && app.drifting,"Drifting Reef resumes visiting fish and invertebrates in desktop mode")
                app.returnToWindow()
                app.window.setContentSize(NSSize(width:760,height:500))
                try await wait(350)
                _ = try await js("$('reef-mode').value='home';$('reef-mode').dispatchEvent(new Event('change'));return true;")
                try check((try await js("return !state.drift && !$('picker').hidden && JSON.stringify([state.fish,state.inverts]);") as? String)==expected,"My Reef restores the hand-picked aquarium")
                _ = try await js("$('picker').click(); return true;")
                let fits=try await js("const b=$('library').getBoundingClientRect();return b.right<=innerWidth&&b.bottom<=innerHeight&&b.top>0 && getComputedStyle($('library')).overflowY==='auto';") as? Bool
                try check(fits==true,"collection fits a small window and scrolls")
                try await snapshot("small-window")
            } else {
                try check((try await js("return !state.waterSound && !water.playing;") as? Bool)==true,"a new aquarium opens with sound off")
                try check((try await js("return $('backdrop').dataset.renderer;") as? String)=="WebGL","GPU reef animation active")
                let coverTest=try String(contentsOf:dir.appendingPathComponent("reef-cover.js"),encoding:.utf8)
                try check((try await js(coverTest+"\nreturn await verifyShadows();") as? Bool)==true,"cast shadows follow heading and height, stay on receiving surfaces, and clear after removal")
                let turnTest=try String(contentsOf:dir.appendingPathComponent("fish-turns.js"),encoding:.utf8)
                let turns=try await js(turnTest+"\nreturn await verifyCatalogTurns();") as? [String:Any]
                guard let turns,let png=turns["image"] as? String,let turnImage=Data(base64Encoded:png),
                      let turnIssues=turns["issues"] as? [[Any]] else {throw VerificationError("missing catalog turn comparison")}
                try turnImage.write(to:dir.appendingPathComponent("turns.png"))
                if !turnIssues.isEmpty {throw VerificationError("Catalog turn outliers: "+String(describing:turnIssues.prefix(20)))}
                try check(true,"every expanded catalog fish renders through front and rear reversals on GPU and CPU")
                let edges=try String(contentsOf:dir.appendingPathComponent("fish-edges.js"),encoding:.utf8)
                for software in [false,true] {
                    let count=app.fishCatalog.filter({$0["group"]=="fish"}).count
                    var draws=0
                    let renderer=software ? "Canvas 2D" : "WebGL"
                    for offset in stride(from:0,to:count,by:128) {
                        let report=try await js(edges+"\nreturn await verifyCatalogEdges(\(software),\(offset),128);") as? [String:Any]
                        guard let report,report["stages"] as? Int==2*min(128,count-offset),
                              let frames=report["draws"] as? Int,report["renderer"] as? String==renderer else {
                            throw VerificationError("Missing catalog fish edge checks")
                        }
                        draws+=frames
                        print("Checked \(min(offset+128,count))/\(count) fish on \(renderer)")
                        fflush(stdout)
                    }
                    try check(true,"\(count) fish, young and mature, keep clean edges through turns and rock cover in \(draws) \(renderer) draws")
                }
                try check((try await js(coverTest+"\nreturn await verifyReefCover();") as? Bool)==true,"fish paths clear rock at depth crossings and reef cover hides passing fish")
                let proof=try await js(coverTest+"\nreturn await verifyFishColors();") as? String
                guard let proof,let image=Data(base64Encoded:proof) else {throw VerificationError("missing growth comparison")}
                try image.write(to:dir.appendingPathComponent("growth.png"))
                try check(true,"both renderers blend juvenile markings through midlife, including head-on kole turns")
                try await snapshot("windowed")
                _ = try await js("$('picker').click();return true;")
                let warned=try await js("""
                    const confirmOriginal=window.confirm,originalFish=state.fish.slice(),originalInverts=state.inverts.slice();
                    const warningMessages=[];
                    try {
                      state.fish=[];state.inverts=[];
                      Reef.add(state,'neon-goby');
                      window.confirm=message=>{warningMessages.push(message);return false;};
                      window.reefAddFish('cephalopholis-miniatus','mature');
                      if(state.fish.length!==1 || !warningMessages[0]?.includes('Neon goby'))return false;
                      state.fish=[];Reef.add(state,'cephalopholis-miniatus');
                      $('search-animals').value='Neon goby';$('search-animals').dispatchEvent(new Event('input'));
                      document.querySelector('[data-type=neon-goby] .add').click();
                      if(state.fish.length!==1 || !warningMessages[1]?.includes('could eat Neon goby'))return false;
                      window.confirm=()=>true;
                      document.querySelector('[data-type=neon-goby] .add').click();
                      return state.fish.length===2;
                    } finally {
                      state.fish=originalFish;state.inverts=originalInverts;
                      window.confirm=confirmOriginal;$('search-animals').value='';refresh();save();
                    }
                    """) as? Bool
                try check(warned==true,"picker and menu entry point warn in both directions, cancel without adding, and allow an override")
                // Dismiss the real AppKit warning as a user would in the desktop menu.
                var dismissedWarning=false
                let dismiss=Timer(timeInterval:0.1,repeats:true){ _ in
                    guard let modal=NSApp.modalWindow else {return}
                    dismissedWarning=true
                    NSApp.stopModal(withCode:.alertFirstButtonReturn)
                    modal.orderOut(nil)
                }
                RunLoop.main.add(dismiss,forMode:.modalPanel)
                let canceled=try await js("const n=state.fish.length;window.reefAddFish('pterois-volitans','mature');return state.fish.length===n;") as? Bool
                dismiss.invalidate()
                try check(dismissedWarning && canceled==true,"the native warning appears before adding and Cancel preserves the tank")
                _ = try await js("window.confirm=()=>true;return true;")
                let picked=try await js("""
                    const search=(type)=>{
                      $('search-animals').value=animals[type].latin;
                      $('search-animals').dispatchEvent(new Event('input'));
                      const card=document.querySelector('[data-type="'+type+'"]');
                      card?.querySelector('.plus').click();return !!card;
                    };
                    $('young').click();
                    for(const k of ['ocellaris','kole-tang','green-mandarin','amphiprion-percula']){
                      if(!search(k) || !state.fish.some(f=>f.type===k && f.stage==='young'))return false;
                    }
                    $('mature').click();if(!search('copperband'))return false;
                    if(document.querySelector('[data-type=copperband] .measure').textContent!=='20 cm')return false;
                    $('show-inverts').click();
                    for(const k of ['trochus','haddons-carpet','calcinus-elegans']){
                      if(!search(k) || !state.inverts.some(f=>f.type===k))return false;
                    }
                    await scene.loadResidents();scene.draw();
                    return $('life-stage').hidden;
                    """) as? Bool
                try check(picked==true,"scientific-name search adds fish and invertebrates from both collections at their displayed size")
                let aged=try await js("""
                    $('show-fish').click();$('young').click();
                    const card=document.querySelector('[data-type="kole-tang"]'),image=card.querySelector('img');
                    if(!image.src.startsWith('data:') || $('growth-note').hidden)return false;
                    const f=state.fish.find(f=>f.type==='kole-tang'),original=state.time;
                    state.time=f.growthStart+Reef.growthSeconds;refresh();
                    if(!card.querySelector('.remove').disabled)return false;
                    $('mature').click();
                    if(card.querySelector('.remove').disabled || image.src.startsWith('data:'))return false;
                    state.time=original+Reef.growthSeconds/2;scene.draw();$('young').click();
                    if(!card.querySelector('.count').textContent.includes('14.2 cm'))return false;
                    $('show-inverts').click();
                    document.querySelector('[data-type=trochus] .remove').click();save();return true;
                    """) as? Bool
                try check(aged==true,"picker previews juvenile colour, displays growing length, and moves adults to the mature collection")
                try await wait(900)
                try await snapshot("collection")
                let removed=try await js("""
                    const count=state.fish.length;
                    $('show-fish').click();$('young').click();
                    document.querySelector('[data-type=ocellaris] .remove').click();
                    $('close').click();return state.fish.length===count-1&&$('library').hidden;
                    """) as? Bool
                try check(removed==true,"removing one fish updates the aquarium")
                let before=(try await js("return JSON.parse(reefSnapshot()).time;") as? Double) ?? 0
                try await wait(950)
                let after=(try await js("return JSON.parse(reefSnapshot()).time;") as? Double) ?? 0
                try check(after-before>0.8,"aquarium time advances even when macOS throttles animation frames")
                _ = try await js("$('full').click();return true;")
                for _ in 0..<55 {if app.window.styleMask.contains(.fullScreen){break};try await wait(100)}
                try check(app.window.styleMask.contains(.fullScreen),"native full screen")
                try await wait(1000)
                _ = try await js("$('hide').click();return true;")
                try await wait(500)
                try check((try await js("return getComputedStyle(document.querySelector('footer')).visibility==='hidden';") as? Bool)==true,"controls disappear in aquarium view")
                try await snapshot("fullscreen")
                _ = try await js("$('reveal').click();$('desktop').click();return true;")
                for _ in 0..<65 {if app.desktopMode {break};try await wait(100)}
                try check(app.desktopMode && !app.window.styleMask.contains(.fullScreen),"full screen switches to the desktop aquarium")
                let screen=app.window.screen ?? NSScreen.main!
                try check(app.window.ignoresMouseEvents && app.window.frame.equalTo(screen.frame) && app.window.level.rawValue<Int(CGWindowLevelForKey(.desktopIconWindow)),"desktop reef fills the display behind clickable Finder icons")
                guard let menu=app.statusItem?.menu,let group=menu.item(withTitle:"Add Fish")?.submenu,
                      let young=group.item(withTitle:"Young")?.submenu,let mature=group.item(withTitle:"Mature")?.submenu,
                      young.items.count==app.fishCatalog.filter({$0["group"]=="fish"}).count,mature.items.count==young.items.count,let fish=young.items.first,
                      let crew=menu.item(withTitle:"Add Invertebrate")?.submenu,crew.items.count==app.fishCatalog.filter({$0["group"]=="invertebrate"}).count
                else {throw VerificationError("animal or life-stage menu absent")}
                guard let sound=menu.item(withTitle:"Ocean Waves") else {throw VerificationError("missing desktop sound switch")}
                _ = try await js("$('water-sound').click();for(let i=0;i<40&&!water.playing;i++)await new Promise(r=>setTimeout(r,50));return true;")
                try check((try await js("return water.playing && $('water-sound').getAttribute('aria-pressed')==='true';") as? Bool)==true && sound.state == .on,"speaker button starts the water and updates the desktop menu")
                NSApp.sendAction(sound.action!,to:sound.target,from:sound)
                try await wait(1200)
                try check((try await js("return !water.playing && !state.waterSound;") as? Bool)==true && sound.state == .off,"desktop menu mutes the water")
                NSApp.sendAction(sound.action!,to:sound.target,from:sound)
                try await wait(500)
                let n=(try await js("return state.fish.length+state.inverts.length;") as? Int) ?? 0
                NSApp.sendAction(fish.action!,to:fish.target,from:fish)
                let shrimp=crew.items[1]
                NSApp.sendAction(shrimp.action!,to:shrimp.target,from:shrimp)
                try await wait(600)
                try check((try await js("return state.fish.at(-1).stage==='young' && state.inverts.at(-1).type==='cleaner-shrimp' && state.fish.length+state.inverts.length===" + String(n+2) + ";") as? Bool)==true,"desktop menus add the chosen life stage and a cleaner shrimp")
                let expected=(try await js("return JSON.stringify([state.fish,state.inverts]);") as? String) ?? ""
                try expected.write(to:dir.appendingPathComponent("expected.json"),atomically:true,encoding:.utf8)
                guard let drift=menu.item(withTitle:"Drifting Reef") else {throw VerificationError("Missing desktop mode switch")}
                NSApp.sendAction(drift.action!,to:drift.target,from:drift)
                try await wait(200)
                try check((try await js("return !state.drift.fish.length && !state.drift.inverts.length && $('picker').hidden;") as? Bool)==true && drift.state == .on,"Drifting Reef opens empty from the desktop menu")
                let visitors=try await js("""
                  // A covered desktop can keep playing waves while WebKit suspends painting.
                  const requestFrame=window.requestAnimationFrame.bind(window);
                  let pendingFrame;
                  window.requestAnimationFrame=callback=>{pendingFrame=callback;return 0;};
                  try{
                    await new Promise(r=>setTimeout(r,250));
                    state.drift.nextAt=state.drift.nextInvertAt=state.time;
                    for(let i=0;i<90 && !(state.drift.fish.length && state.drift.inverts.length);i++)await new Promise(r=>setTimeout(r,60));
                    if(!state.drift.fish.length || !state.drift.inverts.length)throw Error('First visitors did not arrive');
                  }finally{
                    window.requestAnimationFrame=requestFrame;if(pendingFrame)requestFrame(pendingFrame);
                  }
                  await scene.loadResidents();
                  for(let t=0;t<300;t++){state.time++;Reef.tickDrift(state);}
                  state.drift.nextAt=state.drift.nextInvertAt=state.time+60;
                  state.time+=19;Reef.tickDrift(state);
                  await scene.loadResidents();scene.draw();
                  if(state.drift.fish.length<5||state.drift.fish.length>9)throw Error('Drifting population out of range');
                  if(state.drift.inverts.length<1 || state.drift.inverts.length>3)throw Error('Visiting crew out of range');
                  save();return JSON.stringify([state.drift.fish,state.drift.inverts]);
                """) as? String
                guard let visitors else {throw VerificationError("Missing visiting fish")}
                try visitors.write(to:dir.appendingPathComponent("visitors.json"),atomically:true,encoding:.utf8)
                try check(true,"visiting fish and mobile invertebrates arrive automatically and fill Drifting Reef")
            }
            NSApp.terminate(nil)
        } catch {fputs("FAIL " + String(describing:error) + "\n",stderr);exit(1)}
    }
}
