# Contributing to Reefglass

Thank you for helping Reefglass. Pick an open issue, keep each pull request focused on one change, and link the issue in the pull request description. Include the test command or manual steps you ran.

## Preview the aquarium

Reefglass works completely offline. Clone or download the repository, then open [`Aquarium/index.html`](Aquarium/index.html) in a desktop browser. No local server, account, API key, package installation, or network access is required.

Do not add external network requests or third-party dependencies, including development dependencies. Images, data, scripts, styles, fonts, and sounds used by the aquarium must remain available locally.

## Run the portable tests

Install a current Node.js release, then run this command from the repository root on Linux, Windows, or macOS:

```sh
node --test
```

Node discovers the test files under [`Tests/`](Tests/) automatically. The browser preview and Node test suite do not require Apple hardware.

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
