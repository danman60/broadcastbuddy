# Tail 2 pipeline efficiency on DART

1. Measure the current feed and CUDA alternatives on the same saved 4K60 source and the FFmpeg binaries DART actually uses. Require a 1080p30 feed at the existing bitrate, matching archived video packets, and lower machine CPU. Check scaling quality against the same source.
2. Retest the best candidate with the live Tail 2, the OBS dock, 1080p30 NVENC outputs, and USB camera recovery. Test software decoding fallback through the same capture service. Validate an exact 4K frame export.
3. Benchmark hardware flip-book generation separately. Require a matching source timestamp index, the same displayed frame count, comparable visual quality, and an exact JPEG export. Check the load when OBS is still streaming and when a new recording starts. Keep the existing path wherever the hardware path increases the risk of frame loss or reduces fidelity.
4. Repeat the accepted configuration on DART and record CPU, GPU, OBS frame counts, timing, and disk usage. Keep the normal show profile in place for rehearsal. Publish the verified source and Windows package.

## First comparison

The bundled FFmpeg produced 360 decoded feed frames at 1920×1080, 30 fps with all four candidates. Software scaling used 45.8% of host CPU in the 12-second test. CUDA bicubic used 3.6%, CUDA bilinear 0.6%, and CUVID resize 0.9%. The two CUDA scale filters matched all 734 archived packets and timestamps. CUVID resize yielded 723 packets in that test and needs separate investigation before use.

With DART's PATH FFmpeg 8.1, the 10-second preview test used 42.1% of host CPU for the original software path, 40.0% for software with frame-rate conversion before scaling, and 0.36% and 0.39% across two CUDA bicubic runs. CUDA bicubic scored 0.993 SSIM against the software render. Each output decoded to 300 1080p frames at 30 fps. The software reference and both CUDA bicubic runs matched all 600 compressed 4K packets and their timestamps.

## Live camera and fallback

On December 8 at 9:32–9:34 a.m. ET, DART's isolated OBS streamed and recorded the live USB-networked Tail 2 at 1920×1080, 30 fps with NVENC and AAC. Host CPU fell from 80.0% average and 94.8% peak with software camera decoding to 21.9% average and 29.4% peak with CUDA. OBS encoded 889 stream frames with zero skipped and zero missed render frames. The resulting 2,784-frame flip book opened with a 1080p60 browse clip and exported a 4K JPEG matching an independent extraction from the original. Post-recording processing averaged 80.1% host CPU and the book became ready in 71.7 seconds. The regular OBS profile was outside the rehearsal.

At 9:37 a.m. ET, a test launcher supplied an invalid CUDA device ordinal to the real FFmpeg. BroadcastBuddy logged the hardware failure, restarted with software decoding and scaling, armed the 4K archive, and restored the camera picture in OBS.

At 9:45 a.m. ET, the private RTMP receiver restarted and OBS resumed streaming while the local recording continued. When the camera reader was interrupted, the 4K archive resumed within 4.9 seconds and both OBS outputs kept running. The interrupted book reported the capture gap and kept its camera segments.

## Flip-book benchmark

On the same 2,833 frames, the existing x264 proxy took 44.3 seconds and used 6.13 MB. The first GPU-only variant took 21.9 seconds, matched every source timestamp, and produced 54.58 MB. On a separate live pass, pacing a smaller GPU-only proxy to 45 source frames per second added no missed render frames or skipped stream frames across 644 output frames. Encoder utilization rose from 71% average to 94% average, with a 100% peak. That leaves little hardware encoder headroom for streaming and recording together.

With an average 1,038 kb/s target, the NVENC proxy produced 6.25 MB and scored 0.9949 SSIM against the existing proxy. CUDA decoding and scaling followed by x264 produced 6.31 MB and scored 0.9961 SSIM. Both matched all 2,833 source timestamps and exact 60 fps browse timing. The CUDA/x264 run took 31.5 seconds and used 78.4 CPU seconds versus 458.0 with the original x264 path. The implementation retains x264's adaptive CRF and paces the background decoder to 0.9× source time.

The packaged candidate completed a 2,211-frame flip book in 50.1 seconds after Stop Recording while streaming and starting the next recording. During 36.5 seconds of simultaneous streaming, recording, and book processing, OBS encoded 1,095 stream frames with zero additional skipped or missed frames. Host CPU averaged 33.5% and peaked at 45.4%. NVENC averaged 69.9% and peaked at 82%. NVDEC averaged 84.7% and peaked at 100%. These are short rehearsal results. The private stream and both recordings probed as 1080p30 with AAC, and a JPEG exported by selecting the finished book matched a direct 4K extraction. Forcing an invalid CUDA device on the second book exercised the software retry and produced a ready 2,902-frame book with a complete timestamp index.

The first overlap check read recording status before OBS reported the start. The rerun waited for the active status. The photo checker selected the finished first book explicitly because the dock initially selected the newer book while it was processing.

## Build checks

The Electron build and renderer typecheck passed. The main typecheck reported the same three TS2322 Supabase errors on the base revision and the candidate. The Windows ZIP passed CRC checks on all 412 entries. The installer and native plug-in binaries match the previous package, and the embedded ASAR hash matches the DART candidate. Changed paths are local camera media processing. The build introduced no service accounts, database changes, new operator controls, or credentials.
