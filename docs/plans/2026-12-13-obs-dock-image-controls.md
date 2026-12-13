# Tail 2 image controls in OBS

1. Reuse the dock’s Tail 2 address and the existing camera REST definitions. Verify that the main process reads camera state on open and validates every write and read-back.
2. Add a one-click Image dialog with exposure, white balance and color controls. Confirm that Auto and Manual reveal only their available controls, existing camera controls stay visible, and the dialog fits the narrow dock.
3. Build and exercise the real dock in isolation through mode changes, rejected settings and camera reconnect. Verify the actual Tail 2 off air before calling the station ready.
