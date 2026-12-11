# Built-in paced Tail 2 input

1. Register the verified paced input from the BroadcastBuddy OBS module. Reuse the existing source ID so saved scenes keep their settings. Build the regular plugin against OBS 33.0.3 and check that it loads in OBS with no launcher or external source DLL.
2. Detect the OBS source on a normal launch. If an installed show collection still contains the older BroadcastBuddy Media Source, feed it from the same camera process. New camera sources added through the dock use the built-in input when present. Check that adding the first paced input reopens the feed only while both OBS outputs are idle.
3. Verify the cold start off air on DART and the video, camera audio relay, archive and photo export with a local fixture. DART's available disk is below its 4K reserve, so leave both show outputs idle. Preserve the DART show settings and the previous installation.

## Verified build and fixture

- The combined Windows x64 plugin compiled with MSVC against the OBS 33.0.3 headers. The Electron build and renderer typecheck passed. The main typecheck retains the three baseline WebSocket TS2322 errors in `ccRelay.ts` and `chatBridge.ts`.
- The local RTSP fixture delivered paced NV12 video and PCM audio while FFmpeg wrote 3840×2160 at 60 fps. The resulting 241-frame browse copy and index agreed, and its indexed JPEG matched sequential extraction byte for byte.
- The first DART cold start used normal OBS startup and restored the paced video and audio sockets in one camera process. Its 20-second picture test measured 601 distinct samples and zero gaps over 55 ms. The older trial DLL and previous companion were preserved in a backup outside the plugins folder.
- The final companion produced the same 20-second result before the Recital scene was saved. OBS reverted the program-scene selection after closing, so the Recital source and scene were saved with OBS closed and the collection backed up. The final normal launch reopened directly on Recital. The paced input is enabled and locked, and both openers and the Sunday destination remain in place.
- The last cold start coincided with the Tail 2 USB network adapter dropping from Windows. The built-in module registered and listened on both relay ports, and the companion continued retrying the camera. The live-picture proof is from the earlier normal launch. DART had 9.76 GiB free, so the local 4K archive remained paused.
