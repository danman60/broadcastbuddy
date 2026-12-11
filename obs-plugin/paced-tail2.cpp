#define WIN32_LEAN_AND_MEAN
#include <winsock2.h>
#include <windows.h>
#include <obs.h>
#include <util/platform.h>

#include <array>
#include <atomic>
#include <cstring>
#include <mutex>
#include <thread>
#include <vector>

namespace {
constexpr uint16_t videoPort = 29761;
constexpr uint16_t audioPort = 29762;
constexpr uint32_t width = 1920;
constexpr uint32_t height = 1080;
constexpr size_t videoBytes = width * height * 3 / 2;
constexpr size_t queueCapacity = 6;
constexpr size_t startThreshold = 5;
constexpr unsigned audioRate = 48000;
constexpr unsigned audioFrames = 480;

struct Input {
  obs_source_t *source;
  std::atomic<bool> stopping{false};
  std::thread video;
  std::thread audio;
  std::mutex videoMutex;
  std::array<std::vector<uint8_t>, queueCapacity> frames;
  size_t head = 0;
  size_t queued = 0;
  bool playing = false;
  bool ticking = false;
  unsigned observed = 0;
  unsigned emptyTicks = 0;
  unsigned underfilledTicks = 0;
  unsigned overflowFrames = 0;
  unsigned slowArrivals = 0;
  uint64_t lastArrival = 0;
};

void disconnectVideo(Input *input) {
  const std::lock_guard<std::mutex> lock(input->videoMutex);
  input->queued = 0;
  input->head = 0;
  input->playing = false;
  input->lastArrival = 0;
  obs_source_output_video(input->source, nullptr);
}

bool waitReadable(SOCKET socket) {
  fd_set incoming;
  FD_ZERO(&incoming);
  FD_SET(socket, &incoming);
  timeval timeout{0, 150000};
  return select(0, &incoming, nullptr, nullptr, &timeout) > 0;
}

void receive(Input *input, uint16_t port, size_t bytes, void (*publish)(Input *, uint8_t *)) {
  const SOCKET listener = socket(AF_INET, SOCK_STREAM, IPPROTO_TCP);
  if (listener == INVALID_SOCKET) return;
  int enabled = 1;
  setsockopt(listener, SOL_SOCKET, SO_EXCLUSIVEADDRUSE, reinterpret_cast<char *>(&enabled), sizeof(enabled));
  sockaddr_in address{};
  address.sin_family = AF_INET;
  address.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
  address.sin_port = htons(port);
  if (bind(listener, reinterpret_cast<sockaddr *>(&address), sizeof(address)) != 0 || listen(listener, 1) != 0) {
    closesocket(listener);
    return;
  }
  std::vector<uint8_t> frame(bytes);
  while (!input->stopping.load()) {
    if (!waitReadable(listener)) continue;
    const SOCKET client = accept(listener, nullptr, nullptr);
    if (client == INVALID_SOCKET) continue;
    size_t filled = 0;
    while (!input->stopping.load()) {
      if (!waitReadable(client)) continue;
      const int count = recv(client, reinterpret_cast<char *>(frame.data() + filled),
                             static_cast<int>(frame.size() - filled), 0);
      if (count <= 0) break;
      filled += count;
      if (filled == frame.size()) {
        publish(input, frame.data());
        filled = 0;
      }
    }
    closesocket(client);
    if (port == videoPort && !input->stopping.load()) disconnectVideo(input);
  }
  closesocket(listener);
}

void queueFrame(Input *input, uint8_t *bytes) {
  const std::lock_guard<std::mutex> lock(input->videoMutex);
  const auto now = os_gettime_ns();
  if (input->lastArrival && now - input->lastArrival > 45000000)
    ++input->slowArrivals;
  input->lastArrival = now;
  if (input->queued == queueCapacity) {
    input->head = (input->head + 1) % queueCapacity;
    --input->queued;
    ++input->overflowFrames;
  }
  auto &slot = input->frames[(input->head + input->queued) % queueCapacity];
  std::memcpy(slot.data(), bytes, videoBytes);
  ++input->queued;
}

void videoTick(void *opaque, float) {
  auto *input = static_cast<Input *>(opaque);
  const std::lock_guard<std::mutex> lock(input->videoMutex);
  if (!input->playing) {
    if (input->queued < startThreshold) return;
    input->playing = true;
  }
  if (++input->observed == 900) {
    blog(LOG_INFO, "[BB Direct] 900 ticks, empty=%u, one=%u, overflow=%u, arrivals over 45ms=%u",
         input->emptyTicks, input->underfilledTicks, input->overflowFrames, input->slowArrivals);
    input->observed = input->emptyTicks = input->underfilledTicks = input->overflowFrames = input->slowArrivals = 0;
  }
  if (!input->queued) {
    ++input->emptyTicks;
    return;
  }
  // OBS ticks at 30 Hz. Consume two frames from the 60 Hz relay and present
  // the second. The bounded backlog covers short bursts and limits delay.
  const auto consumed = input->queued >= 2 ? 2 : 1;
  if (consumed == 1) ++input->underfilledTicks;
  auto *bytes = input->frames[(input->head + consumed - 1) % queueCapacity].data();
  input->head = (input->head + consumed) % queueCapacity;
  input->queued -= consumed;
  obs_source_frame frame{};
  frame.data[0] = bytes;
  frame.data[1] = bytes + width * height;
  frame.linesize[0] = width;
  frame.linesize[1] = width;
  frame.width = width;
  frame.height = height;
  frame.format = VIDEO_FORMAT_NV12;
  frame.full_range = false;
  frame.timestamp = os_gettime_ns();
  video_format_get_parameters(VIDEO_CS_709, VIDEO_RANGE_PARTIAL, frame.color_matrix, frame.color_range_min, frame.color_range_max);
  obs_source_output_video(input->source, &frame);
}

void audioFrame(Input *input, uint8_t *bytes) {
  obs_source_audio frame{};
  frame.data[0] = bytes;
  frame.frames = audioFrames;
  frame.speakers = SPEAKERS_STEREO;
  frame.format = AUDIO_FORMAT_16BIT;
  frame.samples_per_sec = audioRate;
  frame.timestamp = os_gettime_ns();
  obs_source_output_audio(input->source, &frame);
}

void destroy(void *opaque) {
  auto *input = static_cast<Input *>(opaque);
  if (input->ticking) obs_remove_tick_callback(videoTick, input);
  input->stopping.store(true);
  if (input->video.joinable()) input->video.join();
  if (input->audio.joinable()) input->audio.join();
  delete input;
}

void *create(obs_data_t *, obs_source_t *source) {
  auto *input = new Input{source};
  obs_source_set_async_unbuffered(source, true);
  try {
    for (auto &frame : input->frames) frame.resize(videoBytes);
    input->video = std::thread(receive, input, videoPort, videoBytes, queueFrame);
    input->audio = std::thread(receive, input, audioPort, audioFrames * 2 * sizeof(int16_t), audioFrame);
    obs_add_tick_callback(videoTick, input);
    input->ticking = true;
  } catch (...) {
    destroy(input);
    return nullptr;
  }
  return input;
}

const char *name(void *) { return "BroadcastBuddy Paced Tail 2"; }
}

bool registerPacedTail2() {
  WSADATA data{};
  if (WSAStartup(MAKEWORD(2, 2), &data) != 0) return false;
  static obs_source_info info{};
  info.id = "bb_direct_frame_trial"; // Keep sources saved during the DART rehearsal.
  info.type = OBS_SOURCE_TYPE_INPUT;
  info.output_flags = OBS_SOURCE_ASYNC_VIDEO | OBS_SOURCE_AUDIO;
  info.get_name = name;
  info.create = create;
  info.destroy = destroy;
  obs_register_source(&info);
  return true;
}

void unregisterPacedTail2() { WSACleanup(); }
