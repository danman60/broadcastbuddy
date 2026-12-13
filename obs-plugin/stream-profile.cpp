#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>
#include <obs.h>
#include <util/config-file.h>
#include <util/bmem.h>
#include <array>
#include <filesystem>
#include <memory>
#include <string>
#include <string_view>

namespace {
constexpr char section[] = "AdvOut";
constexpr char backup_ext[] = "bb-preset-bak";
long long stream_revision = 0;
long long profile_revision = 0;
ULONGLONG stream_transition_at = 0;
std::string previous_stream_error;

template<class T> T frontend(const char *name)
{
  return reinterpret_cast<T>(GetProcAddress(GetModuleHandleW(L"obs-frontend-api.dll"), name));
}

void fail(obs_data_t *response, const char *message)
{
  obs_data_set_bool(response, "ok", false);
  obs_data_set_string(response, "error", message);
}

bool active_output(void *result, obs_output_t *output)
{
  if (!obs_output_active(output)) return true;
  *static_cast<bool *>(result) = true;
  return false;
}

using ObsOutput = std::unique_ptr<obs_output_t, decltype(&obs_output_release)>;

ObsOutput streaming_output()
{
  const auto get_output = frontend<obs_output_t *(*)()>("obs_frontend_get_streaming_output");
  return ObsOutput(get_output ? get_output() : nullptr, obs_output_release);
}

bool outputs_busy()
{
  using Active = bool (*)();
  const auto stream = frontend<Active>("obs_frontend_streaming_active");
  const auto record = frontend<Active>("obs_frontend_recording_active");
  const auto replay = frontend<Active>("obs_frontend_replay_buffer_active");
  const auto virtual_camera = frontend<Active>("obs_frontend_virtualcam_active");
  bool active = false;
  obs_enum_outputs(active_output, &active);
  if (stream_transition_at) {
    const auto output = streaming_output();
    const auto *error = output ? obs_output_get_last_error(output.get()) : nullptr;
    const bool failed = error && *error && previous_stream_error != error;
    if (failed || GetTickCount64() - stream_transition_at >= 30'000) stream_transition_at = 0;
  }
  return active || stream_transition_at || !stream || !record || !replay || !virtual_camera ||
    stream() || record() || replay() || virtual_camera();
}

struct ProfileValue {
  const char *name;
  bool exists;
  std::string value;
};

constexpr std::array profile_fields{"RescaleRes", "RescaleFilter", "Rescale"};
using ProfileValues = std::array<ProfileValue, profile_fields.size()>;
using ObsData = std::unique_ptr<obs_data_t, decltype(&obs_data_release)>;

ProfileValue read_value(config_t *config, const char *name)
{
  const auto *value = config_get_string(config, section, name);
  return {name, config_has_user_value(config, section, name), value ? value : ""};
}

void restore_values(config_t *config, const ProfileValues &values)
{
  for (const auto &value : values) {
    if (value.exists) config_set_string(config, section, value.name, value.value.c_str());
    else config_remove_value(config, section, value.name);
  }
}

struct Profile {
  config_t *config{};
  std::filesystem::path pending;
  std::string encoder;
};

Profile current_profile()
{
  const auto get_config = frontend<config_t *(*)()>("obs_frontend_get_profile_config");
  const auto get_path = frontend<char *(*)()>("obs_frontend_get_current_profile_path");
  auto *config = get_config ? get_config() : nullptr;
  std::unique_ptr<char, decltype(&bfree)> profile_path(get_path ? get_path() : nullptr, bfree);
  if (!config || !profile_path) return {};
  const auto folder = std::filesystem::u8path(profile_path.get());
  return {config, folder / "broadcastbuddy-stream-preset.pending", (folder / "streamEncoder.json").u8string()};
}

bool clear_pending(const Profile &profile)
{
  std::error_code error;
  std::filesystem::remove(profile.pending, error);
  return !error;
}

void restore_missing_file(const std::filesystem::path &file)
{
  std::error_code error;
  if (std::filesystem::exists(file, error) || error) return;
  auto backup = file;
  backup += ".";
  backup += backup_ext;
  std::filesystem::copy_file(backup, file, error);
}

bool save_pending(const Profile &profile, const ProfileValues &previous, long long bitrate)
{
  ObsData pending(obs_data_create(), obs_data_release);
  for (const auto &value : previous) {
    if (value.exists) obs_data_set_string(pending.get(), value.name, value.value.c_str());
  }
  obs_data_set_int(pending.get(), "bitrate", bitrate);
  return obs_data_save_json_safe(pending.get(), profile.pending.u8string().c_str(), "tmp", nullptr);
}

bool recover_pending(const Profile &profile)
{
  std::error_code error;
  const bool exists = std::filesystem::exists(profile.pending, error);
  if (error || !exists) return !error;
  if (outputs_busy()) return false;
  ObsData pending(obs_data_create_from_json_file(profile.pending.u8string().c_str()), obs_data_release);
  ObsData encoder(obs_data_create_from_json_file_safe(profile.encoder.c_str(), backup_ext), obs_data_release);
  if (!pending || !encoder) return false;
  const auto bitrate = obs_data_get_int(pending.get(), "bitrate");
  if (bitrate <= 0) return false;

  ProfileValues previous{};
  for (size_t i = 0; i < profile_fields.size(); ++i) {
    const auto *field = profile_fields[i];
    previous[i] = {field, obs_data_has_user_value(pending.get(), field), obs_data_get_string(pending.get(), field)};
  }
  restore_values(profile.config, previous);
  if (config_save_safe(profile.config, "tmp", backup_ext) != CONFIG_SUCCESS) return false;
  if (obs_data_get_int(encoder.get(), "bitrate") != bitrate) {
    obs_data_set_int(encoder.get(), "bitrate", bitrate);
    if (!obs_data_save_json_safe(encoder.get(), profile.encoder.c_str(), "tmp", backup_ext)) return false;
  }
  return clear_pending(profile);
}

void stream_preset(obs_data_t *input, obs_data_t *response)
{
  const std::string_view desired = obs_data_get_string(input, "mode");
  if (!desired.empty() && desired != "full" && desired != "slim") return fail(response, "Choose Full or Slim.");
  if (!desired.empty() && (!obs_data_has_user_value(input, "profileRevision") ||
      obs_data_get_int(input, "profileRevision") != profile_revision)) {
    return fail(response, "OBS profile changed. Choose Full or Slim again.");
  }

  const auto profile = current_profile();
  auto *config = profile.config;
  if (!config) return fail(response, "OBS profile is unavailable.");
  if (!recover_pending(profile)) return fail(response, "OBS could not recover a previous stream mode change. Check Output settings.");
  const auto *output_mode = config_get_string(config, "Output", "Mode");
  const auto *record_encoder = config_get_string(config, section, "RecEncoder");
  if (!output_mode || std::string_view(output_mode) != "Advanced" || !record_encoder || !*record_encoder ||
      _stricmp(record_encoder, "none") == 0) return fail(response, "Stream modes need Advanced Output and a separate recording encoder.");
  if (config_get_bool(config, "Stream1", "EnableMultitrackVideo")) return fail(response, "Turn off Multitrack Video to use stream modes.");
  const auto get_service = frontend<obs_service_t *(*)()>("obs_frontend_get_streaming_service");
  const auto *service = get_service ? get_service() : nullptr;
  if (!service || std::string_view(obs_service_get_id(service)) != "rtmp_custom") {
    return fail(response, "Choose a Custom RTMP destination to use stream modes.");
  }

  obs_video_info video{};
  if (!obs_get_video_info(&video)) return fail(response, "OBS video settings are unavailable.");
  ObsData encoder(obs_data_create_from_json_file(profile.encoder.c_str()), obs_data_release);
  if (!encoder || std::string_view(obs_data_get_string(encoder.get(), "rate_control")) != "CBR") {
    return fail(response, "Save a CBR stream encoder in the OBS profile first.");
  }
  const bool busy = outputs_busy();
  const auto *stored_resolution = config_get_string(config, section, "RescaleRes");
  std::string resolution = config_get_uint(config, section, "RescaleFilter") && stored_resolution && *stored_resolution
    ? stored_resolution : std::to_string(video.output_width) + "x" + std::to_string(video.output_height);
  auto bitrate = obs_data_get_int(encoder.get(), "bitrate");
  if (bitrate <= 0) return fail(response, "Save a CBR stream bitrate in the OBS profile first.");
  if (!desired.empty()) {
    if (busy) return fail(response, "Stop OBS outputs before changing stream mode.");
    const unsigned target_width = desired == "full" ? 1920 : 1280;
    const unsigned target_height = desired == "full" ? 1080 : 720;
    if (video.output_width < target_width || video.output_height < target_height || video.output_width * 9 != video.output_height * 16) {
      return fail(response, "OBS output needs a 16:9 resolution at least as large as the selected stream mode.");
    }
    const bool rescale = video.output_width != target_width || video.output_height != target_height;
    const auto current_filter = config_get_uint(config, section, "RescaleFilter");
    const uint64_t filter = rescale ? (current_filter > 0 && current_filter <= OBS_SCALE_AREA ? current_filter : uint64_t{OBS_SCALE_BICUBIC})
                                    : OBS_SCALE_DISABLE;
    resolution = std::to_string(target_width) + "x" + std::to_string(target_height);
    const auto target_bitrate = desired == "full" ? 9000 : 4000;
    const ProfileValues previous{read_value(config, profile_fields[0]), read_value(config, profile_fields[1]), read_value(config, profile_fields[2])};
    if (!save_pending(profile, previous, bitrate)) return fail(response, "OBS could not prepare the stream mode change.");
    config_set_string(config, section, "RescaleRes", resolution.c_str());
    config_set_uint(config, section, "RescaleFilter", filter);
    config_set_bool(config, section, "Rescale", rescale);
    if (config_save_safe(config, "tmp", backup_ext) != CONFIG_SUCCESS) {
      restore_values(config, previous);
      restore_missing_file(profile.pending.parent_path() / "basic.ini");
      return fail(response, "OBS could not save the stream resolution.");
    }
    obs_data_set_int(encoder.get(), "bitrate", target_bitrate);
    if (!obs_data_save_json_safe(encoder.get(), profile.encoder.c_str(), "tmp", backup_ext)) {
      restore_missing_file(std::filesystem::u8path(profile.encoder));
      restore_values(config, previous);
      if (config_save_safe(config, "tmp", backup_ext) != CONFIG_SUCCESS) {
        restore_missing_file(profile.pending.parent_path() / "basic.ini");
        return fail(response, "OBS could not restore the previous stream resolution. Check Output settings.");
      }
      ObsData restored(obs_data_create_from_json_file(profile.encoder.c_str()), obs_data_release);
      if (restored && obs_data_get_int(restored.get(), "bitrate") == bitrate) clear_pending(profile);
      return fail(response, "OBS could not save the stream bitrate.");
    }
    bitrate = target_bitrate;
    if (!clear_pending(profile)) return fail(response, "OBS could not finish saving the stream mode. Reopen Output settings to verify it.");
  }

  obs_data_set_bool(response, "ok", true);
  obs_data_set_bool(response, "locked", busy);
  obs_data_set_string(response, "resolution", resolution.c_str());
  obs_data_set_int(response, "bitrate", bitrate);
  obs_data_set_int(response, "profileRevision", profile_revision);
  obs_data_set_string(response, "mode", resolution == "1920x1080" && bitrate == 9000 ? "full" :
    resolution == "1280x720" && bitrate == 4000 ? "slim" : "custom");
}

void stream_destination(obs_data_t *response)
{
  const auto get_output = frontend<obs_output_t *(*)()>("obs_frontend_get_streaming_output");
  const auto get_service = frontend<obs_service_t *(*)()>("obs_frontend_get_streaming_service");
  if (!get_output || !get_service) return fail(response, "OBS destination is unavailable.");
  std::unique_ptr<obs_output_t, decltype(&obs_output_release)> output(get_output(), obs_output_release);
  const bool streaming = output && obs_output_active(output.get());
  // Both service getters return a borrowed pointer. Keep the owning output alive while reading it.
  auto *service = streaming ? obs_output_get_service(output.get()) : get_service();
  ObsData service_settings(service ? obs_service_get_settings(service) : nullptr, obs_data_release);
  obs_data_set_bool(response, "ok", true);
  obs_data_set_bool(response, "streaming", streaming);
  obs_data_set_bool(response, "reconnecting", streaming && obs_output_reconnecting(output.get()));
  obs_data_set_int(response, "revision", stream_revision);
  if (service_settings) {
    obs_data_set_string(response, "server", obs_data_get_string(service_settings.get(), "server"));
    obs_data_set_string(response, "key", obs_data_get_string(service_settings.get(), "key"));
  }
}
}

std::string handleStreamControl(const char *request)
{
  ObsData input(obs_data_create_from_json(request), obs_data_release);
  ObsData response(obs_data_create(), obs_data_release);
  const std::string_view action = input ? obs_data_get_string(input.get(), "action") : "";
  if (action == "stream-preset") stream_preset(input.get(), response.get());
  else if (action == "stream-destination") stream_destination(response.get());
  else fail(response.get(), "Unknown stream request.");
  return obs_data_get_json(response.get());
}

void streamPresetEvent(int event)
{
  if ((event >= 0 && event <= 3) || event == 15) ++stream_revision;
  if (event == 15) ++profile_revision;
  if (event == 0 || event == 2) {
    stream_transition_at = GetTickCount64();
    const auto output = streaming_output();
    const auto *error = output ? obs_output_get_last_error(output.get()) : nullptr;
    previous_stream_error = error ? error : "";
  } else if (event == 1 || event == 3) stream_transition_at = 0;
  if (event == 15 || event == 26) {
    const auto profile = current_profile();
    if (profile.config && !recover_pending(profile)) blog(LOG_WARNING, "[BroadcastBuddy] Could not recover an unfinished stream mode change.");
  }
}
