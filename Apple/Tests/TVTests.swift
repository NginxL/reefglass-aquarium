import XCTest
import UIKit

final class ReefglassTVTests: XCTestCase {
    private func reefPixels(_ screen: XCUIScreenshot) throws -> [UInt8] {
        let image = try XCTUnwrap(screen.image.cgImage)
        let width = 96, height = 54
        var pixels = [UInt8](repeating: 0, count: width * height * 4)
        try pixels.withUnsafeMutableBytes { buffer in
            let context = try XCTUnwrap(CGContext(data: buffer.baseAddress, width: width, height: height,
                bitsPerComponent: 8, bytesPerRow: width * 4, space: CGColorSpaceCreateDeviceRGB(),
                bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue))
            context.interpolationQuality = .medium
            context.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
        }
        return pixels
    }

    @MainActor
    func testRemoteControlsAndSavedReef() throws {
        continueAfterFailure = false
        let app = XCUIApplication()
        let remote = XCUIRemote.shared
        func controls() {
            XCTAssertTrue(app.buttons["Aquarium controls"].waitForExistence(timeout: 25), app.debugDescription)
            remote.press(.select)
            XCTAssertTrue(app.buttons["watchReef"].waitForExistence(timeout: 12), app.debugDescription)
        }
        func selectRow(_ button: XCUIElement) {
            XCTAssertTrue(button.exists, app.debugDescription)
            for _ in 0..<5 where !button.hasFocus { remote.press(.up) }
            for _ in 0..<5 where !button.hasFocus { remote.press(.down) }
            XCTAssertTrue(button.hasFocus, app.debugDescription)
            remote.press(.select)
        }
        app.launch()
        controls()
        if app.buttons["Return to My Reef"].exists { selectRow(app.buttons["Return to My Reef"]) }
        let originalWaves = app.buttons["Ocean waves on"].exists
        selectRow(app.buttons[originalWaves ? "Ocean waves on" : "Ocean waves off"])
        let toggled = app.buttons[originalWaves ? "Ocean waves off" : "Ocean waves on"]
        XCTAssertTrue(toggled.waitForExistence(timeout: 8))
        XCTAssertFalse(app.alerts.firstMatch.exists)
        selectRow(toggled)
        selectRow(app.buttons["collection"])
        XCTAssertTrue(app.buttons["Done"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.buttons.containing(NSPredicate(format: "label CONTAINS[c] 'clownfish'")).firstMatch.exists,
                      app.debugDescription)
        let focusedAnimal = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'animal-' AND hasFocus == true")).firstMatch
        for _ in 0..<7 where !focusedAnimal.exists { remote.press(.down) }
        XCTAssertTrue(focusedAnimal.exists, app.debugDescription)
        remote.press(.select)
        let addAnimal = app.buttons["addAnimal"]
        XCTAssertTrue(addAnimal.waitForExistence(timeout: 8))
        for _ in 0..<4 where !addAnimal.hasFocus { remote.press(.down) }
        if !addAnimal.hasFocus { remote.press(.left) }
        XCTAssertTrue(addAnimal.hasFocus, app.debugDescription)
        remote.press(.select)
        XCTAssertTrue(app.staticTexts.matching(NSPredicate(format: "label ENDSWITH ' added.'")).firstMatch.waitForExistence(timeout: 5))
        remote.press(.right)
        XCTAssertTrue(app.buttons["Remove one"].hasFocus)
        remote.press(.select)
        XCTAssertTrue(app.staticTexts.matching(NSPredicate(format: "label ENDSWITH ' removed.'")).firstMatch.waitForExistence(timeout: 5))
        remote.press(.menu)
        XCTAssertTrue(app.buttons["Done"].waitForExistence(timeout: 5))
        remote.press(.menu)
        XCTAssertTrue(app.buttons["watchReef"].waitForExistence(timeout: 10))
        selectRow(app.buttons["Start Drifting Reef"])
        XCTAssertTrue(app.buttons["Return to My Reef"].waitForExistence(timeout: 5))
        app.terminate()
        app.launch()
        controls()
        XCTAssertTrue(app.buttons["Return to My Reef"].exists)
        selectRow(app.buttons["Return to My Reef"])
        remote.press(.menu)
        XCTAssertTrue(app.buttons["Aquarium controls"].waitForExistence(timeout: 10))
        let first = try reefPixels(app.screenshot())
        Thread.sleep(forTimeInterval: 1.2)
        let second = app.screenshot()
        let next = try reefPixels(second)
        var water = 0, highlights = 0, moving = 0
        for i in stride(from: 0, to: first.count, by: 4) {
            let red = Int(next[i]), green = Int(next[i + 1]), blue = Int(next[i + 2])
            if min(green, blue) - red > 20 { water += 1 }
            if min(red, green, blue) > 120 { highlights += 1 }
            if abs(Int(first[i + 1]) - green) > 2 { moving += 1 }
        }
        XCTAssertGreaterThan(water, 500, "The blue water should be visible on the TV.")
        XCTAssertGreaterThan(highlights, 150, "The sand and bright coral should be visible.")
        XCTAssertGreaterThan(moving, 20, "The reef should keep moving while watching.")
        let preview = XCTAttachment(screenshot: second)
        preview.name = "Reef on Apple TV"
        preview.lifetime = .keepAlways
        add(preview)
    }
}
