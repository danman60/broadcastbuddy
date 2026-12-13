# Tail 2 tracking controls in OBS

1. Read and confirm the camera’s tracking mode and speed through the existing Tail 2 REST connection. Verify Off, Single and Group, and preserve the last camera-confirmed human mode when using Track or the gamepad toggle.
2. Make the tracking indicator open a compact dialog with mode, speed and custom pan and tilt. Keep the Auto Zoom control available. Verify the indicator follows changes from OBSBOT Center.
3. Build and test the dock in isolation, including camera rejection and reconnect. Stage the Windows package and wait for an off-air installation window.

Review follow-up. Track the selected endpoint through queued writes, remember modes per endpoint, and route panel tracking writes through the same queue. Verify USB default tracking can resume after Off. Check that the indicator follows an external mode change even when it returns to its previous value and that the open dialog reads speed again after reconnect.
