# Tail 2 capture and photo flip book

The operator uses one Tail 2 to feed the OBS show and create full-resolution stills from the same take.

1. Adapt CompSync's single RTSP pull. Stream-copy the camera video into local segments and deliver a 1080p30 MPEG-TS feed to OBS. Check both outputs come from the same pull and OBS retains its own audio and stream settings.
2. Associate the settled OBS recording events with the local 4K capture and store the job on disk. Check an OBS recording started and stopped in OBS appears alongside its browse copy and survives a BroadcastBuddy restart.
3. Encode a 1080p60 browse copy with one output frame per original frame. The operator scrubs, steps by one frame, and exports a native JPEG. Check a known frame exports to the same image with the same source dimensions.
4. Show live 4K writes in the existing OBS dock. Check the status follows archive growth and switches to building the flip book when OBS stops.
5. Verify the local flow using a test feed. On the show station, verify camera input, OBS audio, a stream/recording, and an exported photo in the same rehearsal before use.

BroadcastBuddy uses one OBS recording per flip book. Capture is opt-in and takes an explicit local folder. The first implementation keeps source segments for recovery and exports photos locally. CompSync's notes describe online pick fulfillment as a separate integration.

## Local verification

- One FFmpeg input produced 3840×2160 at 60 fps in the capture file and 1920×1080 at 30 fps on loopback UDP. The local test used software encoding. The Windows show feed uses NVENC as in CompSync.
- Both 60 and 59.94 fps source fixtures mapped all 60 frames to a 60-frame browse copy. The JPEG saved from Electron matched direct FFmpeg extraction at the selected frame byte for byte.
- Two recordings started and stopped through a separate local OBS produced ready flip books with 352 and 830 browse frames. Each book retained the path OBS returned. The camera segments were test fixtures.
- The Electron picker loaded at 1440 and 390 px with equal settings viewport and scroll widths. Tested playback source, frame stepping, native save dialog, renderer reload, and invalid URL and UDP port.
- Build and renderer typecheck passed. Main typecheck reproduced the same three existing Supabase WebSocket errors on clean HEAD. No lint script is configured.
- Live test: a software-encoded camera fixture drove real segment writes while local OBS recorded. The dock received ready, saving and processing states. The resulting 746-frame book played and stepped in Electron. Four later indexed photo exports matched sequential extraction byte for byte.
- The Windows Tail 2, NVENC, live OBS program with show audio, and the weekend installation await rehearsal.

## Build checklist

| Check | Result |
| --- | --- |
| 1–2 desktop and narrow viewport | Pass in desktop Electron at 1440 and 390 px. A phone install is outside this desktop workflow. |
| 3 controls | Partial. Exercised frame navigation and export. Native folder picker and the failed-job retry button were inspected in code only. |
| 4 login and roles | N/A. Desktop operator screen has no account roles. |
| 5 empty data | Pass. An empty capture folder showed the empty-library message. |
| 6 failures and retry | Invalid RTSP protocol and UDP port were rejected. A missing camera caused an isolated feed retry while OBS recording continued. |
| 7–8 logs and playback errors | Local app and OBS logs read. The fixture had known startup warnings and recording and flip-book completion were logged. Video loaded without a media error. |
| 9 build, typecheck, lint | Build and renderer typecheck passed. Three pre-existing main errors verified against clean HEAD. No lint script. |
| 10–12 data, debug, production DB | Media fixtures stayed in isolated test data. No debug logging added or production DB changes. |
| 13–14 deployment and backup | Versioned source changes. The Windows updater and DART installation are separate release steps. |
| 15 and 19 secrets and data access | Credentials stay in desktop settings. Archive files stay local. The protocol serves only the fixed browse MP4 for a ready book. N/A for account, cloud, and payment checks. |
| 16 screenshots | Reviewed Electron screenshots at 1440 and 390 px and sent the desktop screenshot through shot-approve. |
| 17 remaining verification | Rehearse Windows Tail 2, OBS show audio, and an exported photo from the same recording. |
| 18 operator teaching | Setup instructions included in Settings → OBS. No client handover in this change. |

The local archive starts at the first overlapping segment boundary. If OBS disconnects before BroadcastBuddy receives the stop time, the book reports that interruption and preserves the original camera segments.

The OBS dock shows 4K PHOTOS SAVING only after observing a growing archive while OBS is recording. At a 10 GiB free-space reserve, the input restarts in OBS-only mode and the dock reports that 4K archive writes have paused. The reserve also protects space from flip-book assembly. Source segments use sequential filenames and media-reported durations.
