# OBS dock broadcast connection and viewer alerts

This exists so the operator can see the selected broadcast destination and spot a viewer reporting a stream problem while working in any dock tab.

1. Extend the authenticated CommandCentered audience response with a destination match for the selected StreamStage show. The OBS companion reads the destination over a private local pipe and sends a keyed proof of the RTMP URL and key. The browser receives the match result and connection state. Compare with the enabled Cloudflare input’s current credentials. Check matching and mismatching show keys, missing proof, denied tenant and older clients.
2. Keep one audience poll running in the OBS dock and preserve the operator’s show selection. Add the show title and live connection to the main alerts alongside a compact chat preview. Test waiting, live, reconnecting, wrong destination, expired status and switching shows at 250, 390 and 1440 px. Match the existing dock using Tower D-2 and L-105.
3. Flag viewer reports about sound, blurry or missing picture, and stalled playback. Keep flagged messages visible with the original text and available in the Event chat list. Check that positive and resolved comments are excluded and that message text renders as text.
4. Build the OBS companion and stage the paired CommandCentered update. Verify using an isolated operator session. The live show station and production service stay read-only during this work.
