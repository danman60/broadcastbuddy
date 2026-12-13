# OBS dock exposure compensation slider

1. Add a compact EV slider to Camera controls. Show the camera value and use the Tail 2’s supported positions. Check the layout at 250 and 330 px, including manual exposure.
2. Route slider changes through the existing image command queue. Confirm the camera applies the value and verify that a drag sends one write, keyboard steps work, and a failed write restores the confirmed value.
3. Build and test the combined Windows companion in isolation. Stage it for the next off-air DART update.
