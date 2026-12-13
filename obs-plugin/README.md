# BroadcastBuddy for OBS

Windows x64 with OBS Browser and OBS WebSocket enabled. The built-in paced camera is verified on OBS 33.0.3. Open OBS normally. BroadcastBuddy starts its bundled companion and places the controls under Docks → BroadcastBuddy.

1. Extract the package. With OBS closed, run `install.ps1` in an administrator PowerShell, then open OBS.
2. Open the BroadcastBuddy dock. Save the Tail 2 PTZ host, choose the 4K capture folder, and enable capture. Use a drive with room for about 115 GB per recorded hour.
3. Select **Add camera to OBS scene**. Use the same camera source in each scene. OBS handles show audio and recording. Use the Xbox gamepad while OBS has focus.
4. Start recording in OBS. **4K photos saving** confirms the camera archive is writing. After Stop, open the flip book in the dock, step to a frame, and choose **Save 4K photo**. The JPEG goes in **Photos** inside the capture folder.

For a single camera, both sticks pan. The left stick tilts and the right stick zooms up or down. Use **Invert Y (left-stick tilt)** to reverse the tilt direction.

See the [canonical video and flipbook pipeline](../docs/VIDEO-FLIPBOOK-PIPELINE.md) for the verified low-delay setup, disk sizing, and rehearsal method.

To build the Windows package, set `OBS_SOURCE_DIR` to an OBS Studio 33.0.3 source checkout and run `npm run dist:obs-plugin`. The OBS headers are a build dependency. The packaged add-on contains the built-in camera source.

With one PTZ, the left stick pans and tilts. Push the right stick up to zoom in and down to zoom out. Start toggles Auto, and A/B/X/Y recall presets 1–4. Open **Settings → Camera → Xbox Controller** in the companion to invert vertical tilt.

For additional BroadcastBuddy controls, choose **More BroadcastBuddy controls** in the dock.

The main dock shows Cloudflare’s connection for the selected show and flags viewer reports about audio, picture, and playback. Select the chat preview to open the Event tab. In that tab, **Full** sets the stream to 1080p at 9,000 kbps and **Slim** sets it to 720p at 4,000 kbps. Choose the mode while OBS outputs are idle. The modes use Advanced Output with CBR and a separate recording encoder.

Run `npm run dist:obs-plugin` on a Windows MSVC x64 build host. It builds the module and companion and writes `release/BroadcastBuddy-OBS.zip`. The package uses the normal Windows privilege level when OBS starts the companion.
