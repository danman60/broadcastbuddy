# Event monitoring in the BroadcastBuddy OBS dock

1. Expose a read-only audience snapshot using a dedicated CommandCentered credential restricted to StreamStage. Return the selected show, recent chat, and Cloudflare’s live status and concurrent viewer count for that show’s input.
2. Add a compact Event tab with distinct show selection, Cloudflare status, live viewer count, and recent chat. Keep the five standard OBS docks and camera controls available. Preserve the selected show when the operator switches dock tabs and pause background polling.
3. Verify credentials stay in the companion, each show is isolated, failed reads never show a false zero, and the dock opens the selected buyer watch page for authorized playback checks. The morning preset watcher continues to use its verified package.

Production uses a dedicated `BROADCAST_BUDDY_AUDIENCE_API_KEY` on CommandCentered and the matching `obs-event-monitor.key` in the station companion's private user-data directory. The main process reads this file directly. Set `dockAudienceEventId` to the CommandCentered event ID when the station is provisioned without a loaded package. The watch button opens the buyer route where the browser uses its buyer access.
