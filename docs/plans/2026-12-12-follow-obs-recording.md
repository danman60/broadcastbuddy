# Follow OBS recording for the 4K archive

1. Keep the single camera reader running for the normal OBS source. Check that the picture keeps updating while OBS is idle and through recording start and stop.
2. Copy the compressed camera video to a local pipe and write a separate 4K original only during each OBS recording. Use a bounded in-memory lead-in to reach a decodable keyframe while the feed is already active. Stop archive writes on low space or write failure and keep the program feed alive.
3. Build a flipbook from the saved recording when requested. Keep support for previous jobs that used numbered camera segments. Verify start, pause, resume and stop, a camera interruption during recording, restart of the companion with saved recordings, and manual assembly with correct 4K stills. Keep the preview live while idle and avoid changing the show machine during isolated verification.
