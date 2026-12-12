# OBS dock redesign implementation

The operator can confirm 4K capture is saving, recall a camera preset, and find the latest flip book in the first dock view. The approved Astra 6.3 design is in `/mnt/sata/bulk/BroadcastBuddy/2026-12-12-astra-ux/`. Tower references are D-2, D-10, and D-15.

1. Reuse one capture status poll, capture configuration form, and exact-frame player in the OBS dock and companion settings. Verify both surfaces display actual capture and feed status and the companion retains its original settings.
2. Match the approved dock layout using the existing commands. Verify show controls and alert count, all eight presets, Invert Y, gamepad guide, capture settings, and ready, processing, failed, and empty flip book states.
3. Build and check the real companion behind its loopback authentication. Verify a flip book and exact-frame export from an isolated local capture library. Review the browser rendering at 300, 390, and 1440 px. Keep DART out of the implementation and checks.
