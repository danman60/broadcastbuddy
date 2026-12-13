// Windows x64 module for OBS 32 and the bundled OBS Browser panel API v3.
#define WIN32_LEAN_AND_MEAN
#include <winsock2.h>
#include <ws2tcpip.h>
#include <windows.h>
#include <iphlpapi.h>
#include <bcrypt.h>
#include <cstring>
#include <filesystem>
#include <string>
#include <vector>

class QWidget;
class QCefCookieManager;
class QCefWidget;

// The first five entries of obs-browser's QCef v3 interface. Its implementation
// and widget ownership stay in obs-browser. Build with MSVC, like Windows OBS.
struct QCef {
  virtual ~QCef() = default;
  virtual bool init_browser() = 0;
  virtual bool initialized() = 0;
  virtual bool wait_for_browser_init() = 0;
  virtual QCefWidget *create_widget(QWidget *, const std::string &, QCefCookieManager *) = 0;
};

bool registerPacedTail2();
void unregisterPacedTail2();
std::string handleStreamControl(const char *request);
void streamPresetEvent(int event);

namespace {
constexpr int finished_loading = 26;
constexpr int frontend_exit = 17;
constexpr DWORD api_version = (32u << 24) | (2u << 16) | 1u;
constexpr char dock_id[] = "broadcastbuddy-camera-photos";
HMODULE plugin_module;
UINT_PTR timer;
QCef *browser_panel;
bool dock_added;
bool paced_source_registered;
HANDLE readiness_pipe = INVALID_HANDLE_VALUE;
HANDLE control_pipe = INVALID_HANDLE_VALUE;
HANDLE control_process;
ULONG control_pid;
HANDLE companion_process;
ULONG companion_pid;
std::wstring pipe_name;
std::wstring control_pipe_name;
UINT_PTR control_timer;
ULONGLONG control_connected_at;
bool control_replied;
unsigned dock_port;
int attempts;
std::string key;
using EventCallback = void (*)(int, void *);
using ToolsCallback = void (*)(void *);
using EventRegistration = void (*)(EventCallback, void *);
using AddDock = bool (*)(const char *, const char *, void *);
using AddTools = void (*)(const char *, ToolsCallback, void *);
using Log = void (*)(int, const char *, ...);

template<class T> T symbol(const wchar_t *dll, const char *name)
{
  return reinterpret_cast<T>(GetProcAddress(GetModuleHandleW(dll), name));
}

void log(const char *text)
{
  if (auto write = symbol<Log>(L"obs.dll", "blog"))
    write(300, "[BroadcastBuddy] %s", text);
}

std::string hex(const unsigned char *bytes, size_t size)
{
  std::string output;
  constexpr char alphabet[] = "0123456789abcdef";
  for (size_t i=0; i<size; ++i) {
    output += alphabet[bytes[i] >> 4];
    output += alphabet[bytes[i] & 15];
  }
  return output;
}

std::string random_key()
{
  UCHAR bytes[32];
  return BCryptGenRandom(nullptr, bytes, sizeof(bytes), BCRYPT_USE_SYSTEM_PREFERRED_RNG) == 0
    ? hex(bytes, sizeof(bytes)) : std::string{};
}

bool open_readiness_pipe()
{
  if (readiness_pipe != INVALID_HANDLE_VALUE) CloseHandle(readiness_pipe);
  const auto suffix = random_key();
  if (suffix.empty()) return false;
  pipe_name = LR"(\\.\pipe\BroadcastBuddyObs-)" + std::wstring(suffix.begin(), suffix.end());
  readiness_pipe = CreateNamedPipeW(pipe_name.c_str(), PIPE_ACCESS_DUPLEX | FILE_FLAG_FIRST_PIPE_INSTANCE,
      PIPE_TYPE_MESSAGE | PIPE_READMODE_MESSAGE | PIPE_NOWAIT | PIPE_REJECT_REMOTE_CLIENTS, 1, 128, 128, 0, nullptr);
  return readiness_pipe != INVALID_HANDLE_VALUE;
}

void close_control_pipe()
{
  if (control_timer) KillTimer(nullptr, control_timer);
  control_timer = 0;
  if (control_pipe != INVALID_HANDLE_VALUE) CloseHandle(control_pipe);
  if (control_process) CloseHandle(control_process);
  control_pipe = INVALID_HANDLE_VALUE;
  control_process = nullptr;
  control_pid = 0;
  control_connected_at = 0;
  control_replied = false;
}

void reset_control_client()
{
  DisconnectNamedPipe(control_pipe);
  control_connected_at = 0;
  control_replied = false;
}

void CALLBACK service_control_pipe(HWND, UINT, UINT_PTR, DWORD)
{
  if (control_pipe == INVALID_HANDLE_VALUE || !control_process) return;
  if (WaitForSingleObject(control_process, 0) != WAIT_TIMEOUT) return close_control_pipe();
  if (!control_connected_at) {
    // In nonblocking mode success arms the listener. A client is ready only after ERROR_PIPE_CONNECTED.
    if (ConnectNamedPipe(control_pipe, nullptr)) return;
    const auto error = GetLastError();
    if (error == ERROR_NO_DATA) reset_control_client();
    if (error != ERROR_PIPE_CONNECTED) return;
    ULONG caller = 0;
    if (!GetNamedPipeClientProcessId(control_pipe, &caller) || caller != control_pid) return reset_control_client();
    control_connected_at = GetTickCount64();
  }
  if (GetTickCount64() - control_connected_at > 1'500) return reset_control_client();
  DWORD available = 0;
  if (!PeekNamedPipe(control_pipe, nullptr, 0, nullptr, &available, nullptr)) return reset_control_client();
  if (control_replied || !available) return;
  char request[1'024]{};
  DWORD count = 0;
  if (available >= sizeof(request) || !ReadFile(control_pipe, request, sizeof(request) - 1, &count, nullptr) ||
      !count || std::memchr(request, '\0', count)) {
    return reset_control_client();
  }
  try {
    auto result = handleStreamControl(request);
    result += '\n';
    DWORD written = 0;
    if (result.size() > 4'096 || !WriteFile(control_pipe, result.data(), static_cast<DWORD>(result.size()), &written, nullptr) ||
        written != result.size()) return reset_control_client();
    control_replied = true;
  } catch (...) {
    reset_control_client();
  }
}

bool open_control_pipe()
{
  close_control_pipe();
  const auto suffix = random_key();
  if (suffix.empty()) return false;
  control_pipe_name = LR"(\\.\pipe\BroadcastBuddyObsControl-)" + std::wstring(suffix.begin(), suffix.end());
  control_pipe = CreateNamedPipeW(control_pipe_name.c_str(), PIPE_ACCESS_DUPLEX | FILE_FLAG_FIRST_PIPE_INSTANCE,
      PIPE_TYPE_MESSAGE | PIPE_READMODE_MESSAGE | PIPE_NOWAIT | PIPE_REJECT_REMOTE_CLIENTS, 1, 4'096, 1'024, 0, nullptr);
  return control_pipe != INVALID_HANDLE_VALUE;
}

template<class Table>
bool owns_listening_port(unsigned port, ULONG family)
{
  DWORD size = 0;
  GetExtendedTcpTable(nullptr, &size, FALSE, family, TCP_TABLE_OWNER_PID_LISTENER, 0);
  if (!size) return false;
  std::vector<unsigned char> buffer(size);
  if (GetExtendedTcpTable(buffer.data(), &size, FALSE, family, TCP_TABLE_OWNER_PID_LISTENER, 0) != NO_ERROR)
    return false;
  const auto *table = reinterpret_cast<const Table *>(buffer.data());
  for (DWORD i=0; i<table->dwNumEntries; ++i) {
    const auto &row = table->table[i];
    if (row.dwOwningPid == GetCurrentProcessId() && ntohs(static_cast<u_short>(row.dwLocalPort)) == port)
      return true;
  }
  return false;
}

struct WebSocketSettings {
  unsigned port;
  std::string password;
};

WebSocketSettings websocket_settings()
{
  const auto module = symbol<void *(*)(const char *)>(L"obs.dll", "obs_get_module");
  const auto config_path = symbol<char *(*)(void *, const char *)>(L"obs.dll", "obs_module_get_config_path");
  const auto load = symbol<void *(*)(const char *)>(L"obs.dll", "obs_data_create_from_json_file");
  const auto release = symbol<void (*)(void *)>(L"obs.dll", "obs_data_release");
  const auto free = symbol<void (*)(void *)>(L"obs.dll", "bfree");
  const auto read_port = symbol<long long (*)(void *, const char *)>(L"obs.dll", "obs_data_get_int");
  const auto read_password = symbol<const char *(*)(void *, const char *)>(L"obs.dll", "obs_data_get_string");
  if (!module || !config_path || !load || !release || !free || !read_port || !read_password)
    return {};
  auto *websocket = module("obs-websocket");
  if (!websocket) return {};
  auto *path = config_path(websocket, "config.json");
  auto *config = path ? load(path) : nullptr;
  if (path) free(path);
  if (!config) return {};
  const auto stored = read_port(config, "server_port");
  const auto *secret = read_password(config, "server_password");
  const std::string password = secret ? secret : "";
  release(config);
  const unsigned port = stored > 0 && stored <= 65535 ? static_cast<unsigned>(stored) : 4455;
  if (!owns_listening_port<MIB_TCPTABLE_OWNER_PID>(port, AF_INET) &&
      !owns_listening_port<MIB_TCP6TABLE_OWNER_PID>(port, AF_INET6)) return {};
  return {port, hex(reinterpret_cast<const unsigned char *>(password.data()), password.size())};
}

std::filesystem::path companion_path()
{
  wchar_t override_path[32768];
  DWORD length = GetEnvironmentVariableW(L"BROADCASTBUDDY_OBS_COMPANION", override_path, 32768);
  if (length && length < 32768) return override_path;
  wchar_t module_path[32768];
  length = GetModuleFileNameW(plugin_module, module_path, 32768);
  if (length && length < 32768) {
    auto base = std::filesystem::path(module_path).parent_path().parent_path().parent_path();
    auto bundled = base / L"data" / L"companion" / L"BroadcastBuddy.exe";
    std::error_code ec;
    if (std::filesystem::is_regular_file(bundled, ec)) return bundled;
  }
  wchar_t program_files[32768];
  length = GetEnvironmentVariableW(L"ProgramFiles", program_files, 32768);
  if (length && length < 32768)
    return std::filesystem::path(program_files) / L"BroadcastBuddy" / L"BroadcastBuddy.exe";
  return {};
}

bool companion_ready()
{
  if (dock_port) return true;
  if (readiness_pipe == INVALID_HANDLE_VALUE) return false;
  if (!ConnectNamedPipe(readiness_pipe, nullptr) && GetLastError() != ERROR_PIPE_CONNECTED)
    return false;
  char bytes[128];
  DWORD count = 0;
  if (!ReadFile(readiness_pipe, bytes, sizeof(bytes), &count, nullptr)) return false;
  const std::string reply(bytes, count);
  const auto prefix = key + ":";
  if (reply.rfind(prefix, 0) != 0) return false;
  const auto port = reply.substr(prefix.size());
  if (port.empty() || port.size() > 5 || port.find_first_not_of("0123456789") != std::string::npos) return false;
  dock_port = static_cast<unsigned>(std::stoul(port));
  if (!dock_port || dock_port > 65535) { dock_port = 0; return false; }
  companion_pid = 0;
  if (!GetNamedPipeClientProcessId(readiness_pipe, &companion_pid)) { dock_port = 0; return false; }
  companion_process = OpenProcess(SYNCHRONIZE, FALSE, companion_pid);
  CloseHandle(readiness_pipe);
  readiness_pipe = INVALID_HANDLE_VALUE;
  return true;
}

bool start_companion()
{
  if (key.empty()) key = random_key();
  if (key.empty() || !open_readiness_pipe()) return false;
  const auto executable = companion_path();
  if (executable.empty()) return false;
  const auto target = websocket_settings();
  auto command = L"\"" + executable.wstring() + L"\" --obs-plugin-key=" +
      std::wstring(key.begin(), key.end()) + L" --obs-plugin-parent=" + std::to_wstring(GetCurrentProcessId()) +
      L" --obs-plugin-pipe=" + pipe_name + L" --obs-plugin-ws-port=" + std::to_wstring(target.port);
  if (open_control_pipe()) command += L" --obs-plugin-control-pipe=" + control_pipe_name;
  if (!target.password.empty())
    command += L" --obs-plugin-ws-password=" + std::wstring(target.password.begin(), target.password.end());
  wchar_t profile[32768];
  const DWORD profile_length = GetEnvironmentVariableW(L"BROADCASTBUDDY_OBS_PROFILE", profile, 32768);
  if (profile_length && profile_length < 32768)
    command += L" --user-data-dir=\"" + std::wstring(profile) + L"\"";
  STARTUPINFOW startup{};
  PROCESS_INFORMATION process{};
  startup.cb = sizeof(startup);
  if (!CreateProcessW(executable.c_str(), command.data(), nullptr, nullptr, FALSE, 0,
                      nullptr, executable.parent_path().c_str(), &startup, &process)) {
    close_control_pipe();
    log("Companion launch failed. Check that the companion is installed alongside the plugin.");
    return false;
  }
  CloseHandle(process.hThread);
  if (control_pipe != INVALID_HANDLE_VALUE) {
    control_process = process.hProcess;
    control_pid = process.dwProcessId;
  } else CloseHandle(process.hProcess);
  return true;
}

void stop_timer()
{
  if (timer) KillTimer(nullptr, timer);
  timer = 0;
}

bool show_attached_dock(QCefWidget *widget)
{
  const auto window = symbol<void *(*)(const void *)>(L"Qt6Widgets.dll", "?window@QWidget@@QEBAPEAV1@XZ");
  const auto dock_type = symbol<const void *>(L"Qt6Widgets.dll", "?staticMetaObject@QDockWidget@@2UQMetaObject@@B");
  const auto cast = symbol<void *(*)(const void *, void *)>(L"Qt6Core.dll", "?cast@QMetaObject@@QEBAPEAVQObject@@PEAV2@@Z");
  const auto set_floating = symbol<void (*)(void *, bool)>(L"Qt6Widgets.dll", "?setFloating@QDockWidget@@QEAAX_N@Z");
  const auto is_floating = symbol<bool (*)(const void *)>(L"Qt6Widgets.dll", "?isFloating@QDockWidget@@QEBA_NXZ");
  const auto show = symbol<void (*)(void *)>(L"Qt6Widgets.dll", "?show@QWidget@@QEAAXXZ");
  if (!window || !dock_type || !cast || !set_floating || !is_floating || !show) return false;
  auto *dock = cast(dock_type, window(widget));
  if (!dock) return false;

  // OBS registers this late-created dock hidden and floating by default.
  set_floating(dock, false);
  show(dock);
  return !is_floating(dock);
}

void CALLBACK attach_when_ready(HWND, UINT, UINT_PTR, DWORD)
{
  if (++attempts > 40) {
    stop_timer();
    log("Dock timed out waiting for OBS Browser or the companion.");
    return;
  }
  if (!browser_panel) {
    const auto version = symbol<int (*)()>(L"obs-browser.dll", "obs_browser_qcef_version_export");
    const auto create = symbol<QCef *(*)()>(L"obs-browser.dll", "obs_browser_create_qcef");
    if (!version || version() != 3 || !create) {
      stop_timer();
      log("OBS Browser panel API v3 is required.");
      return;
    }
    browser_panel = create();
    if (!browser_panel) return;
    browser_panel->init_browser();
  }
  if (!browser_panel->initialized() || !companion_ready()) return;
  stop_timer();
  if (control_pipe != INVALID_HANDLE_VALUE) control_timer = SetTimer(nullptr, 0, 50, service_control_pipe);
  const auto add = symbol<AddDock>(L"obs-frontend-api.dll", "obs_frontend_add_dock_by_id");
  const auto url = "http://127.0.0.1:" + std::to_string(dock_port) + "/#" + key;
  auto *widget = add ? browser_panel->create_widget(nullptr, url, nullptr) : nullptr;
  if (widget) {
    // QWidget::setMinimumSize(int, int) is exported by OBS's Qt 6 runtime.
    if (const auto min_size = symbol<void (*)(void *, int, int)>(L"Qt6Widgets.dll", "?setMinimumSize@QWidget@@QEAAXHH@Z"))
      min_size(widget, 330, 480);
  }
  dock_added = widget && add(dock_id, "BroadcastBuddy", widget);
  if (dock_added)
    log(show_attached_dock(widget) ? "Dock attached to OBS." : "Dock registered in the Docks menu.");
  else
    log("OBS could not register the dock.");
}

void start(void *)
{
  if (timer) return;
  if (dock_added) {
    if (companion_process && WaitForSingleObject(companion_process, 0) == WAIT_TIMEOUT) return;
    if (const auto remove = symbol<void (*)(const char *)>(L"obs-frontend-api.dll", "obs_frontend_remove_dock"))
      remove(dock_id);
    dock_added = false;
  }
  if (companion_process) CloseHandle(companion_process);
  companion_process = nullptr;
  dock_port = 0;
  key.clear();
  attempts = 0;
  if (start_companion()) timer = SetTimer(nullptr, 0, 500, attach_when_ready);
}

void on_event(int event, void *)
{
  streamPresetEvent(event);
  if (event == finished_loading) start(nullptr);
  if (event == frontend_exit) {
    close_control_pipe();
    stop_timer();
    if (readiness_pipe != INVALID_HANDLE_VALUE) CloseHandle(readiness_pipe);
    readiness_pipe = INVALID_HANDLE_VALUE;
  }
}
}

extern "C" {
__declspec(dllexport) uint32_t obs_module_ver() { return api_version; }
__declspec(dllexport) void obs_module_set_pointer(void *) {}
__declspec(dllexport) const char *obs_module_name() { return "BroadcastBuddy"; }

__declspec(dllexport) bool obs_module_load()
{
  GetModuleHandleExW(GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS | GET_MODULE_HANDLE_EX_FLAG_UNCHANGED_REFCOUNT,
                     reinterpret_cast<LPCWSTR>(&plugin_module), &plugin_module);
  const auto add_event = symbol<EventRegistration>(L"obs-frontend-api.dll", "obs_frontend_add_event_callback");
  const auto add_tools = symbol<AddTools>(L"obs-frontend-api.dll", "obs_frontend_add_tools_menu_item");
  if (!add_event || !add_tools) return false;
  paced_source_registered = registerPacedTail2();
  if (!paced_source_registered) log("Paced Tail 2 input is unavailable.");
  add_event(on_event, nullptr);
  add_tools("Start BroadcastBuddy dock", start, nullptr);
  return true;
}

__declspec(dllexport) void obs_module_unload()
{
  close_control_pipe();
  stop_timer();
  if (readiness_pipe != INVALID_HANDLE_VALUE) CloseHandle(readiness_pipe);
  readiness_pipe = INVALID_HANDLE_VALUE;
  if (companion_process) CloseHandle(companion_process);
  companion_process = nullptr;
  if (const auto remove = symbol<EventRegistration>(L"obs-frontend-api.dll", "obs_frontend_remove_event_callback"))
    remove(on_event, nullptr);
  if (paced_source_registered) unregisterPacedTail2();
}
}
