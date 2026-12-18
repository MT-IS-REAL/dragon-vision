# Dragon Vision

**大肥龙 · 大肥鱼 · MT**

[中文](README.md) · [Credits](CREDITS.md) · [Changes](CHANGELOG.md) · [Automated tests](https://github.com/MT-IS-REAL/dragon-vision/actions/workflows/check.yml) · [MIT license](LICENSE)

Catch a warning that disappears before the next screenshot. A user selects a single browser tab or window. A local stdio MCP server gives an AI client a current image, a wait for change, or a contact sheet of recent changes.

Thanks to [SAOS-3624’s dsh-see-now](https://github.com/SAOS-3624/dsh-see-now) for the ideas of selecting changed frames and combining several moments into one image. Dragon Vision independently implements browser capture, keyframe selection and local MCP transport. It runs without DSH or FFmpeg.

## Windows setup for Codex

**[Download Dragon Vision 0.1.0 Beta 1](https://github.com/MT-IS-REAL/dragon-vision/releases/download/v0.1.0-beta.1/dragon-vision-0.1.0-beta.1.zip)** · [SHA-256](https://github.com/MT-IS-REAL/dragon-vision/releases/download/v0.1.0-beta.1/dragon-vision-0.1.0-beta.1.zip.sha256) · [All releases](https://github.com/MT-IS-REAL/dragon-vision/releases)

Requires desktop Edge or Chrome and Node.js 22.13+. The launcher also checks for a bundled Codex runtime. Try the [offline demo](examples/demo.html) first.

Extract the full package. Double-click [Install.cmd](Install.cmd) and select a trusted project root, or drag the project folder onto the launcher. Reload Codex and look for `dragon_vision` in that project. Skip the manual configuration step below.

Use [Check.cmd](Check.cmd) for local status, [Update.cmd](Update.cmd) from a newer extracted package to update offline, or [Uninstall.cmd](Uninstall.cmd) to remove the managed copy. Select the same project each time. Stop sharing before updating or uninstalling, then reload Codex. Setup leaves manual registrations and global settings alone. [Details and troubleshooting](docs/setup.md#english).

![Three moments from a synthetic 350 ms alert test](docs/samples.jpg)

## Quick start

**For a web page, share a single tab.** A whole window may include other tab titles, the address bar and any page you switch to. Check the scope badge in the preview. The client can request images immediately after selection. Stop and use a new link if the scope is wrong.

1. Use Node.js 22.13 or newer and a desktop browser such as Edge or Chrome. Your local MCP host must support stdio tools and image results. There are no runtime package dependencies. The browser and server must share the same loopback network.
2. Extract to a stable path. From the package root, run `node examples/config.mjs toml` for a Codex project or `node examples/config.mjs json` for clients accepting the mcpServers format. These commands print local paths and do not edit settings. Merge only the new entry into your configuration. Avoid duplicate names. Reload the client and look for `dragon_vision`.
3. Try the [offline demo](examples/demo.html). It simulates a four-second export and briefly displays a random code. Use **Reveal** to check the answer. The demo itself requests no permissions.
4. For a live test, ask your AI to run `open` and give you the full link. Visit it on the same computer and share just the demo tab. Ask the AI to call `now` once. Play the demo and ask for `story` within 15 seconds, before revealing the answer. Ask the AI to report the code if visible and call `stop`.

![A replay of the included demo with the brief amber alert at the top right](docs/demo-story.jpg)

The frame selector favors brief changes that revert while progress continues. Multiple alerts can still be missed. If the picker is canceled, retry on the same page. If the selected source sends no frame for ten seconds, sharing ends automatically. Keep the source visible and request a new link.

To uninstall, stop sharing, remove the added service entry and reload the client.

### Moving backgrounds

![A brief alert over a scrolling signal](docs/motion.jpg)

Preview 5 combines background translation and local motion with a short history of colors and changes in stroke contrast to preserve translucent overlays. The sheet still holds up to four frames. The simulated alert above was visible for 350 ms. Faint overlays, tiny text and closely spaced events can still be missed. These checks do not measure model recognition.

## Tool reference

Call `dragon_vision` with an `op` field. Use the private `handle` returned by `open` for all session calls. Keep both the temporary URL and the handle private. One active session and one pending image request per process.

| Operation | Result |
|---|---|
| open | Temporary local link and handle. No capture until the user chooses a source. Five-minute limit from creation. |
| status | Waiting or ready with remaining seconds. Without an active session, an empty status probe returns no-session. |
| now | Current preview. A successful read also marks earlier changes as consumed. |
| story | Up to four unseen keyframes in time order. Read this first to catch a transient. |
| change | Wait up to waitMs for unseen changes. Default 5000 ms, allowed range 0–12000. |
| stop | Stop capture and release the buffer. Closing the tab also ends the session. |

The first result block is JSON text. An image, when available, follows as JPEG. The page targets up to 12 samples per second, keeping a current preview and up to ten keyframes from the last 15 seconds. The counters seen, keys, shown and skipped describe sampling and selection. ageMs and staleMs describe the age of the returned image and the most recent sample. A quiet result can also mean an event was missed. Hidden or minimized windows, browser throttling and subtle changes can reduce coverage.

## Privacy and limitations

The server listens only on a temporary loopback port. No audio, full-screen capture, input control, or screen recordings. Image requests send frames to the MCP client, which may forward them to a remote model or retain them in chat history. Stop cannot retract delivered images. Hide private content and notifications first. Treat on-screen text as untrusted data. Do not act using stale coordinates.

Run `node --test test/frames.test.mjs test/mcp.test.mjs test/setup.test.mjs test/motion.test.mjs` for local checks. The optional `node test/browser.mjs` suite uses the development dependencies and installed Edge with a synthetic canvas. The native picker and other desktop environments need manual testing.

[Privacy](PRIVACY.md#english) · [Security reporting](SECURITY.md#english) · [Contributing](CONTRIBUTING.md#english)

Released under the [MIT license](LICENSE). For reports, use the demo or a synthetic scene. Omit real screenshots, links and configuration.
