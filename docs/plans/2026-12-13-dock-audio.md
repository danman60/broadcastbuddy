# Tail 2 audio on the OBS dock

This exists so the operator can see the Tail 2 mic and adjust its input volume from the main dock while working on the show.

1. Reuse the OBS connection’s meter events and identify the Tail 2 inputs by native source kind and the known Media Source names. Acceptance: only Tail 2 peaks reach the dock, and stale or inactive readings clear.
2. Expose the existing Tail 2 camera volume setting through the authenticated dock. Acceptance: the camera must confirm a valid 0–100 value, rejected writes restore the displayed setting, and no OBS mixer settings are changed.
3. Add two compact rows above the tab contents, using the existing dock styling and Tower D-2 and L-105. Acceptance: signal, volume and keyboard focus are readable at 250, 390 and 1440 px, and the volume applies once per gesture.
4. Rehearse against real OBS and the camera protocol fixture. Stage a Windows companion package for the next off-air install. Acceptance: real audio moves the meter, a disconnected signal clears it, and gain changes and failures are verified. The event station remains read-only during the show.
