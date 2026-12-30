# Magic show, Thu Dec 31, 2026: screen projection plus a clean recording, three Tail 2 cameras

Written by assistant-3, Dec 30, 2:49 PM ET. Daniel asked for this window at 2:45 PM ET. Build it, test it, push it.

## Purpose, his words (voice, 2:45 PM ET, verbatim)
"I have the magic show tomorrow. I have two obsp tail 2 now and Christian is also bringing his. We don't need to live stream the show. There's an existing animation we want for OBS. We don't need to do any pictures or flip book. It's a live projection piece that we need to understand. Basically we need to be live projecting onto this screen but then I also need to take the live projection down sometimes and have live video up on the screen and need the recording that I make to be as complete as possible afterwards than last time. The problem was is that whenever I have the video up in the screen for people to see, I am not making a good recording. So we need to more of like a scene projector with an OBS button or some kind of mouse button to to hide that source f*** in that scene. But this is it off for broadcast buddy as well as integrating but will ultimately be three I think. PTZ cameras and controller support of all three that ones"

("obsp tail 2" = OBSBOT Tail 2. "But this is it off for broadcast buddy" is garbled; read as: this is a Broadcast Buddy feature.)

## What has to be true tomorrow (check each on real OBS, not only in code)
1. **The big screen and the recording are independent.** Whatever the audience sees, the recording stays a full-frame camera picture for the whole show.
2. **One button flips the big screen** between the animation and live camera video. Works by mouse in the OBS dock, plus a hotkey and a controller button. The dock says in large type which one the audience is seeing now.
3. **The camera on the big screen is chosen separately** from the camera being recorded. The close-up is the usual pick for the screen.
4. **Three Tail 2 cameras** (two are Daniel's, the third is Christian's) in Broadcast Buddy: picture, select, pan, tilt, zoom, presets and tracking, with the controller able to drive all three. Christian's camera first appears at the 5:00 PM load-in, so adding it must take minutes and must not disturb the other two. If it never connects, two cameras still work.
5. **The recording is as complete as possible:** the recorded mix, plus each camera on its own if the machine can carry it (measure it), plus a card recording inside each camera as backup, plus the sound-board feed. Christian's phrase on Dec 7 was three separate angles; Daniel's was "a little smoother on the capture side".
6. **Off for this show:** live streaming, photos, flip books.

## Starting point to test first (standard OBS, may need little or no new code)
A fullscreen projector pointed at its own scene ("SCREEN": animation layer above a live camera layer) on the HDMI output, while the Program scene ("REC") is what records. Hiding the animation source in SCREEN shows the live camera and never touches REC. Prove this in real OBS before writing anything bigger. Check what happens to the projector if the HDMI display drops and comes back, and after an OBS restart.

## Facts
- Venue: Sanderson Centre, Brantford. Christian Mascia opens for Practically Hip.
- 5:00 PM load-in, 5:30 soundcheck, 6:30 stage dark, 8:00 show call, 8:30 doors, 9:00 opening remarks, **9:15 to 10:15 PM Christian's set**. Daniel leaves home at 4:05 PM.
- Station: 6 ft table by the mixing board, stereo XLR and power from the board, **HDMI from the station to the onstage screen**.
- Christian's Tail 2 sits on a tripod at the side of the stage for close-ups. An HDMI line from there to the station was asked for on Dec 7 and Dec 28; no answer in Gmail as of today. Plan for the network path (RTSP) and treat HDMI as the bonus. He does not think his has the paid NDI upgrade. He brings his own SD card and tripod.
- He uses his own wireless headset mic (Shure GLXD4+, 2.4 and 5.8 GHz). Check our Wi-Fi channel plan against that.
- Dec 7 plan with Christian: "the background animation thing up and cutting to the camera occasionally", and his poster on screen as people walk in. The poster has not arrived by email. (Correction Dec 30: it arrived Dec 9 from Jeff Russo; saved as assets/show-poster-jeff-dec9.pdf; it spells the name "Masica" and lists 9:20 PM.)
- No human camera operator is planned; Daniel runs it alone from the station.

## Files
- Animation, opened and checked today: `/mnt/sata/bulk/BroadcastBuddy/2026-12-31-magic-show/assets/mascia-bg-v2.mp4` (1920x1080, 30 fps, 30 s loop, "Magic Mascia, Live at the Sanderson Centre", Crown logo). It has an audio track: make sure it never reaches the house or the recording. Original: Google Drive folder "MagicMascia". Put new bulk files in that same folder on SATA.
- April films, same Drive folder: MMRoamer, MMTripod, MMWide. The April live mix (`H:\MagicMascia\2026-04-20 18-36-02.mkv`) shows the old problem, but drive H is not mounted on SPYBALLOON or FIRMAMENT right now.
- Already built, extend it: Tail 2 capture, dock, presets, tracking, exposure, mic meter, Xbox control, two-camera support (June 24, July 4), December 13 show support folder.

## Machine
DART ran the December 13 show. Tailscale shows it offline for 14 days, so Daniel has been asked to turn it on. Until then build and test on isolated OBS on FIRMAMENT, as on December 13, without taking his focus. On DART make a new OBS profile and scene collection; leave the 7 Attitudes ones as they are. Back up before installing.

## Working rules
- Follow the repo's CLAUDE.md and ~/projects/docs/DONE-CHECKLIST.md. Written plan in docs/plans first (short), search live and dormant code before adding anything.
- Order: item 1 and 2 first, then 3, then 4, then 5. A working screen and a clean recording beat a third camera.
- Target: 1 to 3 proven tonight, everything installed and rehearsed on DART by noon Thursday. Work through the night; report each step to Daniel as it lands, in plain English, pictures through `shot-approve`.
- Proof for item 1: record at least 5 minutes on real OBS while flipping the screen 10 times, then watch the recording and show frames of the screen output and the recording side by side.
- Finish with a one-page on-site sheet for his phone: cables, power-on order, how to add Christian's camera, the one button, and what to do if a camera or the screen drops.
- From 5:00 PM Thursday the show machine is untouchable unless Daniel says otherwise.
