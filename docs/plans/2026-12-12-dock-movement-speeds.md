# Single-camera movement speeds in the OBS dock

The operator can set gamepad pan, tilt and zoom speeds from the Gamepad section of the dock. Use the approved Astra dock style and preserve the controller guide and Invert Y.

1. Save all three speed limits as one optional setting in the companion. Validate the same native ranges at the dock and server. Profiles without an override inherit the existing stick cap for pan and tilt, and 4 for right-stick zoom. Restore defaults removes the override. Confirm settings survive a restart.
2. Deliver changes to the running controller through its existing renderer settings store. Check that either horizontal stick uses the pan cap, left vertical uses the tilt cap and existing inversion, and right vertical uses the zoom cap. Keep the existing dual-camera and on-screen controls.
3. Verify the built dock with an isolated companion, including keyboard editing, validation, reset, and persisted readback. Record the actual commands from simulated gamepad input. Review the 300 px and 390 px dialog and desktop layout. DART installation needs its own validation.
