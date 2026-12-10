# Unified OBS dock and Tail 2 reader guard

## Goal

Use one BroadcastBuddy dock in OBS for the existing show controls, camera, Xbox guide, and 4K photos. An existing inactive direct input must not open a second Tail 2 reader when the plugin starts.

## Plan

1. Reuse the existing show controls inside the native dock. Keep the old dock endpoint available for other configured OBS setups. Confirm that lower thirds, Auto Director, voice, status, and alert acknowledgment still use the existing command handlers. Verify that the combined view is reachable at narrow dock width and that visual alerts remain visible while viewing the camera.
2. Before the native companion opens its Tail 2 reader, inspect OBS Media Sources using the same normalized RTSP host, port, and path. Stop an inactive duplicate and confirm OBS closed it before starting capture. If OBS is already showing that source, surface an operator message and retry without changing the source or interrupting an existing relay. Confirm standalone Electron keeps its current behavior.
3. Verify in OBS or its installed Media Source that an inactive duplicate no longer competes for the camera, that a visible direct source stays visible, and that a clean single-source setup starts normally. Verify controller instructions, 1080p preview, and 4K archive paths. Test the packaged dock in a real browser and record which checks require DART's native OBS. Install on DART when OBS is closed or an idle restart is approved.
