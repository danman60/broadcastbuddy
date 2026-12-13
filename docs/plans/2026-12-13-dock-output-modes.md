# Full and Slim OBS stream modes

Full sets 1920 × 1080 at 9,000 kbps. Slim sets 1280 × 720 at 4,000 kbps. Use the active OBS profile’s Advanced Output streaming settings.

1. Add a private local request and run it on the OBS UI thread. Keep the show destination, recording encoder and recording resolution. Refuse changes while an OBS output is active and when recording shares the stream encoder. Snapshot the previous settings before writing so an interrupted update can be recovered. Check failed saves and restart recovery.
2. Show the saved mode and bitrate in the Event tab. Verify the native result and provide an explicit failure when OBS cannot apply it. The operator chooses the mode while off air.
3. Rehearse both modes in isolated OBS using a private loopback receiver. Confirm the received dimensions and bitrate, unchanged service and recording settings, and rejection while live or recording.
