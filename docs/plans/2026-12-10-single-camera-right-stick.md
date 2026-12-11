# Single-camera right-stick pan

1. Extend the existing gamepad mapping. Horizontal movement on either stick pans the single camera. If both sticks request pan, use the stronger movement and favor the left stick on a tie. Keep the right stick vertical zoom and left stick invert option. Check the existing speed limit, deadzone, axis lock and two-camera behavior.
2. Update the existing dock guide and settings copy. Build the renderer and verify the guide in the installed dock at a narrow width.
3. Apply the renderer to DART's existing paced feed build while OBS is off air. Enable Invert Y in the dock. Verify that it persists, that actual controller input pans left and right on the right stick, and that zoom and inverted tilt still move the camera. Confirm OBS is idle again with the same show profile and live feed.

## Results

- The build and renderer typecheck passed. The main-process typecheck still reports the three existing WebSocket TS2322 errors in `ccRelay.ts` and `chatBridge.ts`. The existing dock guide fit at 390 px and Invert Y remained checked after reload.
- A virtual Xbox controller on the DART desktop moved the physical camera. Right-stick pan shifted stable picture features by 25 px and 17 px in opposite directions. With inversion on, left-stick tilt shifted stable features vertically by 15 px and 12 px in opposite directions. Right-stick zoom went from 1.1× to 1.2×, held on release, and returned to 1.1×. The stock controller helper was restored. The first simulation from SSH had no view of the expected first XInput slot, so the successful test used the Windows desktop session.
- The companion installer preserved the verified paced capture and preload files. At handoff, OBS was idle on DanceRecitalBB and Recital Direct Frame Trial with the camera archive armed. BroadcastBuddy released its 3060 lease before CompSync took ownership of the next rehearsal.
