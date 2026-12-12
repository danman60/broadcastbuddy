# Protect OBS profile destinations

1. Keep each saved OBS profile authoritative through OBS connection, reconnection, session load and package import. Confirm the BroadcastBuddy stream fields still load for an operator who needs to sync them explicitly.
2. Display the active profile next to Sync Key → OBS. Require it to match immediately before the write and recheck on read-back. Fail safely while an output is active or if OBS cannot confirm the key and server.
3. Test with two real local OBS profiles and deliberately stale BroadcastBuddy settings. Check initial connect, switch, disconnect and reconnect, explicit sync to the intended profile, stale profile selection, and preservation of the other profile.
4. Repair and verify the two DART profiles off air against their respective Cloudflare inputs. Preserve private rollback files and avoid putting either production input on air during the check.
