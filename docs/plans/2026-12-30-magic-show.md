# Magic show, Thu Dec 31: screen flip + clean recording, three Tail 2s

Brief: `docs/BRIEF-2026-12-30-magic-show.md`.
Purpose, his words: "we need to be live projecting onto this screen but then I also need to take the live projection down
sometimes and have live video up on the screen and need the recording that I make to be as complete as possible afterwards".

## OBS model (standard OBS, no C++ changes)
- Scene `SCREEN` (projector only, never Program): `Screen Animation` (muted media source, no audio tracks, loops) over the
  camera sources; exactly one camera item enabled. Hiding the animation item shows live camera.
- Scenes `REC Cam 1..3` (Program = what records): one full-frame camera each. Same inputs as in SCREEN.
- Board feed = OBS global audio device. Animation audio never reaches any track.

## Steps (each with its check)
- [x] 1. `src/main/services/screenShow.ts`: read/flip/screen camera/record camera/open projector over OBS WebSocket.
      Check: real OBS, flip leaves Program unchanged.
- [x] 2. Setup script `scripts/magic-show-setup.cjs` builds the scenes over OBS WebSocket (explicit `--url`, prints target).
      Check: run twice, no duplicates.
- [x] 3. Dock block: large "AUDIENCE SEES ..." state read back from OBS, flip button, screen camera, recording camera,
      reopen screen on a chosen monitor (never fall back to primary), alert if SCREEN becomes Program.
      Check: `shot-approve` of the dock in a real browser against real OBS.
- [x] 4. Hotkey (F2) and controller View button flip the screen. Check: key/pad event flips real OBS.
- [x] 5. PROOF: record >= 5 min on real OBS, flip 10 times; frames of screen output and recording side by side.
      Projector after monitor loss/return and after OBS restart. Commit + push.
- [x] 6. Three cameras: CameraId 1|2|3; dock and pad act on the selected camera. Pad: existing single-camera mapping
      unchanged, D-pad Left/Up/Right = camera 1/2/3, D-pad Down = that camera to the screen, View = flip.
      Standalone dual-stick mapping unchanged. Check: protocol fixture sees commands only on the selected host.
- [x] 7. Cameras 2/3: one ffmpeg pull per camera, stream copy to OBS (UDP) and to a file while OBS records.
      Camera 1 keeps the existing 4K archive + paced source. Card recording start/stop with OBS record.
      Check: RTSP fixture; files play; adding camera 3 does not restart 1 or 2.
- [ ] 8. DART: back up, new profile + scene collection, install, measure load with all cameras, rehearse.
- [ ] 9. One-page on-site sheet for his phone.

## Deviations
- Owner 15:00 ET: two cameras are the plan (1 at the back for zoom, 2 at the side of stage for angles/close-up), third optional.
  Tablet tap-to-switch must work; pending Windows / OBS / BroadcastBuddy updates to be applied.
- SCREEN is hidden from the OBS multiview so a tablet tap cannot put it into the recording.
- `node_modules` had been cleared from the repo; `npm ci` fails on a stale Windows optional entry in the lock file, `npm install --no-save` works.
- Full-screen projector cannot be captured with GDI on FIRMAMENT (returns white); Desktop Duplication on adapter 1 works.
- Proofs (FIRMAMENT OBS 33.0.3, stand-in cameras): 5 min 25 s / 10 flips twice; every recorded frame a camera except the
  fade at two deliberate record-camera switches. Controller, F2, per-camera files and card commands against fixtures.
  Evidence: /mnt/sata/bulk/BroadcastBuddy/2026-12-31-magic-show/proof/. Projector reopens after a normal OBS restart (test OBS). Display loss: still open, do on DART.
- Multiview lists the newest scene first; setup now creates REC Cam 3, 2, 1 and drops the empty default scene (tiles read 1, 2, 3, checked on test OBS).

## DART, Wed Dec 30 (3:00-4:20 PM)
- Backup: C:\Users\User\bb-backup-2026-12-30 (OBS settings, BroadcastBuddy settings, plugin, standalone); counts matched.
- Build d9c0393 from a clean copy on FIRMAMENT; asar + unpacked swapped into the OBS plugin companion and the standalone.
- New profile and scene collection "Magic Show" (no stream service); 7 Attitudes untouched. Setup script run with paced / udp 29802 / 29803.
- Cameras 2/3 proven on DART with stand-ins (picture, per-camera file, card on/off); 64 s recording, 0 skipped frames, CPU 26% (camera 1 4K not in that figure).
- Found: DART was on the lock screen; second display was off (set back to Extend); no Ethernet port (G14); PsExec-launched OBS kills the companion's GPU
  (launch through a desktop-session scheduled task instead).
- Open: real cameras, tablet tap, HDMI display order (projectors are saved by monitor number), board audio, delete of Dec 13 files, on-site sheet update.

## Tablet tap-to-switch, Wed Dec 30 (5:55-6:02 PM)
- Past failures (2026-10-30): firewall on a Public network, tablet pointed at an old DART address, decoder jam joining mid-stream.
- Checked on DART from SPY over the same LAN: discovery (UDP 5002) answers with 192.168.18.67; taps (UDP 5001) have an allow rule for any profile.
- Found: TCP 19081 / 8766 were blocked for the plugin companion (old rule covers the Program Files path only). Added rule
  "BroadcastBuddy OBS companion (tablet, local network)": TCP 19081,8766, LocalSubnet. Retest: open.
- Tablet (Fire KFTRWI) last reported app 0.4.1 (8) on 2026-11-01; the mid-stream keyframe wait is in since version code 4.
- Cast sends no picture packets while DART is locked (server up, no errors). Tap and picture still UNVERIFIED.
- Known: the first discovery request from a new tablet address gets no reply (cast restarts and closes the socket); the next one does.

Wed evening: network is his router with a phone USB-tethered for internet; DART, tablet and cameras 2/3 on Wi-Fi; camera 1 stays on USB.
Poster walk-in still: assets/walkin-poster-1920x1080.png (also in DART MagicShow/assets). NOT in OBS: waits for Daniel's pick (poster misspells Mascia as "Masica"; Christian's choice unconfirmed).
Daniel 2026-12-30 7:02 PM: "No poster just our person". Walk-in = the Magic Mascia animation; poster still removed from DART.

## Done checklist, Wed Dec 30 7:35 PM (build is NOT done: real hardware untested)
| # | Result | Evidence / gap |
|---|---|---|
| 1-3 | partial | Panel and flip button driven on real OBS (FIRMAMENT 33.0.3, 10 flips) and on DART with stand-ins; not every control re-clicked on DART |
| 4 | n/a | no login |
| 5 | pass | camera with no address: no buttons, warning if recorded |
| 6 | partial | no URL, stuck bitrate, missing camera tried; camera cable pull, HDMI pull not tried |
| 7 | pass for what ran | DART main.log read: only expected camera 1 retries (no camera) |
| 8 | not checked | dock console on DART not read |
| 9 | partial | build passes; tsc has 3 errors that predate this work; repo has no lint script |
| 10, 11 | pass | no fake data in product; 0 console.log added in src |
| 12, 13 | pass | no database, no deploy |
| 14 | pass | DART backup C:\Users\User\bb-backup-2026-12-30 |
| 15 | pass | 0 secret-like lines in the diff |
| 16 | partial | sheet shots sent; DART panel not re-shot (locked) |
| 17 | pass | untested items named on the sheet and here |
| 18 | partial | one-page sheet is the how-to; no in-app walkthrough (operator is Daniel) |
| 19 | (a) n/a, (b-f) n/a, (g) pass | no new keys, tables, payments. Open: overlay WS has no login and is reachable by anyone on the router's network |

## Tap test, Wed Dec 30 8:00 PM (DART unlocked, OBS idle)
- SPY acted as the tablet over the home LAN: discovery, picture (camera grid, SCREEN hidden), taps on UDP 5001.
- 5 of 5 taps changed Program (REC Cam 2, 3, 1, 2, 1); SCREEN scene items unchanged. Cast picture shows the red outline move.
- Not covered: the Fire tablet's app and touch screen, and the venue router. DART saved tablet address restored (192.168.2.120).

## NDI camera, Wed Dec 30 8:25 PM
- Daniel 8:18 PM: "one will need to be on ndi". Going with camera 2 (side of stage); camera 1 stays USB.
- DART has DistroAV 6.2.0 with the NDI 6 runtime. `magic-show-setup.cjs --cam2 "ndi:NAME (HOST)"` swaps the source; proven both ways on DART, then set back to RTSP.
- `tune-camera.cjs --ndi`: the camera sends NDI or RTSP, never both. Without --ndi, --apply turns NDI off.
- Trade: an NDI camera has no separate file on DART, only the mix and its own card. Address still needed (Find camera 2) for pan/zoom and card start.
- Collection backup: bb-backup-2026-12-30\Magic_Show-before-ndi.json. No real NDI picture seen yet (see 8:30 PM).

## First real Tail 2, Wed Dec 30 8:25-8:32 PM
- "TAIL 2_31CEFC (OBSBOT)" at 192.168.18.36, home Wi-Fi. Firmware 7.2.13.1; OBSBOT's download page lists 7.2.14.1 (Nov 12 2026). No SD card in it.
- Version is readable at `GET /camera/sdk/setting_info` (soft.cur_ver); name/serial at `/camera/sdk/device/info`.
- Found: the camera answers 500 to resolution/bitrate changes while streaming, and takes seconds to report a switch. tune-camera now stops the stream first and waits.
- Set: NDI on, h264, 1080p30, 15 Mbps (was off, 4K30, 60 Mbps).
- OBS on DART does not see the NDI feed though DART can reach its ports. The user's NDI config lists fixed addresses (was 192.168.2.91, 192.168.2.58, his show router); added .36 and the feed appeared about 6 minutes later, no OBS restart needed. Original saved in bb-backup-2026-12-30.
- On the show router the NDI camera's address must be in that list too.
- 8:36 PM: camera 2 live over NDI in DART's OBS at 1920x1080, picture changing; 21 s recording from it with 0 skipped frames. cameraHost2 = 192.168.18.36.
- Daniel 8:35 PM: "NEED LATEST VERSIOn of firmware, NDI setup and tested on both". Firmware needs an SD card in the camera (OBSBOT's guide) and its app; scripted download is refused. Second camera not on the network yet.
- Old files: copy resumed at 151 of 202 GB. Daniel 8:33 PM, via assistant-3 and checked in that session's log: "yes you can delete from dart once verified". Rule: SHA-256 per file on both machines, play the largest, delete by name only.
- Audio-to-camera sync: exists as our own OBS plugin v0.2.0 (Nov 28-29) in ~/scratch/obs-sync/astra, not in BroadcastBuddy. Built for OBS 32.0.4, never run on real cameras. Plan: try it on DART once both cameras and the sound box are in.
- 8:48 PM: "Camera & Audio Sync" plugin 0.2.0 installed on DART after Daniel's yes (C:\ProgramData\obs-studio\plugins\obs-camera-sync; delete that folder with OBS closed to remove it). OBS 33.0.3 log: "[obs-camera-sync] 0.2.0 loaded". Not run yet. Settings backup: bb-backup-2026-12-30\obs-studio-before-sync-plugin.
- NDI camera 2 came back by itself after the OBS restart. Panel shows Screen/Record 1 and 2.
- Second camera: no hotspot or address visible; the REST API has no Wi-Fi join. USB to DART (192.168.88.10, added to the NDI list) needs no Wi-Fi.
- 9:13 PM: both Tail 2s found on the show router (Stre@mStageAX115g2, 192.168.2.x, no internet): "Tail 2_31cefc" .56, firmware 7.2.13.1, no card; "Tail 2_new" .91, firmware 7.2.14.1, 62 GB card. DART reaches it only by script while the router has no internet.
- OBS on DART now has camera 1 = ndi:TAIL 2_791EF8 (OBSBOT), camera 2 = ndi:TAIL 2_31CEFC (OBSBOT); BroadcastBuddy addresses .91 and .56. To go back to the wired camera 1: setup script `--cam1 paced`, address 192.168.88.10.
- 9:16 PM PROVEN on the show router: both cameras 1920x1080 in DART's OBS, 120 new pictures in 4 s each (30 a second). A Tail 2's NDI name uses its factory ID, not the name given in the app: "Tail 2_new" announces "TAIL 2_791EF8 (OBSBOT)".
- 9:15 PM: 11 s recording, 0 skipped frames; camera 1's SD card started and stopped with OBS (first real card proof). Camera 2 has no card.
- With both on NDI, DART keeps only the mix (about 9 GB an hour), so disk room is no longer the limit.

## Controller on both real cameras (Wed 9:42 PM ET, DART on the show router)

- Method: a virtual Xbox pad on DART (ViGEm), so the path is Windows pad input → pad-helper → BroadcastBuddy → camera. Not the physical controller.
- PASS camera 1 and camera 2, each: D-pad picks it, stick right pans right and returns, stick up tilts up and returns, right stick zooms 1.0 → 1.1 → 1.0. The other camera did not move. Pictures 1920x1080 in OBS.
- PASS screen: D-pad Down put camera 2 then camera 1 behind the animation; View flipped animation off and on. Screen, selection and Program were restored.
- The physical Xbox controller is paired to DART but was off. No tablet connected to DART on either network.
- DART's Wi-Fi list can be stale: the show router was "not available" at 9:40 PM until Wi-Fi was dropped and rescanned.

## Flip while recording, real camera on DART (Wed 10:28 PM ET)

- One recording, View pressed 4 times (background → live → background → live → background). 19.5 s, 1920x1080, 30 fps, 0 skipped frames.
- PASS: 0 of 585 recorded frames look like the background; no freeze over 0.4 s, no black. Screen restored. Picture sent to Shots.
- Still never tested: an HDMI display on DART, board sound, the real tablet, the physical controller, a long recording with both cameras.

## Old camera files (Wed 10:51 PM ET)

- 402 files (201.85 GB, Dec 10-13) copied to SPY; all SHA-256 sums match DART's (`/mnt/sata/bulk/BroadcastBuddy/2026-12-13-dart-sha256/`, `2026-12-13-spy-sha256.txt`). The 59.5, 42.3 and 31.2 GB files play from SPY at three points each.
- Deleted 306 videos from DART by name (Daniel: "yes you can delete from dart once verified"). Photos and index files kept. Free space 119 to 307 GB. The SPY copy is the only one.

## Show-length recording, both cameras (Thu 5:08 to 6:13 AM ET, DART on the show router)
- 65 min 1 s, 1920x1080 30 fps, 9.28 GiB. 12 cuts between camera 1 and 2 and 12 background flips. OBS skipped 1 frame in the whole run (minute 37). Both cameras gave new pictures at all 65 one-minute checks.
- Room was empty: both sound tracks sit at -85 dB (laptop microphone), so this says nothing about sound.
- Camera 1's card (62 GB) had room for 5402 s (90 min) of 4K30 afterwards. Test stopped the card after 1 minute to save space. Camera 2 still has no card and firmware 7.2.13.1.
- DART did not come back to home Wi-Fi: my return step asked for the home network without disconnecting first, and after an hour Windows no longer listed it ("not available to connect"), same as the 9:40 PM failure on the way out. Daniel put it back at 10:07 AM. No crash, sleep or restart. No more remote hops; the WAN cable replaces them.

## Both cameras on one pad (Thu Dec 31)
- Daniel 10:12 AM: "when I have two cameras plugged in I want to switch to the two camera mode which is the left stick and buttons control camera one the right stick And buttons control camera too". 10:17 AM: "I need to control both at the same time". Wednesday's dock build held one camera at a time.
- Dock with cameras 1 and 2 set: left side = camera 1, right side = camera 2 (sticks, LT/LB and RT/RB zoom, D-pad and A/B/X/Y presets 1-4 with hold to save). View and Start unchanged. "Pad: 1 + 2 / One" in the panel; One is Wednesday's mapping and the way to camera 3.
- Lost in 1 + 2: D-pad camera pick, D-pad Down to the stage screen, LB/RB Auto Zoom steps. The panel has all three.
- Simulated pad, 31 checks pass, both modes and the standalone app. Not yet run on DART or the real cameras.
- DART: build staged beside the old one; task "BB swap" puts it in when OBS is closed. Rollback: C:\Users\User\bb-rollback-2026-12-31.
