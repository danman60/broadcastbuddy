# Invert Y in the OBS dock

1. Add a checkbox beside the existing controller guide and persist it through the authenticated dock endpoint. Read the stored value when the dock opens or regains focus. Verify the control while the dock is narrow and reject invalid input.
2. Send the changed boolean to the companion renderer. Update its existing settings state so the current controller mapping reads the new value without reopening OBS or moving preferences to a second store.
3. Build the Windows companion, verify the checkbox and persistence in the packaged dock, and test left-stick tilt on DART with the same axis pulse in each setting. Restore the previous pad preference after the test.
