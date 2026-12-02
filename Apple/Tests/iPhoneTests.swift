import XCTest

final class iPhoneTests: XCTestCase {
    private let reef = XCUIApplication()

    override func setUpWithError() throws {
        continueAfterFailure = false
        XCUIDevice.shared.orientation = .portrait
        reef.launch()
    }

    private func screenshot(_ name: String) {
        let capture = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        capture.name = name
        capture.lifetime = .keepAlways
        add(capture)
    }

    private func control(_ name: String) -> XCUIElement {
        reef.descendants(matching: .any).matching(NSPredicate(format: "label == %@", name)).firstMatch
    }

    private func counts() -> [Int] {
        let summary = reef.staticTexts.matching(NSPredicate(format: "label MATCHES %@", "[0-9]+ fish · [0-9]+ invertebrates?")).firstMatch
        XCTAssertTrue(summary.waitForExistence(timeout: 5))
        return summary.label.split(separator: " ").compactMap { Int($0) }
    }

    private func openCollection() {
        let picker = reef.buttons["Add animals"]
        if !picker.waitForExistence(timeout: 2) || !picker.isHittable {
            reef.coordinate(withNormalizedOffset: CGVector(dx: 0.48, dy: 0.46)).tap()
        }
        XCTAssertTrue(picker.waitForExistence(timeout: 8))
        picker.tap()
        XCTAssertTrue(control("Young").waitForExistence(timeout: 5), reef.debugDescription)
    }

    func testYoungFishAndInvertebratesSurviveRelaunch() {
        openCollection()
        let original = counts()
        XCTAssertEqual(original.count, 2)
        control("Young").tap()
        let query = reef.searchFields.firstMatch
        XCTAssertTrue(query.exists)
        query.tap()
        query.typeText("kole tang\n")
        let young = reef.buttons["Add young Kole tang"]
        XCTAssertTrue(young.waitForExistence(timeout: 5))
        young.tap()
        XCTAssertTrue(reef.staticTexts["Young Kole tang added"].waitForExistence(timeout: 4))
        control("Invertebrates").tap()
        let shrimp = reef.buttons["Add Skunk cleaner shrimp"]
        XCTAssertTrue(shrimp.waitForExistence(timeout: 5))
        shrimp.tap()
        XCTAssertEqual(counts(), [original[0] + 1, original[1] + 1])
        reef.terminate()
        reef.launch()
        openCollection()
        XCTAssertEqual(counts(), [original[0] + 1, original[1] + 1])
        control("Young").tap()
        query.tap()
        query.typeText("kole tang\n")
        let remove = reef.buttons["Remove one young Kole tang"]
        XCTAssertTrue(remove.waitForExistence(timeout: 5) && remove.isEnabled)
        remove.tap()
        XCTAssertEqual(counts(), [original[0], original[1] + 1])
        control("Invertebrates").tap()
        let removeShrimp = reef.buttons["Remove one Skunk cleaner shrimp"]
        XCTAssertTrue(removeShrimp.isEnabled)
        removeShrimp.tap()
        XCTAssertEqual(counts(), original)
    }

    func testDriftingReefStartsEmptyAndReturnsToMyReef() {
        let mode = control("Aquarium mode")
        XCTAssertTrue(mode.waitForExistence(timeout: 12))
        let original = counts()
        mode.tap()
        control("Drifting Reef").tap()
        XCTAssertTrue(reef.staticTexts["Awaiting the first visitor"].waitForExistence(timeout: 5))
        XCTAssertFalse(reef.buttons["Add animals"].exists)
        mode.tap()
        control("My Reef").tap()
        XCTAssertTrue(reef.buttons["Add animals"].waitForExistence(timeout: 5))
        XCTAssertEqual(counts(), original)
    }

    func testPortraitAndLandscapeViewing() {
        XCTAssertTrue(reef.buttons["Add animals"].waitForExistence(timeout: 12))
        XCTAssertFalse(reef.buttons["Desktop mode"].exists)
        XCTAssertFalse(reef.buttons["Enter full screen"].exists)
        let from = reef.coordinate(withNormalizedOffset: CGVector(dx: 0.82, dy: 0.48))
        let to = reef.coordinate(withNormalizedOffset: CGVector(dx: 0.23, dy: 0.48))
        from.press(forDuration: 0.05, thenDragTo: to)
        screenshot("Portrait aquarium after panning")
        let hide = reef.buttons["Hide controls"]
        if !hide.isHittable { to.tap() }
        hide.tap()
        let reveal = reef.buttons["Show controls"]
        XCTAssertTrue(reveal.waitForExistence(timeout: 5))
        XCUIDevice.shared.orientation = .landscapeLeft
        XCTAssertGreaterThan(reef.frame.width, reef.frame.height)
        // The compositor finishes rotating after the accessibility frame changes.
        XCTAssertTrue(reveal.waitForExistence(timeout: 5))
        RunLoop.current.run(until: Date().addingTimeInterval(0.8))
        screenshot("Landscape aquarium")
        reveal.tap()
        let waves = control("Ocean waves")
        XCTAssertTrue(waves.waitForExistence(timeout: 5), reef.debugDescription)
        waves.tap()
        XCTAssertTrue(waves.isSelected || waves.value as? String == "1")
        waves.tap()
        XCTAssertFalse(waves.isSelected || waves.value as? String == "1")
        openCollection()
        screenshot("Landscape collection")
        reef.buttons["Close collection"].tap()
        XCUIDevice.shared.orientation = .portrait
        XCTAssertTrue(reef.buttons["Add animals"].waitForExistence(timeout: 5))
        XCTAssertLessThan(reef.frame.width, reef.frame.height)
        RunLoop.current.run(until: Date().addingTimeInterval(0.8))
        screenshot("Portrait after rotating back")
    }

    func testLaunchInLandscape() {
        reef.terminate()
        XCUIDevice.shared.orientation = .landscapeRight
        reef.launch()
        let hide = reef.buttons["Hide controls"]
        XCTAssertTrue(hide.waitForExistence(timeout: 10))
        hide.tap()
        XCTAssertTrue(reef.buttons["Show controls"].waitForExistence(timeout: 5))
        XCTAssertGreaterThan(reef.frame.width, reef.frame.height)
        screenshot("Landscape at launch")
    }
}
