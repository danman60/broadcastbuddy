# BroadcastBuddy OBS plugin

1. Build a Windows x64 OBS 32 module that registers a BroadcastBuddy dock and starts the packaged companion. Verify OBS loads it and the dock connects on DART with a separate portable OBS profile.
2. Keep the existing XInput and 4K capture services active with OBS in front. Reuse the flip-book panel in the dock. Verify recording state, 4K status, frame stepping and export through the dock.
3. Package the module and companion together. Test the package path, record actual hardware availability, and keep the portable profile for rehearsal.

The dock uses OBS Browser. The companion handles camera control, disk I/O and encoding outside OBS. OBS WebSocket controls OBS and supplies recording boundaries. The operator chooses the Tail 2 address and archive folder once.

## DART acceptance

- DART OBS 32.2.1 loaded the Windows x64 DLL in its portable profile. An unelevated OBS launched the bundled companion, registered the native dock, and authenticated through a per-launch named pipe. The dock rejected requests without its key.
- The native dock connected to the portable WebSocket port owned by that OBS process. **Add camera to OBS scene** created the media source. A saved Tail 2 recording supplied a software-encoded camera fixture. OBS recorded and the dock reported live archive writes, then opened a 666-frame flip book. The dock saved displayed frame 2 as a 3840×2160 JPEG. Its SHA-256 matched independent extraction on DART.
- DART's XInput helper started and Windows listed the Xbox hardware. The live Tail 2 and controller movement still require a physical rehearsal. The production OBS profile and installed BroadcastBuddy were left in place.
- The standalone app package still has its original elevation setting. The OBS add-on packages an as-invoker companion, MSVC DLL, FFmpeg and native dependencies together.

## Build checklist

| Check | Result |
| --- | --- |
| 1–3 UI and actions | Native Windows OBS Browser dock loaded. Exercised add-source, recording-driven status, automatic flip book, frame stepping and direct JPEG export. Checked the dock at its narrow native width. |
| 4 permissions | The loopback controls rejected an unauthenticated request. No cloud roles or login in this change. |
| 5–6 empty and failure | A new staged profile loaded with an empty library. Diagnosed the staged ASAR native unpacking and portable OBS output path, then reran. |
| 7–8 logs | Read the Windows OBS, Qt/CEF and companion results. The dock connected to the test OBS instance. |
| 9 checks | Native MSVC build, Electron build, renderer types and diff checks passed. Main has the same three Supabase WebSocket errors reproduced on clean HEAD. No lint script. |
| 10–14 data and release | Fixture and test capture paths were isolated. No cloud or production DB changes. The ZIP was staged separately and passed its archive CRC check. |
| 15 and 19 exposure | The dock binds to a random loopback port and a Windows named pipe announces readiness. Control requires a launch key. Only the OBS port owned by the launching process is selected. |
| 16 screenshots | Reviewed the native dock capture and sent the live 4K status screenshot through shot-approve. |
| 17 outstanding | Live Tail 2 and physical gamepad movement require rehearsal. |
| 18 teaching | Operator setup ships in the ZIP README. |

## DART regular installation

- Installed to `C:\ProgramData\obs-studio\plugins\broadcastbuddy` from the verified ZIP and matched the installed DLL, companion executable, ASAR and FFmpeg hashes against the extracted package.
- The installed OBS 32.2.1 and its bundled companion loaded on DART with authenticated OBS WebSocket. In a temporary test profile with the show profile's 44.1 kHz sample rate, OBS recorded a replay of a real Tail 2 clip. The dock showed live 4K saving, produced a 608-frame flip book and exported displayed frame 2 as a 3840×2160 JPEG with the same SHA-256 as direct extraction.
- Reopened regular OBS with the Full profile and Elvis26 collection. OBS WebSocket confirmed the selected profile and collection and both outputs idle. The Tail 2 USB RTSP address did not answer and XInput reported the Xbox controller disconnected. Physical tests are still pending.
