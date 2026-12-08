# Single-camera gamepad rehearsal

1. Keep the existing XInput and PTZ command paths. With one configured camera, map the left stick to pan and tilt, the right stick up and down to zoom in and out, Start to Auto, and A/B/X/Y to presets 1–4. Check that releasing either stick stops its motion and that other buttons issue no command. Keep the existing controls when a second camera is configured.
2. Add an Invert vertical setting for the single-camera left stick. Check both directions and confirm that saving and reopening settings keeps the selection.
3. Stage the Windows build on DART using a separate OBS profile and capture directory. Feed a simulated Xbox controller through XInput. Verify live camera movement, preset recall, tracking, and release to stop while OBS has focus.
4. Use the Tail 2 USB network connection for a private 1080p stream plus an OBS recording and 4K capture. Check receiver picture and audio, disk and dropped frames, link loss and recovery, the finished flip book, and a 3840×2160 export. Preserve DART's show profile.

## Rehearsal findings

- The first launch started discovery before settings loaded. Discovery replaced the configured USB control address with the camera's Wi-Fi address. Wait for settings before starting discovery so a configured host wins.
- The live USB feed produced a 1080p30 receiver file and OBS recording with AAC audio, zero skipped stream frames, a 1,068-frame flip book, and a matching 3840×2160 JPEG. The audio check used the DART microphone and an injected test tone.
- Deliberate loss of the private receiver and replacement of the isolated camera reader recovered in 7.7 and 5.3 seconds, respectively, with OBS recording active. The camera gap failed the affected flip book and preserved the individual 4K segments.
- A virtual Xbox controller in XInput slot 1 drove the physical camera while OBS had focus. The right stick zoomed 1.0× → 1.1× → 1.0×, release held the ratio, Start changed tracking mode, and A/B/X/Y recalled 2.8×, 3.8×, 7.2× and 6.8×. The rehearsal copy of the stock pad helper selected slot 1 so the physical controller in slot 0 could stay connected.
- The wired camera host and inversion checkbox setting survived relaunch. With inversion enabled, stick-up moved a fixed feature 26 pixels up in the preview, indicating the camera tilted down. Stick-down reversed the movement by 23 pixels. The final package keeps the stock XInput helper.
- At 0 MB of OBS network buffering, visible pan onset was 1.32–1.39 seconds after the input, down from about 1.73 seconds at 2 MB. New BroadcastBuddy camera sources use 0 MB. Playback measurements were sampled at approximately 135 ms intervals.
- The final Windows companion passed in the isolated OBS profile with a fresh 0 MB media source. Received and recorded 1080p30 with AAC audio and zero skipped stream frames. The 1,049-frame book used a 3840×2160/60 original, and its frame-2 JPEG matched independent extraction. The package keeps the regular OBS profile and installed companion in place.

## Build checklist

| Check | Evidence |
| --- | --- |
| 1–3 | Real Windows companion and native OBS dock. Read the settings screenshot, saved and reopened inversion, and exercised the controls through a virtual XInput controller. Phone testing is inapplicable to the Windows dock. |
| 4–5 | No roles or new authorization paths. The test profile displayed the native dock before capture and generated its first book from a clean library. |
| 6–8 | Confirmed isolated camera reader and RTMP receiver recovery with recording active. Reviewed OBS and companion logs, including the expected hotkey and tablet port collisions from running two copies. |
| 9 | Electron build, renderer typecheck and diff checks passed. Main typecheck returned the three TS2322 errors reproduced on clean HEAD. The repo has no lint script. |
| 10–12 | Rehearsal tone and input simulation stayed in the isolated profile. The product changes add no test fixtures, debug logging or database writes. |
| 13–15 | Candidate was packaged outside the running show profile. Preserved the prior companion artifact. Checked the changed lines and shared screenshot for credentials. |
| 16–18 | Reviewed and shared the real Xbox settings screenshot. The plugin README and revised operator guide show the tested controls. Venue audio, uplink and available disk still need confirmation at the show. |
| 19 | No authentication, data authorization or payment paths changed. |
