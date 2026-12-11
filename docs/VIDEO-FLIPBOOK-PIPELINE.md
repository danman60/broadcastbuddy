# Canonical video and flipbook pipeline

## Camera and OBS

- One OBSBOT Tail 2 running firmware 7.2.14.1. The wired USB network adapter carries RTSP over TCP. The rehearsal used HEVC Main, 3840×2160 at 60 fps and a camera setting of 121 Mbps.
- One FFmpeg process opens the camera. It copies the 4K video into 10-second MKV pieces and decodes the same input on CUDA. Scale to 1920×1080, keep 60 fps in the local relay, and send NV12 to the native OBS input over loopback TCP. The camera audio uses its own local PCM relay. The show mic plugs into the Tail 2 mic input. The mic was disconnected for this rehearsal.
- The native input uses a six-frame queue. It waits for five frames at startup and consumes two 60 fps frames per OBS tick. This keeps OBS at 1080p30 while absorbing uneven arrivals. OBS handles the H.264 1080p30 stream and recording.
- The paced source is built into the BroadcastBuddy OBS plugin. Open OBS normally and use the **Recital** scene in the 7 Attitudes collection on DART. The plugin starts its companion and uses the installed OBS source. The existing 11 AM and 2:30 PM opener scenes and show destinations are retained.

## Recording and photo export

1. Confirm that the dock shows 4K capture armed and that OBS has a live picture. One process should hold the camera RTSP connection.
2. Start the OBS recording. The dock changes to **4K photos saving** while the full-resolution camera pieces are being written.
3. Stop the recording. BroadcastBuddy assembles the pieces around the recording window with a five-second margin on each side. It builds a 1080p60 browsing copy and an index to the original 4K frames. The photo export decodes the selected frame from the 4K original and saves a 3840×2160 JPEG.
4. Reserve 10 GiB of free disk space plus room for the raw pieces, OBS recording and flipbook outputs. DART measured about 51.5 GiB/hour for pieces and 8.5 GiB/hour for the OBS recording. Before assembling a book, the app checks for 10 GiB plus 1.2 times the size of the matching pieces. The current relay also writes pieces while OBS is idle. At its reserve it restarts with live video and pauses archive writes.

## Acceptance method

Run OBS off air. Stream to a receiver bound to localhost and record alongside it. Verify 1080p30 in both output files. Record OBS render and encoder misses, the source's frame spacing from the native input, and the dock's 4K saving status. Measure six zooms from command to first visible movement and restore the original zoom. After Stop, open the generated 4K60 master, check the index frame count, and compare the saved JPEG against an independent extraction of the same source frame. Restore the saved show destination and recording directory. Verify them with both outputs idle.

DART verified on December 10, 2026. The private run lasted 100 seconds at 1080p30 with 3,005 encoded frames, zero encoder skips and zero render misses. The source showed 600 distinct frames in 20 seconds with zero gaps over 55 ms. Six zooms measured 385–457 ms, median 424 ms. The 6,881-frame 4K60 flipbook finished 141 seconds after Stop and its exported JPEG matched the independent extraction byte for byte.

The retained implementation, OBS DLL, companion ASAR, launch helper, SHA-256 manifest and test logs are under `/mnt/sata/bulk/BroadcastBuddy/canonical-video-flipbook/`. The baseline ASAR is SHA-256 `d082d38267bd838f2624b448d0c46fce2b76a0bee677113dec05d7c39c1004c6`. The paced Windows x64 OBS DLL is SHA-256 `af8d9b678eab455b7590080c81595998ad648d782f743f26b7cca06e9627d8fc`.

The native source type remains `bb_direct_frame_trial` so saved source references survive the upgrade. The decoded-video relay uses TCP `127.0.0.1:29761` and the camera-audio relay uses TCP `127.0.0.1:29762`. Build the combined plugin against the OBS Studio 33.0.3 libobs headers. The saved rehearsal artifacts also include the original launcher and separate DLL for comparison and rollback.

The original controller-enabled trial companion is retained as `direct-frame-controller-companion.asar`, SHA-256 `64e95cef0dc7c701e627c9383880031b2ec545081d1831578c6d62432a39a0cd`. The combined-plugin build and verification logs are under `/mnt/sata/bulk/BroadcastBuddy/built-in-paced-camera/`.

## CompSync Electron rehearsal

Use the same single camera reader, full-resolution archive and paced OBS input as the baseline. Verify the existing CompSync Electron app and its own recording boundaries. Keep the stream running continuously while starting and stopping short recordings. Verify that completed recordings build their own flipbooks while the next recording and the normal CompSync encoding jobs run. Track the private receiver, per-recording frame coverage, queue depth and completion time, CPU/GPU load, memory, and disk headroom. Check that the JPEG matches the indexed 4K frame for multiple routines. Use an isolated test event and localhost streaming. Coordinate exclusive use of DART OBS and its camera with BroadcastBuddy.
