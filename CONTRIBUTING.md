# Contributing to Reefglass

Thank you for helping Reefglass. Pick an open issue, keep each pull request focused on one change, and link the issue in the pull request description. Include the test command or manual steps you ran.

## Preview the aquarium

Reefglass works completely offline. Clone or download the repository, then open [`Aquarium/index.html`](Aquarium/index.html) in a desktop browser. No local server, account, API key, package installation, or network access is required.

Do not add external network requests or third-party dependencies, including development dependencies. Images, data, scripts, styles, fonts, and sounds used by the aquarium must remain available locally.

## Five-minute browser smoke test

For UI changes, run this quick manual check in one desktop browser. It is separate from the native checks below.

1. Open [`Aquarium/index.html`](Aquarium/index.html) with the network off.
2. Select **Add animals**, search for a species, and add it to your reef.
3. Remove that animal again.
4. Switch between **My Reef** and **Drifting Reef**.

In your pull request, say which browser (and version) you tried and what you saw.

## Run the portable tests

Install a current Node.js release, then run this command from the repository root on Linux, Windows, or macOS:

```sh
npm test
# or directly:
node --test
```

Node discovers the test files under [`Tests/`](Tests/) automatically. The browser preview and Node test suite do not require Apple hardware.

## Claiming an issue & PR expectations

- No need to wait for assignment — leave a short comment on the issue saying you are starting and try to open a draft or ready PR within 48 hours so issues stay available to others.
- Keep `Aquarium/*.js` portable across browsers, Node.js tests, and Apple TV `JSContext` (guard browser-only globals in simulation modules), and preserve backwards compatibility with `Reef.restore()` saves.
- If AI coding tools assisted with your PR, note that briefly and confirm you personally reviewed and manually verified the changes.

## Optional macOS checks

If you have Xcode or the Xcode Command Line Tools, build and open the macOS app:

```sh
./build.sh
open Reefglass.app
```

After building, run the native verification script:

```sh
./Tests/verify-mac.sh
```

See the [README](README.md#build-and-test) for the full build and test description.
