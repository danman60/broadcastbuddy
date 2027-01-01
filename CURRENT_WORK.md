# Current Work - BroadcastBuddy

## 2026-12-31 — THE TABLE CAMERA FROZE IN FRONT OF THE AUDIENCE (written 11:20 PM ET)

His words, 11:17 PM: "So that was a disaster table cam froze in front of everyone ruining the show", then "Cam only froze when performer was near, wireless mic interference?"

Measured at the venue, camera 2 (table, 192.168.2.91). Stage camera, same router: 2-5 ms and no freeze in every read.

| ET | Live | Camera 2 ping | Camera 2 picture |
|---|---|---|---|
| 9:35 PM | TABLE | 100-337 ms, 8-25% lost | frozen 5.0 s |
| 9:36-9:41 PM | STAGE | 2-3 ms, 0 lost | smooth |
| 9:48:23 PM | STAGE | 138 ms | 0.38 s gap |
| 9:48:49 PM (stream cut 6 to 3 Mbps) | STAGE | 5 ms | smooth |
| 10:04 PM, performer at the table in the picture | STAGE | 194 ms, 1 of 6 lost | 0.35 s gap |

- No read after 10:04 PM: nobody was watching the link when it froze.
- Mine: first link read at the venue was 9:35 PM, after he reported it. Never tested with a person standing at the table. Cleared TABLE for live use at 9:39, 9:48 and 10:04 PM; at 10:04 the link was bad when I said it.
- Cause NOT proven. Fits "performer near": his body between camera and router, or his mic pack. DART is on 5 GHz channel 60 at 99%; camera 2 does not report its band or signal.
- Test that separates them: (a) mic off, a person stands where he stood; (b) mic on beside camera 2, nobody there.
- Next show: camera 2 on a network cable to the router, and a 10 minute link test with a person at the table before doors.
- Still to do when DART is back: confirm the table card kept recording to the end; list every freeze in the OBS recording; check each against the stage card for where the performer stood; the card's 4K shot replaces the frozen parts in the edit.

## 2026-12-31 — SHOW DAY (updated 4:32 PM ET)

From 5:00 PM load-in DART is off limits unless Daniel says otherwise. Closing OBS on DART needs his yes.

- Two-camera controller: running since 11:14 AM. His real pad moved both real cameras and both stopped; camera 2 tilt and both sticks at the same instant not observed.
- Runaway camera: a Tail 2 keeps moving after one move command until it is told to stop (12 degrees in 3 s, measured). `obsbot-control` RestCamera now sends one motion command at a time and repeats a stop until the camera answers. Whether this was the 10:43 AM cause is not proven.
- Glitchy picture: 2.4 GHz Wi-Fi. 10 pictures a second with 1.7 s freezes on `Stre@mStageAX11`; 30 a second and no freeze on `Stre@mStageAX115G`.
- Tablet: works (picture and taps) on the app already installed, 0.1.2 build 3. "CSC Show" APK on Drive is not needed.
- Scenes, Daniel's design: `SCREEN` = `Screen Animation` over `NDI Source` (OBS main output "DartMain"). He deleted the Show Cam items from SCREEN. Program must be a REC Cam scene, never SCREEN.
- Animation is `mascia-bg.mp4` (April, no Crown logo); `mascia-bg-v2.mp4` (Crown) is beside it.
- **Waiting for his yes:** build 830C45B5 (button toggles only the animation) is at `C:\Users\User\app7.asar`; `go7.ps1` closes OBS, swaps, reopens, prints the running hash. DART runs 74E2E76A, whose flip button errors now that the Show Cam items are gone.
- Cameras are off and charging (his words, 11:54 AM). When they are back: both pictures, controller, a short recording with the new stage screen, stage-screen delay through NDI.
- Untested: TV on HDMI, board sound box, Christian's camera. "Tail 2_31cefc": no SD card, firmware 7.2.13.1.
- DART was back on home Wi-Fi at 12:20 PM; at the venue it must join `Stre@mStageAX115G`.
- DART lid, from its own log (4:11 PM): on battery it sleeps, then hibernates after 1 hour. Plugged in, closing the lid does nothing, so it stays awake. DART last answered 4:12 PM; button build still not loaded.
- CompPortal-37 (4:31 PM): an Astra lane tests the PTZ photo flow for Dance Attack Jan 6 in `/mnt/build/bb-ptz-e2e`, branch `astra/ptz-photo-20261231`, local only. This window reviews its changes.
- Tablet forgotten (his message, 5:22 PM). Replacement: View > Open Multiview > New window in OBS 33.0.3; clicks switch cameras 4/4 on the spare OBS. Docked version `/mnt/firmament/bb-magic-show-qa/mv.html` (Custom Browser Dock, `?port=&pw=`): clicks 5/5 while recording, 0 skipped frames, about 10 pictures a second; video sources look darker in it than the real picture (57,133,83 shows as 27,71,42; cause not found). Not on DART: no internet at the venue.
- 6:03 PM, his ask: control swapped on DART through the panel's own save. Left stick / camera 1 = 192.168.2.56 "Tail 2_31cefc", right stick / camera 2 = 192.168.2.91 "Tail 2_new". Pictures in OBS NOT swapped: Show Cam 1 is still "Tail 2_new".
- Track button: the camera only accepts person tracking with a person in the picture. "Tail 2_new" (camera 2) points down at the card table, so it refused; the stage camera (camera 1) accepted and held it 8 s at 6:09 PM. The button went to the camera under Control, which was the table camera.
- His rule, 6:09 PM: "auto track needs to never touch cam 2". Build 0BD9FC51 (`C:\Users\User\app8.asar`, `go8.ps1`) makes every tracking control act on camera 1 only and includes the button fix. NOT LOADED: needs OBS closed for about 20 s and his yes. Until then keep Control on 1.
- 6:35 PM: `Screen Animation` file is now `mascia-memories.mp4` (poster's MEMORIES lettering, copy in `/mnt/sata/bulk/BroadcastBuddy/2026-12-31-magic-show`). Scenes were re-arranged by Daniel: REC Cam 1 = stage camera (Show Cam 2), "REC Cam 2a" = card-table camera (Show Cam 1).
- Stream Deck profile "Magic Show" added on DART (stage cam, table cam, starting soon on/off); keys not pressed yet. Profile backup `C:\Users\User\streamdeck-profiles-backup-2026-12-31.zip`. The app needs admin rights to start.
- Camera cards: table camera card bitrate changed 85 to 60 (90 to 128 min). Stage camera card was recording at 6:33 PM with 137 min left; hand-gesture recording is on for that camera. Not stopped, not changed.
- After the show: `scripts/magic-show-setup.cjs` still builds SCREEN with camera items; it now refuses to run over his NDI layout.
- Stage camera hand gestures turned off 6:43 PM (his ask). 10 s recording test 6:43 PM: OBS and both cards started and stopped together; picture and sound scan NOT done.
- He calls the recording start himself (6:47 PM: "I'm going to call it manually"). The 9:10 PM timer `BB start recording 2110` on DART was mine and must be deleted; DART went offline first, a watcher deletes it on return.
- **DESIGN GAPS, his note 6:48 PM, build after the show:** "I noticed some gaps in our design where I'm not sure how to properly call presets between the two cameras. I'm not sure how to adjust exposure on two cameras on the fly and the controller has both cameras operational on it"
  - Presets today, from the code: with the pad on 1 + 2, D-pad = camera 1 (Down 1, Right 2, Left 3, Up 4), A/B/X/Y = camera 2 (1-4). Tap recalls, a 2 s hold OVERWRITES. Only the panel's controller guide says so. The panel's own preset buttons act on the Control camera only, so pad and panel disagree about which camera is in hand.
  - Exposure today: nothing on the pad. The panel's EV slider and Image act on the Control camera only, one at a time.
  - Wanted: a clear way to call presets on either camera, and exposure on both cameras live, while the pad drives both. Ask him before changing any pad button.
  - Presets on the cameras at 6:04 PM: the stage camera (.56) had none of 1-4 saved (only id 199); the table camera (.91) had 1-5 and 10 saved, age unknown.
  - Six Stream Deck keys built, NOT on DART: exposure up, exposure down and focus for each camera. Files in `/mnt/sata/bulk/BroadcastBuddy/2026-12-31-magic-show/camkeys/` (copy to `C:\\Users\\User\\camkeys`, then `deck2.cjs`, then `sdstart.ps1`; restarts the Stream Deck app, not OBS). Passed on simulated cameras on SPY and FIRMAMENT; never run on a real camera or a real key. Waiting for his "add them".
- 9:10 PM timer deleted 8:21 PM. Stream Deck keys loaded 8:26 PM and pressed by him.
- **MUST GO INTO THE NEXT BROADCASTBUDDY VERSION (his words, 8:57 PM: "If you do that. Patchwork make sure it's built into the next version of broadcast buddy").** Running tonight as a patch on DART: task `BB pad helper` -> `C:\Users\User\camkeys\pad.ps1` + `cam.cjs`, copies in `/mnt/sata/bulk/BroadcastBuddy/2026-12-31-magic-show/camkeys/`. Remove the task when the version with these ships.
  1. Stick click = focus again: left = camera 1, right = camera 2 (AF mode afs, then afc, then re-send the focus point). Proven on the real stage camera: blurred on purpose 14.8 -> 11.8, back to 15.5 within 0.7 s.
  2. Presets move as fast as the camera can, never at the manual stick speed (his words, 8:57 PM). Measured on the table camera, preset 1 <-> 2: 14+ s on the camera's own recall, trackspeed makes no difference; recall then `PUT /ptz/zoom {ratio, speed:10}` 120 ms later = 8 s to overhead, 10-11 s to the 12x shot. Zoom first is slower. In code: `RestCamera.triggerPreset` should send the preset's own ratio at speed 10. Look for a faster pan (OSC `SetGimMotorDegree`, tilt limit 62).
  3. Exposure for both cameras from keys/pad: EV one full stop per press; on the black table EV does nothing (auto exposure at its limit), so the table keys use `style/brightness` +-6.

## 2026-12-30 — Magic show Dec 31 (Sanderson, set 9:15 PM ET)

Stage screen, clean recording, pad and F2 are built and set up on DART (backup `C:\\Users\\User\\bb-backup-2026-12-30`). Plan and every proof: `docs/plans/2026-12-30-magic-show.md`. Sheet: `docs/2026-12-31-onsite-sheet.html`.

- Wed 9:16 PM: both Tail 2s live over NDI in DART's OBS on the show router `Stre@mStageAX115g2` (5 GHz, no internet): camera 1 = "Tail 2_new" 192.168.2.91, camera 2 = "Tail 2_31cefc" 192.168.2.56. 1080p, 30 fps, 0 skipped in 11 s. Camera 1's card started and stopped with OBS.
- DART is on home Wi-Fi, so OBS there has no camera picture until it joins the show router. That router needs internet or remote access to DART is lost.
- Camera & Audio Sync plugin 0.2.0 is installed on DART; never run on real cameras.
- Open: SD card, then firmware 7.2.14.1 for "Tail 2_31cefc" (on 7.2.13.1). Untested: real tablet, HDMI stage screen, board sound box, controller on real cameras, sync run, long recording, Christian's camera.
- Dec 10-13 originals: copied to `/mnt/sata/bulk/BroadcastBuddy/2026-12-13-dart-originals` (now the only copy of the 4K files), 402/402 SHA-256 match, 306 videos deleted from DART Wed 10:51 PM. DART has 307 GB free.
- Wed 10:28 PM: background flipped 4 times during one recording on DART with a real camera; recording stayed on the camera, 0 skipped. Wed 9:42 PM: a virtual Xbox pad drove both real cameras.

## 2026-12-15 — 7 Attitudes festive logo

Tiffany's attached Christmas logo is live on the client gallery and the openers for both streams and downloads. The logo is static. The performance video and normalized audio passed packet checks. Both browser players and signed downloads passed. In-thread client follow-up routed to assistant-21 as `PA-20261215-09`. [Verification](/mnt/sata/bulk/BroadcastBuddy/2026-12-14-deliverables/festive-logo/VERIFICATION.md)

## 2026-12-15 — Very Groovy Christmas live correction

Both gallery videos now use the show name spoken in the first five minutes, without the flashing logo above the title. Each seven-second opener was replaced and the performance video matched its previous packet hash. Full-program sound measured −16.0 LUFS for 11 AM and −16.1 LUFS for 2:30 PM. The 720p and 1080p streams carry the normalized audio in each segment. Both client-gallery players opened the corrected title in Chromium and both downloads returned HTTP 206 with the expected file size. The buyer gallery remains unpublished. [Verification](/mnt/sata/bulk/BroadcastBuddy/2026-12-14-deliverables/opener-audio-fix/VERIFICATION.md)

## 2026-12-14 — 7 Attitudes upscale night run

Six methods tested across 12 real recital stills and 36 verified 8K JPEGs. Natural Real-ESRGAN was the pick for the group shot at 4.43 s per still on the RTX 3060. Astra 6.3 built Stage 2×, a CPU-only prototype that reduced light backdrop grain in 0.58 s per 8K still. The matching Lanczos recheck took 0.50 s and scored higher against the downsampled reference. SwinIR took 103.68 s. The 3060 lease was released at 10:25 PM Eastern. [Results](/mnt/sata/bulk/BroadcastBuddy/2026-12-14-deliverables/photo-upscale/night-run/RESULTS.md) · [Comparisons](/mnt/sata/bulk/BroadcastBuddy/2026-12-14-deliverables/photo-upscale/night-run/7-Attitudes-Night-Run-Comparisons.pdf)

## 2026-12-14 — 7 Attitudes Dec 13 delivery

On Dec 14 both Variety Show 2026 masters passed full decode and private CommandCentered gallery upload checksums. The PA inbox has the complete 11 AM (1:10:55.5) and 2:30 PM (1:02:40) paths and a six-page review PDF of all 202 stills. The private draft contains two masters and both player encodes are queued. Edits use the official opener, Broadway Stars and all routine titles, and verified trims. The 11 AM source’s 6.35-second interruption remains. [Edit notes](/mnt/sata/bulk/BroadcastBuddy/2026-12-14-deliverables/TITLE-PLAN.md)

## 2026-12-13 — Broadcast status, viewer alerts and stream modes staged

The next OBS dock shows the selected Cloudflare destination across tabs and keeps a viewer chat preview with audio, picture and playback reports. The Event tab has Full at 1080p/9,000 kbps and Slim at 720p/4,000 kbps. Isolated OBS 33.0.3 on FIRMAMENT received both modes at their expected dimensions and rates while recording in 1080p. Live and recording-only mode changes were refused. The DART install and paired CommandCentered deployment are pending. [Build and checks](/mnt/sata/bulk/BroadcastBuddy/2026-12-13-dock-alerts/verified/INTEGRATION-VERIFICATION.md)

## 2026-12-13 — Tail 2 mic meter and volume staged

The OBS dock shows a live mic meter and a 0–100% Tail 2 input-volume slider above its tab contents. An isolated real OBS reported the expected −24 dBFS test tone, excluded unrelated audio, and cleared the meter when the Tail 2 source was hidden. The camera protocol fixture verified mouse and keyboard changes and failed read-back. The Windows package is staged for an off-air install. DART's 2:30 PM opener was already selected during preflight. [Package and checks](/mnt/sata/bulk/BroadcastBuddy/2026-12-13-dock-audio/DONE-CHECKLIST.md)

## 2026-12-13 — Venue preset firmware fix

Commit `713987b` accepts the venue Tail 2's `presetList` and the documented `presetlist`. Both saved through the real companion against the protocol fixture. DART received the matching package at 1:56 PM ET with OBS idle. OBS reopened in `DanceRecitalBB 2-30 PM` on `Live — Tail 2` and showed fresh frames. Live camera read-back returned 19 presets. Physical preset writes were left to the operator. Single and Group commands returned success but the camera read back Off during the empty-stage test. Tracking with a person in view remains to be verified. [Evidence](/mnt/sata/bulk/BroadcastBuddy/2026-12-13-preset-tracking-fix/DONE-CHECKLIST.md)

## 2026-12-13 — DART EV install and morning show replay

DART has the combined `ebabdfe` build and the built-in paced Tail 2 source is active. Fresh OBS frames were verified. The phone test reached 7.51 Mbps after initial drops, then DART returned to the verified 2:30 PM profile. The test file had silent audio, so the show still needs a spoken mic check. The camera accepted Auto EV on the dark stage without a visible change. Manual ISO 400 and 3200 produced distinct images. Daniel adjusted the image settings afterward. Both morning 4K60 archives yielded full-resolution stills. The repaired replay is saved and its upload is paused at 35.6% for December 14. [Show runbook](/mnt/sata/bulk/BroadcastBuddy/2026-12-13-show-support/runbook.md) · [Replay status](/mnt/sata/bulk/BroadcastBuddy/2026-12-13-show-1-replay/STATUS.md)

## 2026-12-13 — EV slider staged for the next show

BroadcastBuddy `ebabdfe` adds a −3 to +3 EV slider below the Camera buttons. It commits once on release and shows the Tail 2 read-back. Manual exposure disables the slider. A local Electron rehearsal passed mouse, keyboard, rejected writes, Auto and Manual, and the 250 px layout. The combined Windows companion was installed on DART during the break. [QA](/mnt/sata/bulk/BroadcastBuddy/2026-12-13-dock-ev/QA.md)

## 2026-12-13 — Tail 2 tracking controls staged

BroadcastBuddy `225d19c` shows the camera-confirmed Off, Single or Group mode and offers tracking speed and custom pan and tilt. Track and gamepad START resume that camera's last human tracking mode. The Electron rehearsal confirmed mode recall, external changes, settings after reconnect, and the 250 px layout. The combined Windows package includes Image, preset hold and Event. DART installation and the CommandCentered audience endpoint deployment are pending. [QA](/mnt/sata/bulk/BroadcastBuddy/2026-12-13-dock-tracking/QA.md)

## 2026-12-13 — Venue Wi-Fi live stream preflight and Image controls

Cloudflare input `BroadcastBuddy Venue Wi-Fi Tester` has its own key and signed playback. The five-minute test uses a separate OBS profile, reads the test key back before starting, logs bitrate and dropped frames, and verifies show profile destinations after returning to the original profile. It is queued until 10:34 AM ET. At 10:25 AM ET Tailscale reported DART offline and Cloudflare had no active show or tester ingest. Daniel reported zero uplink and was asked to test the OBS destination on TCP 443 from DART. [Test files](/mnt/sata/bulk/BroadcastBuddy/2026-12-13-venue-wifi-test/)

BroadcastBuddy `69f8d40` adds **Camera → Image** with auto and manual exposure, metering, exposure compensation, white balance and color. The real OBS dock passed against the local Tail 2 protocol fixture, including rejection, reconnect and discarded edits. The Windows companion is staged only. [QA](/mnt/sata/bulk/BroadcastBuddy/2026-12-13-dock-image/QA.md)

## 2026-12-13 — BroadcastBuddy OBS Event tab

The Event tab lets the operator select `11:00 AM` or `2:30 PM`, see Cloudflare’s ingest and live viewer count, read viewer chat, and open the matching watch page. CommandCentered `9a9f7eaf` is deployed and DART has the dedicated monitor credential. The live dock loaded both events, read the one morning chat message, and defaulted to 2:30 PM. The viewer count is unavailable while off air. [QA](/mnt/sata/bulk/BroadcastBuddy/2026-12-13-event-dock/QA.md)

## 2026-12-12 — Hold to save presets staged for DART

Commit `b01fdcc` adds a two-second hold to the OBS dock preset buttons and A/B/X/Y for its single-camera gamepad. Tap recalls on release. Hold fills the matching button and saves once, with success after the Tail 2 accepts the write and reports the slot. Standalone and dual-camera controller behavior was preserved.

Isolated Electron tests passed for mouse, keyboard and simulated gamepad, disconnect and pointer cancellation, failed writes, and successful HTTP replies without slot read-back. The Windows companion is staged in `/mnt/sata/bulk/BroadcastBuddy/2026-12-13-obs-preset-hold/`. Daniel requested the DART update when the station is back. Physical preset saving is pending that update.

## 2026-12-12 — 7 Attitudes show support handoff

`7-Attitudes-Tech` is the dedicated Sunday support session, on standby for Daniel. The [runbook](/mnt/sata/bulk/BroadcastBuddy/2026-12-13-show-support/runbook.md) contains both profiles, opener scenes, audio and backup checks, buyer playback and failure triage. Both public watch routes returned HTTP 200 Saturday evening. DART was offline on the 7:46 PM remote recheck. Physical mic, backup and authorized video/audio playback are show-day checks.

## 2026-12-12 — Main OBS docks and flipbook access on DART

DART opens with Scenes, Sources, Audio Mixer, Scene Transitions and Controls visible beneath the preview, with BroadcastBuddy on the right. The OBS dock shows 4K capture status. The standalone BroadcastBuddy app has the flipbook library and manual build controls.

After the off-air restart, the Sunday scene collection and all nine flipbook records matched their pre-change values. Tail 2 reported Auto tracking On, Auto Zoom Wide and 4K capture ready. Companion commit `205dcc1` is on main. Evidence and the layout backup are indexed in `/mnt/sata/bulk/BroadcastBuddy/2026-12-12-dock-without-flipbooks/`.

## 2026-12-12 — Compact OBS dock on DART

The default right-hand dock uses one toolbar for live Auto tracking, Auto Zoom and settings. The capture and battery status, camera actions, four preset buttons, gamepad controls and flipbook list fit without scrolling to reach them in the 330 × 480 check. The Show controls tab was compacted too. At 250 px, camera and gamepad buttons fit with labels on one line. The full controller diagram is in Guide.

DART reopened off air with the production scene collection intact, the Tail 2 connected, Auto tracking On and Auto Zoom Wide. Commits `2867391` and `58dcda4` are on main. Evidence is in `/mnt/sata/bulk/BroadcastBuddy/2026-12-12-compact-obs-dock/`.

## 2026-12-12 — Auto tracking controls and dock placement on DART

LB steps Auto Zoom tighter, RB wider, and Menu / Start toggles tracking on the Tail 2. The dock shows camera-confirmed On, Off or Unavailable and the current Auto Zoom level above both tabs. Real Electron input simulation verified the four levels, one step per hold, end stops and START on/off. DART read the physical Tail 2 as On and Wide and detected its Xbox controller via XInput.

BroadcastBuddy is attached to the right of OBS. Controls and Scenes stay visible on the left, with Audio Mixer and Scene Transitions tabbed beside Controls and Sources tabbed beside Scenes. OBS reopened off air on Camera Test — Off Air. Companion commit `dc7c0d2` and native startup commit `17feeb2` are on main. Evidence is in `/mnt/sata/bulk/BroadcastBuddy/2026-12-12-auto-tracking-controls/`.

## 2026-12-12 — Sunday scene names and Auto Zoom on DART

OBS saved and reopened the Sunday collection with **11:00 AM — Starting Soon**, **2:30 PM — Starting Soon**, **Live — Tail 2**, **Backup — USB Camera**, and **Camera Test — Off Air**. Scene sources were verified unchanged. OBS reopened off air on Camera Test — Off Air.

The installed dock adds **Auto Zoom** under Camera with Fixed zoom, Full body, Wide and Widest. All four choices passed in the isolated dock. DART read Wide from the Tail 2 and confirmed writing the same setting back. Camera framing stayed the same. Commit `b7b4910` is on main. Evidence is in `/mnt/sata/bulk/BroadcastBuddy/2026-12-12-dock-auto-zoom/` and `/mnt/sata/bulk/BroadcastBuddy/2026-12-13-production-scenes/`.

## 2026-12-12 — DART test footage cleanup

Removed 656 verified off-air BroadcastBuddy clips by exact allowlist and recovered 94.46 GiB. DART has 298.35 GiB free as of 2:28 PM ET. All nine ready flipbooks, their 89 source segments, browse videos and frame indexes passed the post-cleanup check. CompSync files were preserved pending verification of full media and backup copies. Evidence is in `/mnt/sata/bulk/BroadcastBuddy/2026-12-12-dart-storage/`.

## 2026-12-12 — DART stream destinations repaired and protected

The 11 AM profile now matches its Cloudflare input and the stale shared override is cleared. The 2:30 PM profile retained its verified destination. Commit `c43e621` keeps OBS profile destinations intact when BroadcastBuddy reconnects, loads a session or imports an event. Explicit sync checks the selected idle profile and exact server and key read-back.

The protected Windows companion is installed and passed a cold launch and both profile switches on DART. The Tail 2 preview stayed live with zero idle archive growth across 18 seconds, and the dock read 100% battery, plugged in, 38°C. OBS closed idle on the 11 AM opener. The main microphone and physical USB backup still need their off-air checks. Evidence is in `/mnt/sata/bulk/BroadcastBuddy/2026-12-12-stream-profile-protection/verification.md`.

## 2026-12-12 — USB backup scene and Tail 2 battery

DART's 7 Attitudes Variety Show collection has a saved Backup Camera scene with one USB Video Capture Device. It is fitted to the 1080p canvas and routes the USB device's own microphone to Track 1. Tail 2 is absent from Backup Camera. The 11 AM opener remains the program selection. USB picture and sound verification is pending connection of the device. OBS evidence is in `/mnt/sata/bulk/BroadcastBuddy/2026-12-13-backup-camera/independent-result.json`.

The Tail 2 status card now shows charge, wall power and temperature in source commit `eecc838`. Live telemetry showed 100%, plugged in and 39°C. The isolated dock passed at 300 and 390 px, including unavailable and recovered states. The Windows companion is staged. DART still runs the prior build. The refreshed readiness report is in `/mnt/sata/bulk/BroadcastBuddy/2026-12-12-readiness/assessment.md`.

## 2026-12-12 — Record-only 4K, manual flipbooks and DART cleanup

Removed the approved Crimson Desert install and 804 verified test media files. All nine saved BroadcastBuddy flipbooks, their source references, all OBS recordings, and the game saves were preserved. DART had 295.7 GiB free at 11:30 AM. The installed companion is still the original paced version and uses about 52 GiB/hour off air. The 11 AM Cloudflare key and muted Line In remain unresolved.

The staged candidate keeps the normal live OBS camera source up with zero idle 4K writes. OBS start, pause, resume, and stop drive archive writes. The source is saved for a manual flipbook build. The local HEVC rehearsal passed an interrupted camera feed and recovery mid-recording, companion restart, two manual flipbooks, and two byte-matched 4K stills. Windows OBS validation remains open. Evidence is in `/mnt/sata/bulk/BroadcastBuddy/2026-12-12-deferred-flipbooks/SUNDAY.md`.

## 2026-12-12 — Sunday disk budget and deferred flipbooks

Daniel chose to build flipbooks after the two shows and prioritize onsite storage. DART had 141.3 GiB free at 9:45 AM Eastern and was still consuming about 52 GiB/hour while idle. Two estimated hour-long shows require 151 GiB on the internal drive with the 30 GiB cushion. Two 75-minute windows require 182 GiB. The separate capture SSD option and test evidence are in `/mnt/sata/bulk/BroadcastBuddy/2026-12-12-deferred-flipbooks/SUNDAY.md`.

The staged Windows companion adds deferred assembly and a manual Build flipbook action. Two real local OBS recordings saved deferred entries, survived companion restart and built on request into 660- and 915-frame books. DART Windows validation and capture drive readiness remain open.

## 2026-12-12 — 7 Attitudes Sunday readiness

Dry run checked both Cloudflare inputs, both saved OBS profiles, authorized watch pages, and the buyer email schedule. The 11 AM saved key differs from its enabled input because the dock auto-pushed a stale destination on reconnect. The 2:30 PM key matches. Tail 2 reports muted Line In. DART was archiving about 52 GiB/hour with both OBS outputs idle. Correcting the station and testing the connected MIC IN remain open.

Both deployed watch pages can stay on Starting Soon past showtime if the tab opens early. The isolated 15-minute player reveal passed both shows at 10:45 AM and 2:15 PM ET, including playback when test video arrived later and return to an early tab. Cloudflare showed its own idle state with both correct inputs. The fix is staged pending production approval. Both buyer routes resolve correctly. Tonight’s reminder generates 581 emails for 127 addresses at the audited sales count. Evidence is in `/mnt/sata/bulk/BroadcastBuddy/2026-12-12-readiness/assessment.md`.

## 2026-12-12 — Single-camera movement speed controls

`0f04a71` adds Gamepad → Movement speeds to the OBS dock. Pan, tilt and zoom are independently adjustable for the single-camera gamepad. Save applies immediately and persists. Reset inherits the prior shared pan/tilt cap and the original zoom speed. DART still has the previous companion.

The real isolated companion accepted keyboard edits to 61 / 25 / 7, retained them after restart and reset to the configured legacy 43 / 43 / 4. Recorded controller pulses verified either stick's pan, vertical tilt and inversion, diagonal limits, both zoom directions and release-to-stop. Build and renderer typecheck passed. Main retains its three existing diagnostics. Evidence is in `/mnt/sata/bulk/BroadcastBuddy/2026-12-12-dock-motion/`.

## OBS dock redesign implementation

The approved Astra 6.3 dock is implemented and pushed to main at `a748dcc`. The build and renderer typecheck passed. The real isolated companion accepted the presets and Invert Y, retained Show controls, and exported frame 1,504 byte-for-byte. The final renderer passed screenshot checks at 300, 390, and 1440 px. DART installation and Windows OBS validation remain pending. [Implementation plan](docs/plans/2026-12-12-obs-dock-redesign.md) · Evidence in `/mnt/sata/bulk/BroadcastBuddy/2026-12-12-obs-dock-implementation/`.

## OBS dock redesign implementation

Daniel approved implementing the Astra 6.3 preview. The active work and acceptance checks are in [the implementation plan](docs/plans/2026-12-12-obs-dock-redesign.md).

## 2026-12-11 — Live Recital rehearsal after camera reconnect

The Tail 2 came back on DART's wired USB network. OBS opened the saved Recital scene with one camera reader after the recovery prompt. The source had no gaps over 55 ms in 10 seconds idle and 12 seconds under load. The private stream and local recording each measured about 101 seconds at 1080p30. OBS recorded 3,006 encoded frames with zero encoder skips and zero render misses. The 4K60 flipbook indexed 7,032 frames, and the exported JPEG matched an independent extraction from the original. Evidence is in `/mnt/sata/bulk/BroadcastBuddy/2026-12-11-resume/`.

The Sunday destination and recording directory were verified after restoration. OBS closed and the wired camera reader and 3060 lease were released. CompSyncElectronApp-1 received the DART handoff for its private trial-03.

## 2026-12-11 — Rehearsal restart after DART cleanup

DART has 213.9 GiB free. Installed OBS 33.0.3, the plugin DLL and its companion matched the verified build. The saved 7 Attitudes Variety Show collection opens on Recital and enables the built-in paced source. The new local 4K60 video and audio fixture crossed three archive segments, indexed all 1,504 browse frames and exported five JPEGs that match independent extraction byte for byte.

Before the live rerun, Windows reported the Tail 2 USB network adapter disconnected after a device rescan, and the broker showed the 3060 reserved by another job. The private Recital harness is staged on DART with both OBS outputs idle. CompSyncElectronApp-1 acknowledged the restart and began a separate CPU fixture. It is holding DART hardware until BroadcastBuddy hands off the OBS and camera slot. Evidence is in `/mnt/sata/bulk/BroadcastBuddy/2026-12-11-resume/`.

## 2026-12-10 — Paced camera built into the OBS plugin

Installed the combined OBS plugin and companion on DART. Normal launch started the dock and paced camera receiver, with one camera process and zero long frame gaps across two 20-second checks. Saved the paced input in **Recital**, kept its prior Media Source disabled for rollback, and verified that a normal OBS launch restored **Recital**. Both show openers and the Sunday stream destination remain in place. The last launch loaded the native input and dock while Windows had lost the Tail 2 USB network adapter. The companion is retrying the camera, and 4K archive writes are paused below the 10 GiB disk reserve.

The local fixture exercised the updated FFmpeg relay with video and audio, generated a 241-frame 4K60 flipbook and matched its indexed JPEG to a sequential extraction. The Windows native build, Electron build and renderer typecheck passed. Build artifacts and evidence are under `built-in-paced-camera` in bulk storage.

## 2026-12-10 — Canonical pipeline, right-stick pan and CompSync handoff

Saved the [canonical video and flipbook pipeline](docs/VIDEO-FLIPBOOK-PIPELINE.md) with the exact tested OBS DLL, both companion ASARs, a checksum manifest and the private rehearsal evidence. The new DART companion retains paced video. It adds right-stick pan while keeping right-stick zoom and left-stick pan and tilt. Enabled Invert Y and verified that it persisted. Simulated controller input from the Windows desktop moved the real camera in both pan and tilt directions and confirmed that zoom stops on release. Restored the stock XInput helper.

CompSyncElectronApp-1 started in Sol High, received the canonical brief and acknowledged the DART handoff. At 21:55 ET DART was idle on DanceRecitalBB and Recital Direct Frame Trial, with one camera reader, the archive armed and 16.20 GiB free. BroadcastBuddy released the 3060 reservation before handoff. CSE reported 240 of 240 synthetic 4K60 browse frames, four byte-matched JPEGs and a successful candidate build. CSE is staging its private hardware rehearsal.

## 2026-12-10 — Paced feed measurement and demo storage cleanup

Cleared 379 closed, verified off-air rehearsal segments on DART. Free space increased from 10.35 to 60.49 GiB, with all seven previous flip books protected. BroadcastBuddy resumed 4K archive writes when its existing capture settings were reapplied. The dry run, exact inventory digest and measured disk recovery are in the `2026-12-10-direct-obs` bulk evidence directory.

On the paced build, six zooms measured 385–457 ms from the camera command to first visible motion, with a median of 424 ms. The picture delivered 600 distinct frames over a 20-second sample with no gaps over 55 ms during streaming and recording. The private stream and recording each ran for about 100 seconds at H.264 1920×1080 and 30 fps. OBS reported 3,005 encoded stream frames with zero encoder skips and zero render misses. The Sunday stream destination and recording folder were restored. The 4K archive saved throughout the run. The 3,840×2,160 60 fps rehearsal flip book finished 2 minutes 21 seconds after recording stopped, with 6,881 indexed frames. Its exported JPEG matched the frame decoded from the 4K original byte-for-byte. DART was left idle on the trial scene with capture armed, Sunday’s Cloudflare destination and 11 AM recording directory verified, and 53.23 GiB free. The relay continues writing camera segments while idle.

## 2026-12-10 — Smooth Tail 2 feed trial on DART

At 20:27 ET DART loaded the 60 fps camera relay with a six-frame queue and left **Recital Direct Frame Trial** on screen. The camera source showed 900 distinct frames in 30 seconds with no gaps above 55 ms. A separate 20-second sample also had zero gaps above 55 ms. The same 30-second test on the unpaced 60 fps relay showed 863 distinct frames and 37 gaps above 55 ms. The earlier 30 fps relay showed 129 distinct frames out of 180 and 50 such gaps in six seconds. OBS rendered at 1080p30 throughout. The native paced input logged 18 arrival gaps above 45 ms in its first 900 ticks and delivered a frame on every tick. One wired camera reader fed the live picture on DART. Both OBS outputs were idle. The original Sunday scenes remain in the show collection.

The queue holds at most six source frames (about 100 ms of video at 60 fps). The initial cadence comparison ran below the 10 GiB disk reserve with archive writes paused. The later private rehearsal above verified both timing and archive capture under load. The original trial and 60 fps trial packages are available for rollback. Timestamps, hashes and measurements are in the `2026-12-10-direct-obs` bulk evidence directory.

## 2026-12-10 — Direct camera frames into OBS on DART

At 19:52 ET Daniel asked to inspect the faster build. Loaded the verified trial companion and native OBS source on DART and left OBS on **Recital Direct Frame Trial**. Verified the live picture, both direct video and audio connections, 1080p30 settings, one camera reader and 4K photo capture armed. Both OBS outputs were idle. Cleared 44 off-air rehearsal segments (6.12 GiB) to get the archive above its storage reserve. The fast path is enabled in the current OBS process through the trial launcher.

Compared three paths in actual OBS 33.0.3. The uncompressed Media Source trial showed movement in 0.98–1.07 s versus 1.56–1.96 s in its same-session control. The native OBS input showed six moves in 0.39–0.50 s versus 1.27–1.37 s with the installed feed. The native trial fed decoded frames directly to OBS, while one RTSP reader saved the 4K60 camera original.

The native input showed all six moves in 0.394–0.409 s during a 100-second private rehearsal, about 71% faster than the same-session installed feed. The separate stream and recording files both measured 1920×1080 at 30 fps. OBS encoded 3,007 frames with zero skips and zero render misses. BroadcastBuddy built a 7,173-frame 3840×2160 60 fps flip book and the exported JPEG matched the decoded original frame exactly. The experiment used a temporary scene, a separate native input module, and a scoped trial companion build. Restored and verified the original companion hash, three Sunday scenes, both show destinations and folders, and one active wired camera reader. Evidence and the staged trial are under `2026-12-10-direct-obs` in bulk storage.

## 2026-12-10 — Tail 2 NDI rehearsal on DART

Verified that the Tail 2 NDI license is active and that DistroAV received the 3840×2160 source. OBS connected to the camera over Wi-Fi. In the first run, three clear moves appeared in OBS after 788–1,065 ms. Later moves stalled, and the Low latency setting produced a black OBS recording. Normal latency with hardware acceleration recovered the picture and recorded a 22.30-second 1080p30 OBS clip, but three clean moves took 1,163–1,650 ms and a later move registered no picture change. OBS reported zero render misses, so the render counter alone did not detect the stalled input.

During the second test, the separate NDI recorder saved a 1,208-frame 3840×2160 60 fps clip and FFmpeg exported a 3840×2160 JPEG. The capture measured about 116 GB/hour over the 20.13-second sample. This did not create a BroadcastBuddy flip book. Restored the wired RTSP feed, verified both Sunday profiles and the original three scenes, and confirmed one reader and the photo capture indicator armed. Removed 18.58 GiB of off-air rehearsal segments outside all recording and flip-book windows. Evidence is under `2026-12-10-ndi` in bulk storage.

## 2026-12-10 — Tail 2 firmware and direct UVC on DART

Updated the Tail 2 from 7.2.13.1 to 7.2.14.1 with OBSBOT Center and the inserted microSD. Verified version and ready state after reconnect. The 4K60 HEVC camera feed remained at 121 Mbps. Wired RTSP reached the OBS preview in 1,261–1,380 ms on six zoom commands after the update, compared with 1,557–1,598 ms during the earlier rehearsal.

Direct UVC in OBS tested 1080p60 MJPEG with Auto buffering (411–413 ms) and Disabled (313–427 ms), 1080p60 H.264 with Disabled (602–606 ms), 720p30 NV12 (315–408 ms), and 720p30 YUY2 (501–505 ms). Zero OBS render misses in these samples. At USB 2, the driver offered a maximum of 4K30 and only 15 fps for uncompressed 1080p. UVC turned off the camera RTSP output used by the 4K60 flip-book feed. HDMI needs a connected capture device. Data and captures are in `2026-12-10-firmware/install-session`.

Restored the camera's original USB network mode using the same mode command as OBSBOT Start and reinstated `192.168.88.20/24` on DART's dedicated camera adapter after DHCP failed. The Recital collection has its original three scenes, both destinations and recording folders are verified, and OBS again shows a changing picture from one wired RTSP reader. Removed 28.8 GiB of off-air rehearsal segments whose times fell outside all recording and flip-book windows.

The final private rehearsal used the restored wired feed and new firmware. OBS streamed to a local receiver and recorded at 1080p30 for 100 seconds, with 3,014 encoded frames, zero frame skips, and zero render misses. The 7,283-frame 3840×2160 60 fps flip book produced a JPEG that matched the decoded original frame byte-for-byte. Restored Sunday’s destination and recording folder, verified both profiles, and left OBS idle on Recital with one active wired camera reader. Evidence is in `install-session/wired-post-update-rehearsal-kzKoG3.log`.

## 2026-12-10 — Sunday video rehearsal with OBSBOT Live View

DART streamed privately to a local receiver and recorded for 100 seconds at 1080p30. OBS encoded 3,003 frames with zero encoder skips and zero render misses. On six identical zoom commands, OBS showed first motion in 1,557–1,598 ms. OBSBOT Live View showed four moves in 346–425 ms. The first two browser measurements were 1,482 and 2,224 ms, with browser screenshot requests taking up to 811 ms. The temporary in-OBS framing preview had frozen during the earlier private rehearsal and was removed.

The 7,234-frame flip book was ready at 15:54:59 ET, about 2 minutes 34 seconds after recording stopped. Verified the original at 3840×2160 and 60 fps and matched the exported JPEG byte-for-byte to a frame decoded from that original.

Restored the original Sunday Cloudflare destination and morning recording folder. OBS is idle on Recital with one wired Tail 2 reader and a changing picture. DART still reports a USB 2 connection and firmware 7.2.13.1. The firmware update needs a microSD card. USB 3 and direct UVC/HDMI capture still need an onsite hardware check. Evidence is in `browser-private-3QmDCc` and `durable-rehearsal-vDorOb.log` in the firmware evidence folder.

## 2026-12-10 — Simultaneous delay and USB checks on DART

Across six identical zoom moves sampled concurrently, the actual OBSBOT Live View browser showed first motion in 339–381 ms. The Sunday OBS program showed the same moves in 1,553–1,643 ms. OBS rendered 780 frames with zero misses. A temporary OBS Browser Source using the Tail 2 framing stream showed first motion in 486–500 ms on four repeats. The 4K capture stayed live with one RTSP reader and OBS rendered 518 frames with zero misses. Removed the temporary source and restored Recital. Evidence is in `browser-obs-xPFsrY` and `obs-fast-framing-7Tr4qM` in the firmware evidence folder.

Windows identified the attached Tail 2 on root port 1 of the AMD USB 3.10 controller. Its USB hub reports High Speed operation and SuperSpeed capability. A known USB 3 data cable is needed to test the higher negotiated speed. Card state is still No SD Card with zero capacity. Firmware 7.2.14.1 is staged and the camera remains on 7.2.13.1. HDMI capture and UVC with an independently verified rollback are still open.

In the hardware-decoder A/B/A, OBS CPU was 3.13% and 2.90% with software decoding and 1.35% with hardware decoding. Hardware's measured onset was 1.35 s. Software was 1.55/1.86 s at initial measurement and 1.26 s when returned to the original setting. There was no repeatable latency benefit and no missed OBS render frames in these trials. Restored the original decoder. The Wi-Fi A/B had one inconclusive move and one at 2.21 s, versus 1.35–1.37 s on the wired USB route. Restored the wired camera address and verified the clean three-scene collection and distinct show profiles. The H.264 camera encoding trial at the same 4K60 and 121 Mbps was 1.73–2.11 s versus 1.55–1.64 s with HEVC. Restored HEVC. Verified one RTSP reader, live changing OBS images and zero render misses after restoration.

## 2026-12-10 — Firmware preflight, delay comparisons, and Invert Y

DART has the direct **Invert Y (left-stick tilt)** checkbox in BroadcastBuddy on commit `f321002`. The installed dock toggled the value, persisted across reload, rejected non-boolean and unauthenticated requests, and restored the original off setting. The toggle uses the existing single-camera tilt preference and pushes changes to the companion store. Browser layout passed at 390 px. A new physical left-stick motion check is still open. The package build and renderer typecheck passed. Main typecheck retains the three baseline WebSocket TS2322 errors.

OBSBOT's official 7.2.14.1 file is staged on DART and matches SHA-256 `ab88c568f348c782ac9383e0c15e953a379c521ccdf3c08e0690f95fc0ff78d3`. Camera remained on 7.2.13.1 with 99% battery and external power attached. The authenticated camera settings screen and live WebSocket report no microSD card and zero storage. OBSBOT requires a microSD card for firmware installation, so the flash has not started. Daniel confirmed the mic is physically disconnected and asked to exclude it from this test.

Off-air DART tests at 4K60 121 Mbps showed first zoom motion in 1.55–1.75 seconds. At 1080p60 the same moves were 1.54–1.64 seconds. At 4K60 64 Mbps they were 1.55–1.84 seconds. Both changes were within the measurement spread. Restored the working 4K60 H.265 121 Mbps RTSP capture and kept one OBS relay. Closed the OBSBOT Center preview. No Windows UVC or HDMI capture device appeared in DART's current USB network mode.

The Tail 2 web preview separately delivered the same first zoom moves in 0.40–0.49 seconds through its own video socket and a low-delay decoder, while the normal OBS capture remained running. That was a framing-preview measurement, separate from the OBS program. Preview high-quality use needs its own passthrough and capture verification.

## 2026-12-10 — Sunday collection, unified dock, and delay

DART OBS 33.0.3 has the **7 Attitudes Variety Show** collection. Scenes are **11:00 AM — Starting Soon**, **2:30 PM — Starting Soon**, and the shared **Recital** camera. Both actual OBS opener captures animate and display their respective show times and TASS. The two verified Cloudflare destinations are distinct and the profiles retain separate recording folders. Recital has one locked Tail 2 AV source on track 1. The original DanceRecitalBB collection is available separately.

Installed the combined native dock after a graceful off-air restart. OBS registered BroadcastBuddy, and its installed assets served Camera & photos, the Logitech F310 guide, and Show controls. Removed the old BB browser dock and preserved 3rds. The on-screen Windows Docks menu would not expose the native dock to the remote UI automation, so visual checks use the packaged dock renderer. The combined change is on main at `8c8444d`. The physical F310 worked after disabling MODE, which had remapped the left stick to the D-pad. Disconnected the inactive legacy direct RTSP source after finding it and FFmpeg reading the same camera. The camera preview became smoother, and the new startup guard checks for competing OBS readers.

The actual Sunday collection streamed privately and recorded for 25 seconds using its animated opener and Recital. Both outputs were H.264 1080p30 with AAC. The stream encoded 755 frames with zero skips or reconnects, and the cumulative render-miss counter stayed at 10. The 2,708-frame 4K60 flip book exported a JPEG that matched the source exactly. Restored the original event destination. Both recordings had digital silence on the camera mic track. The external mic still needs a spoken and clap check.

The current preview showed first zoom motion 1.35–1.46 seconds after the command. The camera acknowledged in 6–19 ms and separately reported the first lens change about 0.2–0.3 seconds after the command. Direct RTSP and 100 ms VLC caching did not improve the steady comparison. RTP over UDP got picture changes through sooner and produced hundreds of HEVC decode and packet errors, so the stable RTSP/TCP path was restored. After camera recovery, a fresh OBS A/B measured 1.553 and 2.034 seconds to first zoom motion on the installed feed, versus 1.544 and 2.019 seconds with H.264 encoder buffering removed. That difference is below the about 95 ms screenshot interval. Restored the verified stable feed.

At 15:07 ET Daniel accidentally powered down the Tail 2 while trying to update firmware. USB networking and the BroadcastBuddy 4K feed recovered independently around 15:10. The camera reported firmware 7.2.13.1 and a ready state. OBSBOT's download page lists 7.2.14.1. DART did not enumerate Tail 2 as a UVC webcam in RTSP mode. A physical HDMI capture device or an authorized, reversible camera-mode test is still needed to compare those paths.

Reclaimed 68.58 GiB from 517 confirmed off-air rehearsal segments, preserving segments overlapping recordings and flip books. DART had 92.46 GiB at cleanup. Confirm show storage capacity and the actual mic signal before going live. The revised [one-page operator guide](/mnt/sata/bulk/BroadcastBuddy/2026-12-13-operator-guide/7-Attitudes-Variety-Show-Operator-Guide-Show-Scenes.pdf) was delivered to the current PA as PA-20261210-28.

## 2026-12-10 — Xbox controller guide in the OBS dock

Added a collapsible single-camera guide beside the PTZ controls in commit `f8e9082`. The guide shows pan and tilt, zoom direction, Auto tracking, presets 1–4, and the tilt inversion setting. Verified the packaged dock with keyboard and mouse at 300, 390, and 1440 pixels. The new control has a visible focus ring and the dock does not overflow horizontally. The whole-dock audit still flags existing focus, contrast, and font-family checks. Reviewed the [guide screenshot](/mnt/sata/bulk/BroadcastBuddy/2026-12-10-controller-guide/xbox-controller-guide.png) against Tower examples D-2 and L-105 and shared it to Shots.

The Windows package hash was verified on DART. Replacing the loaded OBS companion and verifying the guide in DART's native dock require the pending restart approval. DART's regular OBS remained open during the local test.

## 2026-12-10 — Sunday recital on DART

The 11:00 a.m. and 2:30 p.m. profiles have their verified event destinations. The Recital scene and animated Starting Soon scene are saved in DanceRecitalBB. The Sunday audio route is the external mic connected to Tail 2 MIC IN. The camera sent 4K60 video and a 48 kHz AAC track over USB networking. The direct OBS test recorded 1080p30 and AAC. Both the camera feed and the recording measured silence, so the external mic and lip sync need a spoken or clap check.

The OBS 33.0.3 crash stack named the PTZ scene's Source Record filter when it started its own NVENC output. Disabled the filter in DanceRecitalBB and restored the morning recording directory. The Windows desktop shell successfully started the companion during a separate launch test. Installed the new companion with optional camera audio, backed up the previous ASAR, and verified the relay emitted 1080p30 plus AAC and a parallel 4K60 archive from the live camera. OBS was closed after the crash. The next integrated rehearsal must verify the dock, gamepad, private stream, recording, latency, and a new 4K photo export.

DART has 99.29 GiB free after removing 81 off-air camera preview segments from the Dec 10 rehearsal, reclaiming 11.6 GiB. The OBS log showed neither output ran during that preview, and the cleanup retained the segment inventory. The sampled 4K camera feed uses 51.5 GiB per hour, and the configured OBS recording adds about 8.5 GiB per hour. The flip book also needs room for an assembled 4K master and browse copy. Camera segments start accumulating when the relay starts, including before OBS recording.

Updated Evan's one-page [Sunday operator guide](/mnt/sata/bulk/BroadcastBuddy/2026-12-13-operator-guide/7-Attitudes-Variety-Show-Operator-Guide-Sunday.pdf) with the profile names, Starting Soon scene, and Tail 2 MIC IN check. PA verified receipt as PA-20261210-11.

Live DART loopback A/B tests received the same camera frames in both arms. Replacing the MPEG-TS mux defaults saved no packet-delivery time. Using a smaller stream probe with OBS-style no-buffer ingest let the decoder start four seconds earlier but left steady decode latency at 567 ms. CUDA receive decoding did not reduce that latency in the same test. The standalone FFmpeg decoder's low-delay flag reduced median packet-to-frame time to 72 ms, but OBS 33.0.3 supplies the Media Source FFmpeg Options to the demuxer and opens the codec separately. OBS on-screen latency still needs its own measurement.

The direct camera monitor and separate archive reader produced HEVC errors concurrently on DART, including 33 missing archive packets in the buffered test. Keep the single camera reader. With a single reader sending parallel test outputs, the MPEG-2 local preview decoded the same camera frames 492 ms earlier at the median across 343 matched frames. This test used the DART camera, CUDA scaling, and loopback playback with OBS-style input options. Test that candidate in actual OBS for picture, mic timing, CPU, and live output stability before changing the Sunday relay.

The installed OBS 33.0.3 Media Source rendered a 7 Attitudes rehearsal clip in a private harness. Independent runs measured a 641 ms median from loopback packet to rendered cue with H.264 and 547 ms with MPEG-2 over five matching cues. Both runs had zero render misses and decoded the clip's AAC audio. The live Tail 2 candidate relay also produced 1080p30 with AAC and a 600-frame, ten-second 4K60 archive. Verified the staged MPEG-2 comparison ASAR by SHA-256 on DART. H.264 remains installed for the next regular OBS launch. The comparison needs the real recital profile, output stats, and a physical mic check before choosing a show build.

At 11:49 ET the regular OBS frontend was closed and a fresh five-second read of the Tail 2 audio track again measured digital silence. The decision to reopen OBS on DART is pending. The integrated run must still verify the dock, gamepad, private stream and recording, and a fresh 4K export. A spoken or clap check and show capacity on the storage connected at the station are separate acceptance checks.

Reopened DART OBS 33.0.3 from the normal Windows desktop at 11:51 ET. The BroadcastBuddy dock returned and the Xbox controller connected over XInput. Recital now uses the single BroadcastBuddy AV relay. The private stream encoded 764 frames with zero skips, render misses, or reconnects. A local MKV and the private stream each contained H.264 1080p30 with AAC. Verified the original live ingest settings were restored. The 1,111-frame flip book produced an exact matching 4K JPEG. The full recording and private stream measured -91 dB peak on the camera audio track and still need a live spoken mic check.

Reduced the Recital Media Source probe and UDP FIFO settings. The first visible zoom motion reached OBS in 1.53 seconds after the command, down from 3.35 seconds in the first rehearsal measurement. Framing returned to the original 1.0× ratio after the test. DART was left with the morning Recital profile open and both outputs inactive.

## 2026-12-08 — DART 15-minute rehearsal

The 1080p30 rehearsal streamed 27,000 frames with zero skips, render misses, or reconnects. Live host CPU averaged 21.3% and the Tail 2 reader averaged 1.73%. The 54,735-frame book was ready in 18 minutes after Stop Recording and exported a matching 4K JPEG. DART’s isolated OBS slot was released to the CompSync Sol High session. [Report](/mnt/sata/bulk/BroadcastBuddy/2026-12-08-100009-dart-soak/REPORT.md).

## 2026-12-08 — Tail 2 efficiency

The isolated DART NVENC rehearsal lowered live host CPU from 80% to 22% with CUDA decoding and scaling. The 1080p30 stream and recording passed, the 4K60 archive packet digest matched the software reference, and the flip book exported a matching 4K JPEG. CUDA decoding and scaling with x264 used 83% less process CPU on the saved clip. Tested camera and stream recovery, both software fallbacks, and flip-book generation while streaming and starting another recording. [Efficiency results](docs/plans/2026-12-08-tail-2-efficiency.md).

## 2026-12-08 — DART NVENC rehearsal

The isolated OBS profile used Full's NVENC settings at 7.5 Mbps for streaming and 20.1 Mbps for recording. The first pass confirmed Full rescales the stream to 720p. With the stream rescale filter disabled in the rehearsal copy, both outputs measured 1080p30 with test audio and zero skipped frames. DART averaged 80% CPU and 75% NVENC use while live. The 2,833-frame flip book completed about 96 seconds after Stop Recording and exported a matching 4K frame. The regular Full profile remains configured for 720p streaming.

## 2026-12-08 — DART rehearsal

DART’s isolated OBS rehearsal verified the one-camera Xbox mapping with simulated XInput, live Tail 2 4K60 over USB, a private 1080p30 stream and recording, and a matching 4K export from a 1,049-frame flip book. OBS kept recording during deliberate stream and camera interruptions. The show profile retains its existing build. [Rehearsal results](docs/plans/2026-12-08-single-camera-rehearsal.md).

## 2026-12-07 — Native OBS plugin

Installed the Windows add-on in DART’s regular OBS 32.2.1. The installed build displayed live 4K status, made a 608-frame flip book from saved Tail 2 footage, and exported a matching 3840×2160 JPEG. OBS returned to Full / Elvis26. Live Tail 2 and gamepad movement await rehearsal. [Acceptance notes](docs/plans/2026-12-07-obs-plugin.md).

## 2026-12-07 — Tail 2 capture and photo flip book

Ported the CompSync 4K60 capture and 1080p30 OBS feed. Local OBS recordings produced flip books, the dock showed live 4K writes, and the Electron photo export matched direct 4K extraction. Windows Tail 2 and show audio await rehearsal. See [implementation plan](docs/plans/2026-12-07-tail-2-capture.md).

## 2026-12-01 — Tail 2 field test

Event and date await confirmation. The field test pairs one Tail 2 and an Xbox controller with a 1080p30 OBS show recording and a photo flip book made from the clean 4K60 feed.

- On Oct 29 DART recalled 5.8× and 9.4× presets and recorded in OBS. The Oct 30 DART log registered the physical Xbox controller through XInput. Single-camera trigger zoom and Home are on BB main. The pad’s **Record shot** action saves a camera movement. OBS controls the show recording.
- On Nov 4 a single RTSP reader over USB networking captured 6,209 frames in 103.5 seconds on DART. That take produced 206 native 4K photos. A separate replay produced 5,398 frames in both the 4K original and its 1080p60 browse copy. CompSync has the recorder on `fix/ptz-camera-commands` and the media app has the frame picker. [Station capture measurements](https://github.com/danman60/compportalelectronapp/blob/bd97c904c9eb0485b240522b721ffd0664bc198b/docs/plans/2026-11-04-station-capture.md#decisions-owner-words--measurements-2026-11-04-on-dart) · [Flip-book test](https://github.com/danman60/compportalelectronapp/blob/bd97c904c9eb0485b240522b721ffd0664bc198b/CURRENT_WORK.md#L421-L429)
- The outstanding BB work is to associate a show recording with that capture and save the exact frame selected in the picker. The rehearsal needs a physical pad with OBS in front, a playable recording with show audio, and a matching 3840×2160 JPEG. Allow about 56 GB per recorded hour for the incoming 4K alone, plus space for the saved copies. Current DART installation and the combined run await rehearsal.

## Session 2026-10-29 — weekend prep (show Oct 31 / Nov 1)
Asks: voice-to-preset tested beforehand; alerts when OBS/recording/OBSBOT stops; an OBS dock instead of app-switching.

**Branch:** back on `main`. `shared-ptz` (5a49408, unpushed) is UNBUILDABLE: its @compsync/camera Oct source
(/mnt/data/projects-relocated/obsbot-control) is gone; only the Jun 21 package survives (restored from the
2026-09-01 repo-backup bundle into that path). Don't deploy shared-ptz.

**Shipped (pushed):**
- `423ba5f` voice: grammar NEVER compiled on real SAPI once any shot existed (sweep phrase → "'' rule reference
  not defined") — sweep dropped from voice; slots 1-8 always speakable; "preset N" works. Real-SAPI test
  `voice-helper/test/voicetest.ps1` on FIRMAMENT: 12/12, conf ≥ 0.98, junk rejected.
- `712e0a0` showMonitor alerts (OBS not responding, rec stopped/stalled, stream dropped, cam 1/2 not responding;
  OS notification) + OBS dock `http://127.0.0.1:19080/dock`. Spec `tests/zz-show-monitor-dock.spec.ts` 5/5.

- `098c828` real-OBS spec `tests/zz-show-monitor-real-obs.spec.ts` (opt-in, throwaway OBS only): 3/3 vs OBS 30.0.2
  ws 5.3.4. Freezing OBS 6 s → "OBS NOT RESPONDING" in 6 s; the freeze also tripped OBS's 5 s NVENC encoder timeout
  ("An encoder error occurred while recording") → recording dies; BB flagged it (STALLED / STOPPED).

**Elvis & Co 2026 lower thirds:** session `mvtihmlqxn2loa` "Elvis & Co 2026 — Lower Thirds", 26 triggers (12
Competitor, 14 Performer), title = name, subtitle = each elvisandco.ca artist page's "From" field verbatim (uppercased);
Sound of Sting / The Tonettes / The Casino Brothers have no "From" → blank subtitle. Animation sparkle 0.8 s, client
logo = site logo. Staged `D:\Shared\bb-deploy-2026-10-29\sessions\mvtihmlqxn2loa.json` → copy into
`%APPDATA%\broadcast-buddy\sessions\` on the show machine, then Load in BB. Not on site pages: 2025 winners.

**Deploy:** canonical `--dir` build staged `D:\Shared\bb-deploy-2026-10-29` (app.asar 39,387,263 + unpacked +
voice-helper). DART = SHOW MACHINE (owner 2026-10-29 09:28 ET). DEPLOYED 09:29 ET: asar 39,387,263 + unpacked 338/338 + resources\voice-helper + Elvis session; old build kept as app.asar(.unpacked).bak-0704. DART config cameraHost=192.168.2.91 (old venue IP) — OBSBOT on office LAN is 192.168.0.19 (DART reaches it). DART config cameraHost now 192.168.0.19 for office test (backup config.json.pre-office-test-20261029 has 192.168.2.91) — set venue IP on site.
**DART real-path test 2026-10-29 ~09:50 ET (BB + OBS 32.2.1 launched via PsExec):** dock presets moved OBSBOT (1→5.8x, 3→9.4x); BB recorded on DART OBS; OBS-side StopRecord → RECORDING STOPPED alert, ack clears. VOICE E2E: DART speaker → laptop mic → SAPI → BB → camera, "preset 5/3/1" all recalled (conf 0.67/0.75/0.95).
**Voice mic FIXED 2026-10-29 ~13:20 ET (2c83354, deployed to DART):** owner: "test on built in mic" + "fix the picker". Picker now opens the chosen device (helper MicStream, winmm → SAPI stream; stores device LABEL). DART: picker = "Microphone Array (Realtek(R) Audio)" AND Windows default = same mic. Tested: helper standalone 14/15 w/ Windows default on silent Elgato mix; full BB e2e 4/4 → camera moved. New alert VOICE MIC SILENT (sample peak < -60 dBFS) raised in dock on a silent mic — verified on DART. OBS inputs all use fixed device ids → Windows default change doesn't affect show audio. Old build kept as resources\*.bak-1029a. BB running on DART with --remote-debugging-port=9229 (localhost) + --disable-gpu.
**10-and-10 picks DEPLOYED to DART 2026-10-29 ~13:45 ET (bf6a1ea):** see docs/ten-and-ten-2026-10-29.md. Firmer floor for wide/track/zoom (0.8); no rec-stopped alarm on BB's own stop; dock moving note + NEXT performer; BB-restarted-after-crash alert. All verified on DART real OBS/camera/mic. Old builds: resources\*.bak-1029b (2c83354), *.bak-1029a (morning), *.bak-0704. Camera AI tracking set back to "none" after voice "track" test. Test recordings (4 short clips) left in DART's OBS output folder.
**RUNNING BACKGROUND RUNS (launched 2026-10-29 13:55 ET, after-show backlog; all new behaviour OFF by default behind settings; DART untouched):**
| window | branch / worktree | builds | report file |
|---|---|---|---|
| `astra-bb-ops-wf` (Codex gpt-6-astra) | `wf/operator-features` · ~/projects/BroadcastBuddy-wf-ops | camera UNDO (`cameraUndoEnabled`), dock crash-resume (`dockRecoveryPrompt`), live voice mic meter (`voiceMeterEnabled`; helper C# built on FIRMAMENT in D:\Shared\voice-helper-build-wf) | docs/wf-wf-operator-features-REPORT.md |
| `astra-bb-clean-wf` (Codex) | `wf/streamlines` · ~/projects/BroadcastBuddy-wf-clean | 6 behaviour-preserving cleanups (auto-hide fold, next/prev fold, isAlive casts, ipc.ts split, overlay HTML split = ALREADY DONE on main as overlaySource.ts, dock HTML as static asset); full suite before/after | docs/wf-wf-streamlines-REPORT.md |
| `fable-broadcastbuddy` (Claude Fable 5.1) | `fable/readiness-panel` · ~/projects/BroadcastBuddy-fable | self-ticking pre-show readiness view, `readinessView: off/panel/dock` | docs/wf-fable-readiness-panel-REPORT.md |
Briefs: /tmp/brief-ops.md, /tmp/brief-clean.md, /tmp/brief-fable.md. Logs: /tmp/astra-bb-*-wf-*.log, status /tmp/astra-bb-*-wf.status.

**Review + merge steps when they end (fresh session):**
1. Done? `tmux list-windows -t claude | grep -E "bb-|broadcastbuddy"` (astra windows close themselves; log ends "RUN ENDED"). Fable: read its pane, then `/exit` it.
2. Per branch: `git fetch origin && git log --oneline main..origin/<branch>`; read its REPORT.md; `git diff main...origin/<branch> --stat`.
3. Verify yourself in its worktree: `npx tsc --noEmit -p tsconfig.node.json` (3 pre-existing errors only) + `-p tsconfig.web.json` (0); `npx electron-vite build`; run its specs with `flock /tmp/bb-electron-test.lock xvfb-run -a npx playwright test <spec> --workers=1`. wf/streamlines: full suite, compare failing titles to its baseline list (main 2026-10-29: 438 pass / 17 pre-existing fails). Read its screenshots.
4. Defaults must be OFF: grep the new keys in src/main/services/settings.ts.
5. Merge order: streamlines first (biggest moves: ipc split), then rebase operator-features + readiness onto it and re-run their specs. `git merge --no-ff` into main, push main. NO merge/deploy before the show ends (Nov 1) unless owner says so — DART is the show machine.
6. Voice meter helper exe: only take it if it compiled + smoke-tested; DART deploy after show via FIRMAMENT `--dir` build + asar swap (memory project_dart_asar_swap).
7. Cleanup: `git worktree remove ../BroadcastBuddy-<wf-ops|wf-clean|fable>` after merge.

**(was) SHOW RISK — voice mic:** helper uses only the Windows default input; DART default = Elgato "Personal Mix" (silent unless Wave Link app runs; it wasn't). BB Voice-panel mic picker is a no-op. Restored his defaults (Personal Mix, speakers 12%). BB + OBS left running on DART (BB voice bound to Realtek mic until restart). On DART: stop BB, swap asar +
app.asar.unpacked, replace `resources\voice-helper`, operator relaunch. Then OBS → View → Docks → Custom Browser
Docks → `http://127.0.0.1:19080/dock`. Enable Voice in Settings (voiceEnabled default false).

**Full suite 2026-10-29 07:22:** 438 pass / 17 fail — all 17 fail identically on pre-change 4e85ea5 (pre-existing: app header/Tools menu, cc-relay, overlay counter/feature, ui-screens, resilience-ui, chat state).

**Not tested:** real mic + real Tail 2 on DART; dock inside OBS's CEF (beep needs one click in dock to unlock audio).

---

## Last Session Summary (2026-07-04)
Big PTZ session: merged ui-redesign → main (branch deleted), slowed Xbox sticks,
added joystick calibration UI + configurable slow-move deck action, then built the
full 5-and-5 (docs/five-and-five-2026-07-04.md) — all 10 items. Deployed to DART
via first-ever asar swap (canonical FIRMAMENT --dir build). Deck plugin files copied
to DART. CSController APK staged for tablet (HTTP + Drive) — adb network debugging
off on the Fire, so install pending operator action.

## What Changed (all on main, PUSHED)
- `60d81dc` — Xbox stick max gimbal velocity 178 → 30 (jerky fix)
- `45fca20` — Settings > Camera > "Xbox Controller" calibration group (max speed/
  deadzone/expo, live-applied); deck "Slow Move (P to P)" action w/ per-key
  from/to/seconds/waypoints PI (pi/camera-move.html); wsHub cameraSweep waypoints
- `9ca5b85` — 5-and-5 buildout:
  - PANIC STOP: wsHub `cameraStop` + deck key; sweeps abortable (moveGeneration)
  - PTZ activity in WS state (`camera:{activeCam,recording,replayingMoveId,sweepRunning}`);
    deck REC face live, Select Cam active highlight
  - Trigger-attached camera moves (sweep/replay) — TriggerEditor UI, fire-time only
  - Xbox haptics: rumble preset/AI-latch, double-pulse record
  - Preset thumbnails (UVC snapshot on save, settings cameraPresetThumbs) +
    grey-out slots not stored on camera (cameraGetPresetIds)
  - cancelReplay now stops commanded cameras (was: stranded gimbal panning)
  - Dead settings removed (cameraBreathing, cameraTrackingSpeed)
  - shared/cameraMoves.ts constants (+ deck moveDefaults.ts mirror)
  - On-screen joystick obeys cameraStickMaxSpeed (GIMBAL_SCALE 178 deleted)

## Deploy State
- DART: app.asar SWAPPED (39,367,687 / 2026-07-04 16:52; old kept as .bak).
  **BB is STOPPED on DART — operator must relaunch from desktop.**
  Deck plugin bin/manifest/pi copied — **operator must restart Stream Deck app.**
- Tablet (kftrwi-1, 100.72.217.68): CSController-2026-07-04.apk on Drive APKs folder
  + served at http://100.122.177.91:8899/CSController.apk (SpyBalloon, session-temp).
  adb watcher runs; needs "ADB over network" ON, or install via Silk from URL.

## Hardware-Untested (verify at next camera session)
Haptics, STOP under a live glide, preset thumbs/grey-out, trigger moves, waypoint
glide pacing, deck REC/active faces, new stick calibration feel.

## Build Status
PASSING — app tsc + electron-vite + deck rollup all green at 9ca5b85.

---

# Previous Session (2026-07-02/03)

## Known Bugs & Issues
- None open in the camera popup. Two layout bugs found + fixed during test:
  ▶ button clipped (pad row overflow → fixed pad column 232dp); ZOOM label wrap/clip
  (Compose Dialog platform-width cap → `usePlatformDefaultWidth=false` + 680dp).

## Incomplete Work
- **`kftrwi` (Fire tablet, Tailscale 100.83.15.43) not updated to 0.2.0** — went offline
  mid-session ("last seen 5m ago"). Still has the earlier CAM build (labeled 0.1.2).
- BB `c164204` not pushed (gate — see above).

## Tests
- Last test: 2026-07-02 ~16:00 EDT, manual E2E on Android emulator (pixel-phone AVD) against
  a headless BB host (xvfb electron-vite preview, `ELECTRON_DISABLE_SANDBOX=1`). Result:
  7 command types received by host with correct payloads (cameraPreset {id}, cameraNudge
  up/left/right stop:false→true, cameraZoom in stop:false→true, cameraAuto). All 4 pan
  dirs + presets + AUTO fire. PASS.
- **Untested: actual camera motion** — no physical Tail 2 reachable this session. The relay
  path (`cameraDirector` → `Director` → HTTP) is the same one the in-app Camera panel uses,
  so it's the proven path; only live gimbal response unverified.

## Next Steps (priority order)
1. **When `kftrwi` (100.83.15.43) is back online:** `adb connect 100.83.15.43:5555` then
   `adb install -r -g <APK>`; verify `versionName=0.2.0-obsbot-cam`. (kftrwi-1 100.72.217.68
   already on 0.2.0.)
2. **Push BB `c164204`** once the user lifts the ui-redesign push-gate.
3. **Live camera test** — with a reachable Tail 2 set `cameraHost`, drive the tablet popup,
   confirm real pan/zoom/preset motion.
4. INBOX has an unprocessed RemotionVideo request (sync `events.jsonl` fire-log to cloud,
   `events.ts:69`) — separate task, still open.

## Gotchas for Next Session
- **Both Fire tablets are `KFTRWI` (model "trona").** `kftrwi`=100.83.15.43,
  `kftrwi-1`=100.72.217.68. USB serial `G001KT0620950FD6` = kftrwi-1. adb tcpip resets on
  reboot → re-plug USB + `adb tcpip 5555` to restore wireless.
- **Tablet↔BB WS channel:** `wsHub.ts` port 19081, `{type:'command', action, data}`.
  Emulator reaches host at `10.0.2.2`; discovery UDP broadcast does NOT cross emulator NAT,
  so use the ConnectionScreen manual IP form (Server IP + WS port) to connect.
- **Compose Dialog width caps** at platform default unless `usePlatformDefaultWidth=false`.
- Headless BB host on Linux needs `ELECTRON_DISABLE_SANDBOX=1` (chrome-sandbox SUID) and
  xvfb; emulator needs `-no-window` + `QT_QPA_PLATFORM=offscreen`; never `pkill -f emulator`
  inside the launch command (kills its own parent shell).

## Files Touched This Session
- BB: `src/main/services/wsHub.ts` (committed c164204)
- CSController: `app/src/main/java/com/compsync/controller/ui/DisplayScreen.kt`,
  `app/src/main/java/com/compsync/controller/network/WsController.kt`,
  `app/build.gradle.kts` (committed 6f7d3d8, pushed)

## Arrival brief — 2026-10-29 08:23 ET — broadcast-buddy
- DONE: real-OBS alert test 3/3, Elvis lower-third session (26 names) loaded and staged, 5 mockups sent to Telegram.
- IN PROGRESS: nothing.
- NEEDS YOU: which machine runs BB this weekend (DART is backup). The question is in DECISIONS.md.

## Arrival brief — 2026-10-29 08:37 ET — broadcast-buddy
- DONE: Tested BB against the real OBS (3/3) and loaded the 26 Elvis lower thirds. Sent 5 mockups. Now tested the real OBSBOT camera: 3/3 pass.
- IN PROGRESS: nothing.
- NEEDS YOU: 1. Which machine runs BB this weekend? DART is the backup.

## Arrival brief — 2026-10-29 09:29 ET — broadcast-buddy
- DONE: Noted DART as the show machine. The new BB build (dock, alerts, voice fix) and the Elvis lower-thirds session are installed on it. The old July 4 build is kept as a backup.
- IN PROGRESS: nothing.
- NEEDS YOU: 1. Open BB on DART from the desktop. I can't launch it over SSH. 2. Confirm the camera address at the venue.

## Arrival brief — 2026-10-29 13:19 ET — broadcast-buddy
- DONE: Picker fixed and installed on DART. Voice works on the built-in mic, and a dead mic now raises an alert in the dock.
- IN PROGRESS: Collecting the 10-and-10 ideas from the code. Ideas are ready within minutes; then I pick and build.
- NEEDS YOU: nothing

## Arrival brief — 2026-10-29 13:56 ET — broadcast-buddy
- DONE: Mic picker, dead-mic alert and 7 show-safety fixes are installed and tested on DART.
- IN PROGRESS: Three background runs started. Each finishes with a written report; I'll check them as they complete.
- NEEDS YOU: nothing

## Arrival brief — 2026-10-29 14:41 ET
- DONE: Recorded the three running jobs and the steps to review and merge them when they finish. Everything of mine is committed and pushed.
- IN PROGRESS: Three after-show builds are running. The readiness view has a first version pushed; the other two have nothing committed yet. Each ends with a written report.
- NEEDS YOU: 1. Merge the three after-show branches before or after the Nov 1 show? It's in DECISIONS.md.

## Arrival brief — 2026-10-30 13:36 ET — broadcastbuddy-tablet
- DONE: Nothing has been fixed since your last message. I found where the Tail Air connection breaks in BB's code.
- IN PROGRESS: Nothing is running.
- NEEDS YOU: 1. The Tail Air's IP address. 2. Whether the tablet picture came back after you switched it to AVC.

## 2026-10-30 field fix (DART on phone hotspot "StreamStage", 10.130.53.x) — tap + picture WORKING 14:34 ET
- Tail 2 now 10.130.53.164 in BB (Find Camera). Tablet 10.130.53.63, AVC. DART 10.130.53.211.
- DART firewall: hotspot = Public profile (firewall on) → added inbound allow rules "BroadcastBuddy Wifi Display" + "BroadcastBuddy App".
- PROVEN tablet bug: CSController AVC decoder has no SPS/IDR gate → black on any mid-stream join. Workaround = hold video + restart cast on tablet connect. Fix (APK) awaiting owner go.
- 219478f (pushed, NOT on DART): relaunch shows main window (second-instance focused a hidden panel window).

## Arrival brief — 2026-10-30 15:14 ET — broadcastbuddy-tablet
- DONE: Swapped the new build onto DART; it matches the staged build byte for byte. It adds hold-J to talk, Hold to Talk on the camera card, the relaunch fix, the joystick fix and OBS auto-retry. The old version is backed up.
- IN PROGRESS: nothing.
- NEEDS YOU: 1. Launch BB. 2. Tell me what "faster updater, like CompSync" means (see below).

## Arrival brief — 2026-10-30 16:25 ET — broadcastbuddy-tablet
- DONE: Fixed voice push-to-talk and the confidence filter. The helper part is live on DART. The filter fix is pushed but not on DART.
- IN PROGRESS: nothing.
- NEEDS YOU: 1. Say "deploy" between shows and I'll swap it in. That means closing BB. 2. Should the next step be the updater (yes/no)?

## 2026-10-30 afternoon — voice + updater
- Voice PTT: helper cancelled recognition on key-up before SAPI fired (proven: "result landed after key-up" 15:37). Fixed in voice-helper (wait ≤2 s), live on DART 15:23.
- Strict 0.8 floor for short verbs now hands-free only (PTT "push in" @0.62 was rejected).
- In-app updater: Settings > General > App Updates. Publish: build on FIRMAMENT, scp app.asar here, `node scripts/publish-update.mjs <asar> <full commit>` with R2 env from ~/.env.keys. asar-only (unpacked/native/exes still need installer).
- KH-23 Bluetooth mic gives low-confidence matches; wired/USB mic recommended.

## Arrival brief — 2026-10-30 17:52 ET — broadcastbuddy-tablet
- DONE: Nothing new since dinner. DART still has no internet, so I can't reach it.
- IN PROGRESS: Nothing. The updater's failed auto-restart is still waiting until I can reach DART.
- NEEDS YOU: 1. Give DART internet: USB-tether your phone to the router, or put DART back on the hotspot.

## Arrival brief — 2026-10-30 18:20 ET — broadcastbuddy-tablet
- DONE: The Xbox update is published, the controller helper is on DART, and the tablet APK is on Drive and emailed to you.
- IN PROGRESS: Nothing is running right now.
- NEEDS YOU: 1) Click Install update in BB (Settings → General → App Updates). 2) Put the tablet on the router Wi-Fi Stre@mStageAX115g2 and connect it to 192.168.2.90.

## Arrival brief — 2026-10-30 20:53 ET — broadcastbuddy-tablet
- DONE: Since 19:17: nothing new. Cycle all shots and the wait-until-in-position fix are published in one update.
- IN PROGRESS: Nothing.
- NEEDS YOU: 1) Install the update (Settings → General → App Updates). 2) Answer the question below.

## Arrival brief — 2026-10-30 21:27 ET — broadcastbuddy-tablet
- DONE: Built Auto Director in BB and in a new tablet APK (v0.3.0), and emailed you the APK link.
- IN PROGRESS: Watching DART's log for Auto Director activity until about 21:30. Nothing yet: no cut, no off, no refusal logged.
- NEEDS YOU: 1) Install the APK on the tablet. 2) Install the BB update. 3) Tick scenes in Settings → Camera → Auto Director, then press F3 or tap DIR.

## Arrival brief — 2026-10-30 21:40 ET — broadcastbuddy-tablet
- DONE: Cut-timing fix published as a BB update; the tablet APK with big tile numbers was emailed.
- IN PROGRESS: Nothing.
- NEEDS YOU: 1. Install the BB update on DART (Settings → General → App Updates → Install update).

## Arrival brief — 2026-10-30 22:20 ET — broadcastbuddy-tablet
- DONE: The fix that makes cuts land on the countdown's 0 is published, and so is the new per-scene settings table for DIR.
- IN PROGRESS: Nothing.
- NEEDS YOU: 1. Install the BB update (App Updates → Install update). 2. Say if "matrix" meant something different.

## Arrival brief — 2026-10-30 22:34 ET — broadcastbuddy-tablet
- DONE: All the DIR settings are published, plus a new update that logs what beat detection hears.
- IN PROGRESS: Nothing.
- NEEDS YOU: 1. Install the latest BB update on DART (App Updates), run DIR for 30 seconds with music playing, then tell me.

## Arrival brief — 2026-10-30 23:55 ET — broadcastbuddy-tablet
- DONE: The director now picks the next three shots, and the tablet shows them. Both are published: the BB update is on the update server and the APK link is in your inbox.
- IN PROGRESS: Nothing.
- NEEDS YOU: 1. Tomorrow, install the BB update on DART and sideload tablet APK v0.4.0.

## Arrival brief — 2026-10-31 00:11 ET — broadcastbuddy-tablet
- DONE: The 10-and-10 list for DIR is ready below. Astra run `bb-dirq` started at 00:10 with 39% of Astra's weekly usage left; it's polishing the tablet's next-three-shots view.
- IN PROGRESS: Astra is working on its own copies of both repos, separate from main. It runs until done or until its usage runs out.
- NEEDS YOU: 1. Pick numbers from the list.

## Arrival brief — 2026-10-31 00:20 ET — broadcastbuddy-tablet
- DONE: I stopped `bb-dirq` at 00:20. I'd launched it only because of the SPRINT brief, not because you asked for an Astra run. Its process and window are gone.
- IN PROGRESS: Nothing.
- NEEDS YOU: 1. Pick numbers from the 10-and-10 list, if you want any built.

## Arrival brief — 2026-10-31 08:39 ET — broadcastbuddy-tablet
- DONE: Astra finished its tablet redesign at 01:01. It's tested on the emulator against real BB and OBS, and the cut landed 49 ms after zero. It's on its own branch, not merged, and nothing changed on DART or your tablet.
- IN PROGRESS: nothing is running. Astra's weekly usage is at 0% until Thu Nov 5.
- NEEDS YOU: nothing before the show.

## Arrival brief — 2026-10-31 10:28 ET — broadcastbuddy-tablet
- DONE: The one-button tablet update is built and tested on the emulator. It's tablet app v0.4.1, published to the update feed and emailed to you as a Drive link.
- IN PROGRESS: nothing.
- NEEDS YOU: install v0.4.1 from the email once, after the show. It's the last APK you install by hand.

## Arrival brief — 2026-10-31 10:44 ET — broadcastbuddy-tablet
- DONE: Tablet v0.5.0 is live on the update feed. It's Astra's new director design plus a big 3‑2‑1, and it includes the Update button.
- IN PROGRESS: nothing.
- NEEDS YOU: 1. Install it on the tablet when you're between segments.

## Arrival brief — 2026-10-31 11:07 ET — broadcastbuddy-tablet
- DONE: The mockup is built and running on the emulator, and I sent two screenshots of it (6 s and 2 s before a cut) to the 📸 Shots topic.
- IN PROGRESS: nothing.
- NEEDS YOU: 1. Say ship, adjust, or drop.

## Arrival brief — 2026-10-31 11:23 ET — broadcastbuddy-tablet
- DONE: The tablet changes are finished (v0.6.0) and checked on the emulator; I sent two screenshots. The BB change that tells the tablet which camera box is on air is committed too.
- IN PROGRESS: Fable is redesigning the Auto Director settings in BB, in its own copy of the code. That usually takes about 15–30 minutes.
- NEEDS YOU: nothing yet.

## Arrival brief — 2026-10-31 12:42 ET — broadcastbuddy-tablet
- DONE: Voice mode is built and installed on DART. That covers always-listening with no wake word, "camera N go", push-in until "stop", "autodirect" and "cycle moves".
- IN PROGRESS: nothing.
- NEEDS YOU: 1. Get Windows to detect the headset's microphone (see below).

## Arrival brief — 2026-10-31 13:33 ET — broadcastbuddy-tablet
- DONE: The wide fix, the stricter slider and the CYCLE banner are on DART now (you updated). A full installer is ready on FIRMAMENT.
- IN PROGRESS: nothing.
- NEEDS YOU: 1. Turn Voice off in BB now (untick Voice, or at least "Voice mode — always listening").

## Arrival brief — 2026-10-31 14:01 ET — broadcastbuddy-tablet
- DONE: Pressure triggers published to the BB update feed. The tablet voice flash is published as v0.7.0. Checked DART: BB is still on the 13:34 build, so the trigger update isn't installed yet.
- IN PROGRESS: A subagent is reading this session's transcript to pull out lessons, a few minutes. I'll save them to memory when it finishes.
- NEEDS YOU: 1. Use the break: BB Settings → App Updates → install (BB restarts). 2. On the tablet, tap Update app.

## Arrival brief — 2026-10-31 14:19 ET — broadcastbuddy-tablet
- DONE: Lessons from today are saved to memory. Checked DART just now: BB is still on the 13:34 build, and you turned voice off at 13:38.
- IN PROGRESS: Nothing. I didn't start the two warnings I listed as option 1 (mic failed to open, threshold in rejects). They're not built.
- NEEDS YOU: 1. Install the trigger update now (BB restarts, about 30 s) or skip it for this show. 2. Before the show, tap Update app on the tablet for the green flash.

## Arrival brief — 2026-10-31 19:45 ET — broadcastbuddy-tablet
- DONE: Mic-failure alert built and published to the BB update feed (not yet installed on DART).
- IN PROGRESS: nothing.
- NEEDS YOU: 1. Tell me where you want the fade/cut switch: tablet, dock or deck.

## Arrival brief — 2026-10-31 21:02 ET — broadcastbuddy-tablet
- DONE: Since you left I found why voice misses your cuts: Windows' speech engine, not show audio. The full findings are in my last message. Built both dock changes you just asked for and published the update.
- IN PROGRESS: nothing running.
- NEEDS YOU: 1. Pick the voice direction from my last message's Next line (Whisper is my recommendation). 2. Install the BB update at a break.

## Arrival brief — 2026-10-31 21:12 ET — broadcastbuddy-tablet
- DONE: The browser source button was built earlier tonight. DART is now on the latest update, so the sub-docks and the dock without camera controls are live.
- IN PROGRESS: nothing running.
- NEEDS YOU: 1. Pick the voice direction: Whisper is my recommendation (option 1 in my earlier Next line).

## Arrival brief — 2026-10-31 22:19 ET — broadcastbuddy-tablet
- DONE: Clicking the voice bar in the dock now turns hands-free listening on and off. The update is published for DART. Nothing else changed since your last message.
- IN PROGRESS: nothing running.
- NEEDS YOU: 1. Install the update at a break (Settings → App Updates, then restart BB). 2. Voice direction: Whisper next, unless you say otherwise.

## Arrival brief — 2026-11-01 11:11 ET — broadcastbuddy-tablet
- DONE: Fixed a CommandCentered reconnect loop that flooded DART's logs last night. The fix is published; it reaches DART when you install the update.
- IN PROGRESS: Installing a Whisper speed test on DART, which is a big download. Results in about 10–20 minutes.
- NEEDS YOU: 1. Install the BB update on DART when convenient. 2. Open BB and OBS on DART so I can check the voice toggle and the reconnect fix on the real machine.

## Arrival brief — 2026-11-01 11:38 ET — broadcastbuddy-tablet
- DONE: Since your last message, nothing has changed on DART. The reconnect fix and the voice-bar toggle are published, and the Whisper test on DART finished.
- IN PROGRESS: nothing. I'm leaving DART alone during the show.
- NEEDS YOU: 1. Install the BB update at a break, only if you want it today; it restarts BB. 2. Pick the voice direction: building Whisper with the small model unless you say otherwise.

## Arrival brief — 2026-11-02 09:14 ET — broadcastbuddy-tablet
- DONE: nothing new since the show. The last thing was the Auto Director answer.
- IN PROGRESS: nothing running.
- NEEDS YOU: 1. pick which ideas go into CompSync first; 2. OK to clone the CompSync repo fresh from GitHub, because the local copy is gone.

## Arrival brief — 2026-11-02 09:28 ET — broadcastbuddy-tablet
- DONE: cloned CompSync fresh from GitHub and opened a design session for it, tmux window `cse-station`. It's loading context now.
- IN PROGRESS: that session is writing the station design. It asks you questions when it's done.
- NEEDS YOU: 1. answer its questions when they come.

## Arrival brief — 2026-11-02 09:59 ET — broadcastbuddy-tablet
- DONE: the CompSync design doc is written and pushed. Its first test pulled stills from July's Elvis 4K footage. They're readable but soft: the face is about 250 pixels wide, and the white suit shows blocky compression patches.
- IN PROGRESS: nothing running. The `cse-station` session is waiting on you.
- NEEDS YOU: 1. answer `cse-station`'s questions, numbered 4–13 in its doc.

## Arrival brief — 2026-12-12 20:13 ET — 7-Attitudes-Tech
- DONE: Read the runbook and wrote and corrected `ack.md`. Ran a read-only readiness probe at 8:13 PM ET.
- IN PROGRESS: Nothing running. I'm on standby.
- NEEDS YOU: nothing now. At the venue, tell me when DART is powered and on the network.

## Arrival brief — 2026-12-12 20:28 ET — 7-Attitudes-Tech
- DONE: I routed your request to the PA session as `PA-20261212-15` (window assistant-21). I confirmed the item landed in its window.
- IN PROGRESS: Nothing running. I haven't built a watcher.
- NEEDS YOU: 1. Say go and I'll read how the late-buyer link email works, read-only. 2. Tell me if you want the 10:30 AM and 2:00 PM link jobs checked too.

## Arrival brief — 2026-12-12 20:44 ET — 7-Attitudes-Tech
- DONE: Read the runbook, `WATCHER.md` and the watcher folder. Confirmed the timer is loaded on SPYBALLOON.
- IN PROGRESS: The watcher timer fires Sun 9:40 AM ET (14:40 UTC, about 12 hours from now). It retries about once a minute and stops starting installs at 10:40 AM.
- NEEDS YOU: nothing.

## Arrival brief — 2026-12-13 10:52 ET — 7-Attitudes-Tech
- DONE: DART is back on Tailscale and answering SSH at 10:51 AM ET. I ran two read-only checks.
- IN PROGRESS: Nothing running.
- NEEDS YOU: 1. Confirm the OBS profile reads `DanceRecitalBB`. 2. Tell me whether you want the preset-hold update tried before the show.

## Arrival brief — 2026-12-30 16:36 ET — BroadcastBuddy-1
- DONE: Installed on DART with sound on two tracks, sheet in Shots, plus a tool that lowers cameras 2 and 3's network stream (tested on a stand-in, not a real camera).
- IN PROGRESS: Dec 13 copy, 30 of 202 GB at 4:36 PM, finishing about 11:30 PM. Watching DART for unlock or plug-ins.
- NEEDS YOU: 1. Unlock DART, powered, lid open. 2. Plug in HDMI TV, cameras, sound box; tablet nearby. 3. Delete Dec 13 files, yes/no. 4. Sound box name; USB-Ethernet adapter?

## Arrival brief — 2026-12-30 18:03 ET — BroadcastBuddy-1
- DONE: Since 4:36, checked the tablet's network path, opened two ports DART's firewall was blocking, and added tablet steps to your on-site sheet (in Shots).
- IN PROGRESS: Dec 13 copy, 71 of 202 GB at 6:02 PM, finishing about 10:35 PM. Watching DART for unlock or plug-ins.
- NEEDS YOU: 1. Unlock DART, powered, lid open. 2. Plug in HDMI TV, cameras, sound box; tablet nearby. 3. Delete Dec 13 files, yes/no. 4. Sound box name; USB-Ethernet adapter?

## Arrival brief — 2026-12-30 18:10 ET — BroadcastBuddy-1
- DONE: Rewrote the on-site sheet for your all-Wi-Fi setup and added a missing step, Find camera 2. New copy is in Shots.
- IN PROGRESS: Dec 13 copy, 75 of 202 GB at 6:10 PM, finishing about 10:40 PM. Watching DART for unlock or plug-ins.
- NEEDS YOU: 1. Unlock DART, powered, lid open. 2. Plug in HDMI TV, cameras, sound box; tablet nearby. 3. Delete Dec 13 files, yes/no. 4. Sound box name?

## Arrival brief — 2026-12-30 18:53 ET — BroadcastBuddy-1
- DONE: Made the 1920x1080 walk-in still from Jeff's poster, sent it to Shots, and saved a copy on DART. It is not in OBS.
- IN PROGRESS: Dec 13 copy, 98 of 202 GB at 6:53 PM, finishing about 10:10 PM. Watching DART for unlock or plug-ins.
- NEEDS YOU: 1. Poster on screen, yes/no? 2. Unlock DART, lid open. 3. Plug in TV, cameras, sound box, tablet. 4. Delete Dec 13 files? 5. Sound box name?

## Arrival brief — 2026-12-30 19:36 ET — BroadcastBuddy-1
- DONE: Fixed a wrong disk note on your sheet (new copy in Shots) and recorded the done checklist. The build is not done: real hardware is untested.
- IN PROGRESS: Old-file copy, 122 of 202 GB at 7:36 PM, finishing about 10 PM. Watching DART for unlock or plug-ins.
- NEEDS YOU: 1. Unlock DART, lid open. 2. Tonight: router, cameras, TV, sound box, tablet. 3. Delete old files, yes/no, by noon Thursday. 4. Sound box name?

## Arrival brief — 2026-12-30 20:05 ET — BroadcastBuddy-1
- DONE: Tap-to-switch passed from the network (5 of 5). Checked DART for your cameras just now: neither is on USB or its Wi-Fi yet.
- IN PROGRESS: Old-file copy, 138 of 202 GB at 8:04 PM, done about 10:05 PM. Watching DART for the cameras.
- NEEDS YOU: 1. Camera steps below. 2. Delete old files, yes/no. 3. TV and sound box. 4. Sound box name?

## Arrival brief — 2026-12-30 20:23 ET — BroadcastBuddy-1
- DONE: DART can now take an NDI camera. I tested switching camera 2 to NDI and back in its OBS.
- IN PROGRESS: Old-file copy, 147 of 202 GB at 8:23 PM, done about 10:10 PM. Watching for your cameras; none on DART's network yet.
- NEEDS YOU: 1. Update the new camera and join both to Wi-Fi. 2. Delete the old files, yes/no? 3. TV and sound box. 4. Sound box name?

## Arrival brief — 2026-12-30 21:22 ET — BroadcastBuddy-1
- DONE: Found both cameras on your show router. Both ran live over NDI in DART's OBS at 9:16 PM, at 1080p and 30 fps (pictures and updated sheet in Shots).
- IN PROGRESS: Old-file copy, 31 GB left at 9:20 PM, done about 10:25 PM. Checksums are running alongside it. I delete nothing from DART until every file matches.
- NEEDS YOU:

## Arrival brief — 2026-12-30 21:46 ET — BroadcastBuddy-1
- DONE: Both cameras work in OBS, and controller commands move both. I proved it on DART at 9:42 PM with a simulated Xbox pad (pictures in Shots).
- IN PROGRESS: Old-file copy, 25 GB left at 9:45 PM, done about 10:40 PM.
- NEEDS YOU: 1. Cable from home router to the show router's WAN port. 2. Turn on the Xbox controller. 3. Open the tablet app.

## Arrival brief — 2026-12-30 22:31 ET — BroadcastBuddy-1
- DONE: Proved on DART with a real camera that Christian's background can go on and off the big screen while we keep recording (side-by-side in Shots).
- IN PROGRESS: Old-file copy, 3.9 GB left at 10:31 PM, done about 10:40 PM.
- NEEDS YOU: Tonight: 1. any TV into DART's HDMI. 2. Sound box into DART. 3. Cable from home router to the show router's WAN port, for the tablet test.

## Arrival brief — 2026-12-31 10:12 ET — BroadcastBuddy-1
- DONE: The 65-minute recording passed: both cameras live throughout, 12 cuts between them, and OBS skipped 1 frame. Stills are in Shots. The phone sheet is updated.
- IN PROGRESS: Scanning that file for frozen or black moments, a few minutes left. Nothing flagged so far.
- NEEDS YOU: 1. TV into DART's HDMI. 2. Cable from home router to show router. 3. Sound box into DART. 4. Turn the Xbox controller on.

## Arrival brief — 2026-12-31 11:12 ET — BroadcastBuddy-2
- DONE: The glitchy picture is fixed. Your switch to 5 GHz did it: both cameras now deliver a full 30 pictures a second with no freezes, up from about 10 with freezes up to 1.7 seconds.
- IN PROGRESS: Nothing is running. The two-camera controller version is on DART and ready to load, which takes about a minute.
- NEEDS YOU: 1. Reply "yes" so I can close and reopen OBS. 2. Tell me how much free storage the tablet has.

## Arrival brief — 2026-12-31 11:51 ET — BroadcastBuddy-2
- DONE: Nothing new has gone onto DART since my last message. The recording change is built and copied there.
- IN PROGRESS: Nothing is running.
- NEEDS YOU: 1. Reply "yes" to close and reopen OBS, about 20 seconds. 2. Turn both cameras off and on again.

## Arrival brief — 2026-12-31 12:22 ET — BroadcastBuddy-2
- DONE: The on-site sheet is updated for your new setup and is in Shots. Today's code is saved, and the fired BroadcastBuddy-1 window is closed.
- IN PROGRESS: Nothing is running. The button fix is on DART, waiting to be loaded.
- NEEDS YOU: 1. Reply "yes" to close and reopen OBS, about 20 seconds. 2. Tell me when the cameras are charged and back on.

## Arrival brief — 2026-12-31 13:13 ET — BroadcastBuddy-2
- DONE: Nothing changed on DART since 12:22. I tried to read its lid setting, but it went offline first.
- IN PROGRESS: Nothing is running.
- NEEDS YOU: 1. Open DART's lid for a minute so I can check the sleep log. 2. Reply "yes" and I'll load the button fix in that same minute.

## Arrival brief — 2026-12-31 13:35 ET — BroadcastBuddy-2
- DONE: Nothing new on DART. It's been offline since about 1:11 PM, checked again at 1:35.
- IN PROGRESS: I'm watching for DART until 4:55 PM. When it comes online I'll read its lid setting and sleep log, and change nothing.
- NEEDS YOU: 1. "Yes" to load the button fix, before 4:05 PM. 2. DART opened on home Wi-Fi for about two minutes.

## Arrival brief — 2026-12-31 14:34 ET — BroadcastBuddy-2
- DONE: I found why I missed DART at 2:10 PM, and replaced the watcher.
- IN PROGRESS: The new watcher tries DART every few seconds until 4:55 PM. It only reads the sleep log.
- NEEDS YOU: 1. "Yes" to load the button fix. 2. DART open on home Wi-Fi for about two minutes before 4:05 PM.

## Arrival brief — 2026-12-31 16:31 ET — BroadcastBuddy-2
- DONE: I read DART's sleep log at 4:11 PM. It sleeps when you close the lid on battery. I also warned the photo-test session about a missing camera library.
- IN PROGRESS: CompPortal-37 is running the photo-flow test in a separate copy.
- NEEDS YOU: nothing before the show.

## Arrival brief — 2026-12-31 17:30 ET — BroadcastBuddy-2
- DONE: OBS's own multiview works for this, and the steps are below. I also built a version that sits inside the OBS window.
- IN PROGRESS: Nothing is running. The version inside OBS isn't on DART.
- NEEDS YOU: 1. Open the multiview with the steps below. 2. Say "dock it" if you want it inside the OBS window.

## Arrival brief — 2026-12-31 17:38 ET — BroadcastBuddy-2
- DONE: I found both places where the cameras are assigned. You can swap them on DART without internet or restarting OBS.
- IN PROGRESS: Nothing is running. I can't reach DART from here.
- NEEDS YOU: Do the two swaps below, then test both sticks.

## Arrival brief — 2026-12-31 17:58 ET — BroadcastBuddy-2
- DONE: I confirmed the exposure controls are already in the BroadcastBuddy panel in OBS, in the version DART is running. They don't need the OBSBOT software.
- IN PROGRESS: Nothing is running. DART is back online from here, and I haven't touched it.
- NEEDS YOU: Try the steps below, or say "go" and I'll check the camera on DART myself.

## Arrival brief — 2026-12-31 18:35 ET — BroadcastBuddy-2
- DONE: The starting-soon animation now has MEMORIES built in and is loaded in OBS. The Stream Deck has camera and starting-soon buttons. The table camera has more recording time.
- IN PROGRESS: Nothing is running.
- NEEDS YOU: 1. Stop the stage camera's card recording, or reply "stop". 2. Reply "yes" to fix the panel's cover button.

## Arrival brief — 2026-12-31 18:48 ET — BroadcastBuddy-2
- DONE: Timer not cancelled yet. DART went offline before I could remove it (6:47 PM).
- IN PROGRESS: A watcher removes the timer as soon as DART is back online, then reads both Tail batteries again.
- NEEDS YOU: 1. Get DART back online with your phone before 9:10 PM.

## Arrival brief — 2026-12-31 19:15 ET — BroadcastBuddy-2
- DONE: Six Stream Deck keys for exposure and focus on both cameras are built and tested on simulated cameras only. They aren't on DART yet.
- IN PROGRESS: DART has been offline since about 6:47 PM. When it reconnects, a watcher removes the 9:10 PM recording timer and rereads both Tail batteries.
- NEEDS YOU: 1. Get DART online before 9:10 PM. 2. Reply "add them" for the Stream Deck keys.

## Arrival brief — 2026-12-31 20:17 ET — BroadcastBuddy-2
- DONE: The MEMORIES animation is in your Telegram DM, and the exposure and focus keys are ready to load.
- IN PROGRESS: I can't see DART yet (8:17 PM). The watcher retries every few seconds and removes the 9:10 PM timer when DART connects.
- NEEDS YOU: 1. Check that DART has internet. 2. Reply "add them" if you want the exposure and focus keys.

## Arrival brief — 2026-12-31 20:43 ET — BroadcastBuddy-2
- DONE: EXP + and EXP - now move a full stop per press on both cameras. Stage gets visibly brighter and darker.
- IN PROGRESS: Nothing is running. DART is online, and nothing is recording (8:42 PM).
- NEEDS YOU: 1. Reply "brighten table" if the cards look too dark. 2. Reply "tracks" to record the Backup mic.

## Arrival brief — 2026-12-31 21:36 ET — BroadcastBuddy-2
- DONE: Camera 2's picture is smooth again (9:36 PM). I checked it without changing anything on the camera.
- IN PROGRESS: OBS and both camera cards are still recording, with no skipped frames.
- NEEDS YOU: Before you cut to TABLE, glance at its picture. If it's frozen, stay on STAGE.

## Arrival brief — 2026-12-31 22:04 ET — BroadcastBuddy-2
- DONE: I checked both cameras at 10:04 PM without changing anything. Neither picture shows fire or smoke, and both cameras are a normal 37 to 39 °C.
- IN PROGRESS: OBS and both 4K cards are still recording. The table card has 69 minutes left and stage has 73.
- NEEDS YOU: If you really mean something is burning, tell venue staff now and unplug it. Otherwise, tell me what you're seeing.
