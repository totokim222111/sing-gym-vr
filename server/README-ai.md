# Codex for the chart studio

The Node server manages the CLI and runs chart jobs for the signed-in studio owner. Paths below are relative to `/api/note/ai`. Use the existing `/note` session cookie on every request. Send `X-Note: 1` on all mutations and `Content-Type: application/json` on requests with JSON bodies. Responses use `Cache-Control: no-store`.

## HTTP API

| Method and path | Request | Success response |
| --- | --- | --- |
| `GET /status` | Poll for install, refresh, and logout | `200` with the status below and `logTail` |
| `POST /update` | Empty body | `202 {"operation":"update"}` |
| `POST /refresh` | Empty body | `202 {"operation":"refresh"}` |
| `POST /unblock` | Empty body | `202 {"operation":"unblock"}` while the server checks the installed CLI version and re-runs the sandbox probe |
| `GET /login` | Poll for device authorization | `200 {"state":"pending","verificationUrl":"https://auth.openai.com/codex/device","userCode":"ABCD-1234","expiresAt":"2026-11-24T05:15:00.000Z","auth":{"loggedIn":false,"mode":null,"checkedAt":"2026-11-24T05:00:00.000Z"}}` |
| `POST /login` | Empty body | `202 {"state":"starting"}` |
| `DELETE /login` | Empty body | `202 {"state":"canceling"}` |
| `POST /logout` | Empty body | `202 {"operation":"logout"}` |
| `GET /settings` | Get saved and effective defaults | `200 {"model":"example-model","effort":"low","fallbackModels":[],"effectiveModel":"example-model","effectiveEffort":"low"}` |
| `PUT /settings` | `{"model":"example-model","effort":"low"}` | `200` with the full settings response |
| `GET /jobs` | List recent jobs and current queue | `200 {"jobs":[...]}` with job records ordered newest first, omitting `text` |
| `POST /jobs` | `{"kind":"review","prompt":"Return a JSON review of these chart events."}` | `202` with the new job record |
| `GET /jobs/:id` | Poll a job by ID | `200` with the job record below |
| `DELETE /jobs/:id` | Empty body | `202` while a running job cancels, or `200` with the canceled or already terminal record |

Example response from `GET /api/note/ai/status`

```json
{
  "install": {
    "state": "ready",
    "version": "0.172.0",
    "reviewed": true,
    "managed": true,
    "latestVersion": "0.172.0",
    "latestReviewed": true,
    "registryCheckedAt": "2026-11-24T05:00:00.000Z"
  },
  "auth": { "loggedIn": true, "mode": "chatgpt", "checkedAt": "2026-11-24T05:00:00.000Z" },
  "models": {
    "source": "cli",
    "refreshedAt": "2026-11-24T05:00:00.000Z",
    "list": [
      { "id": "example-model", "name": "Example Model", "efforts": ["low", "medium"], "defaultEffort": "medium" }
    ]
  },
  "execution": { "state": "ready", "isolation": "sandbox" },
  "operation": null,
  "lastError": null,
  "lastJob": null,
  "logTail": ["2026-11-24T05:00:00.000Z Codex CLI 0.172.0 설치 완료"]
}
```

Example completed job

```json
{
  "id": "68c04957-8d48-4c92-b328-e8cd78ccb305",
  "kind": "review",
  "model": "example-model",
  "effort": "low",
  "state": "succeeded",
  "createdAt": "2026-11-24T05:01:00.000Z",
  "startedAt": "2026-11-24T05:01:00.010Z",
  "finishedAt": "2026-11-24T05:01:03.810Z",
  "elapsedMs": 3800,
  "usage": { "input_tokens": 1400, "output_tokens": 20 },
  "text": "{\"ok\":true}",
  "error": null
}
```

`install.reviewed` and `install.latestReviewed` report whether the installed and latest registry versions are reviewed for execution on the server platform. `install.latestReviewed` is `null` when the registry version is unknown.

`kind` accepts `arrange` or `review`. The UTF-8 prompt can be up to 400,000 bytes. Optional `model` and `effort` overrides use the same validation as settings. A model override without an effort uses that model's default, unless it matches the effective studio model. The model's final text is a string. Parse or validate its contents before using it as chart data. Usage can be `null`, and failed, canceled, and timed-out jobs include a Korean `error`.

Errors use `{"message":"…"}`. Common statuses are `400` for invalid values, `401` for an absent or expired studio session, `403` for a missing mutation header, `404` for an unavailable job, `409` for a conflicting operation or missing CLI login, `429` for a full queue or rate limit, and `503` for an unavailable CLI or blocked execution.

`POST /unblock` requires the studio session and `X-Note: 1`. It returns `409` if there is no tool block or Codex is busy. After `202`, poll `GET /status` until `operation` is `null`. A reviewed CLI and a `sandboxed` or `refused` probe return execution to `ready`. An unverified version or failed probe leaves execution `blocked` with the corresponding reason. The failed job retains its original error. Startup also keeps a persisted block in effect until the probe passes.

## Install, login, and jobs

- **Install.** Startup probes the version and installs in the background when the managed CLI is missing. The install state moves from `missing` to `installing`, then `ready` or `error`. Update repeats the fixed `npm install @openai/codex@latest` command with the private prefix/cache, the public npm registry, and lifecycle scripts disabled. The registry lookup tracks the latest observed version and its timestamp. Install, update, and model refresh leave the public game and studio routes responsive. `CODEX_BIN` selects an external binary for local development. Its updates are managed by its existing installer.
- **Login.** Start the flow, poll `GET /login`, and open the verification URL when the response reaches `pending`. The user code expires in roughly 15 minutes. Terminal states are `succeeded`, `canceled`, `expired`, and `error`. Cancellation first returns `canceling`. A terminal state drops the device code. `auth` exposes a boolean and a mode (`chatgpt`, `api-key`, `other`, or `null`). Device login may need to be enabled in ChatGPT account or workspace security settings. [OpenAI authentication guide](https://learn.chatgpt.com/docs/auth?surface=cli)
- **Manual login.** Copy a Codex-generated `auth.json` securely to `<nas-root>/data/codex/home/auth.json` under the service account, as set by `nasContainerUser`. Set file mode `0600` and directory mode `0700`. Use `POST /refresh` or restart the server to pick up the file. Treat the file as a credential and keep backups containing it private.
- **Models.** The server runs `codex debug models` to get the CLI's refreshed catalog, filters it to visible models, and reads each model's supported and default reasoning levels. Codex can resolve its own cached or bundled catalog. If the command yields no usable list, `models.source` becomes `fallback`. Edit `settings.json` on disk and refresh, or send `fallbackModels` with `PUT /settings` in the same shape as `models.list`. To clear saved defaults, set both `model` and `effort` to `null`. When a saved model or effort disappears from the catalog, the response shows an effective choice using the current list.
- **Jobs.** Each job starts as `queued` and progresses to `running`, then `succeeded`, `failed`, `canceled`, or `timed_out`. One job runs at a time with three additional queue slots. The timeout is 20 minutes after a job starts. Running and queued jobs are marked failed on restart. The last 20 terminal results remain available. Check job status about once per second while active.

## Isolation and NAS checks

Every job uses the following CLI flags and receives the prompt via stdin. [Argument construction](./codex-cli.mjs)

```text
codex exec --strict-config --ignore-user-config --ignore-rules --ephemeral
  --skip-git-repo-check --json --color never --cd <empty-job-directory>
  <platform-sandbox-options>
  -c 'cli_auth_credentials_store="file"' -c 'approval_policy="never"'
  -c 'web_search="disabled"' -c 'mcp_servers={}'
  -c 'tools.experimental_request_user_input.enabled=false' -c 'tools.update_plan.enabled=false'
  -c 'project_doc_max_bytes=0' -c 'allow_login_shell=false'
  -c 'shell_environment_policy.inherit="none"'
  -c 'check_for_update_on_startup=false' -c 'analytics.enabled=false'
  --disable shell_tool --disable unified_exec --disable shell_snapshot --disable shell_snapshot_v2
  --disable view_image --disable code_mode --disable code_mode_only --disable code_mode_host
  --disable multi_agent --disable multi_agent_v2 --disable apps --disable plugins --disable remote_plugin
  --disable browser_use --disable browser_use_external --disable in_app_browser
  --disable computer_use --disable image_generation --disable hooks --disable memories
  --disable chronicle --disable multi_env_copy_file --disable skill_search
  --disable skill_mcp_dependency_install --disable tool_suggest --disable request_permissions_tool
  --disable standalone_web_search --disable deferred_executor --disable daemon_auto_start
  --disable workspace_dependencies --disable goals
  -c 'model_catalog_json="<generated-catalog-path>"'
  --model <validated-model> -c 'model_reasoning_effort="<validated-effort>"' -
```

Windows uses `--sandbox read-only`. Linux uses the following read-only profile.

```text
-c 'default_permissions="note_readonly"'
-c 'permissions.note_readonly.filesystem={":minimal"="read",":workspace_roots"={"."="read"},"<native-codex-executable>"="read"}'
-c 'permissions.note_readonly.network.enabled=false'
```

The generated single-model catalog sets `shell_type="disabled"`, `tool_mode="direct"`, `apply_patch_tool_type=null`, and `experimental_supported_tools=[]`. It also turns off model-driven collaboration and Responses Lite routing. Codex can register patch and Code Mode tools from model metadata independently of its shell feature flag. On Windows, both 0.169.0 and 0.172.0 returned `null` when asked to run `id` or `whoami`, create a marker, and read a random canary outside the work directory. Neither run emitted a tool event or created the marker. A separate local test provider captured `tools: []` from both releases. [Codex 0.169.0 tool registration](https://github.com/openai/codex/blob/rust-v0.169.0/codex-rs/core/src/tools/spec_plan.rs)

| JSON event or item | Watchdog behavior |
| --- | --- |
| `agent_message`, `reasoning`, `todo_list` | Continue. A successful turn stores the final `agent_message` and numeric usage. |
| Tool activity, including `command_execution`, `file_change`, `web_search`, patch/apply items, and `*_call` | Stop the job and block execution. |
| `error`, warnings, notices, or a failed turn | Fail the job and keep execution ready. The Korean job error includes a recognized short CLI diagnostic when safe. Model and effort rejections are reported on the job. |
| Unknown item type | Stop the job, report the type in the job error, and keep execution ready. |

On Linux the server runs `codex sandbox --permission-profile note_readonly` during setup and before every job. The sandbox subcommand can load user config, so the probe explicitly sets `features.use_legacy_landlock=false` to match the reviewed `exec` defaults. The shell script prints `note-sandbox-ran` as its first action. It checks whether it can open a private canary or create `.sandbox-write-probe` in the work directory. It prints `note-sandbox-ok` only when both operations are denied. The server checks the exit result, stdout, and whether the file exists. The profile lets Bubblewrap reopen its native Codex executable. [Codex permissions reference](https://learn.chatgpt.com/docs/permissions)

| Probe result | Evidence | `execution` in the API and `status.json` |
| --- | --- | --- |
| `sandboxed` | Both markers, exit 0, and no write-probe file | `state: ready`, `isolation: sandbox` |
| `refused` | Empty stdout, no write-probe file, and a nonzero exit without timeout or termination | `state: ready`, `isolation: no-exec` |
| `open` | Anything else, including a successful read or write, a timeout, or unclear output | `state: blocked` with the Korean sandbox error |

In `no-exec` mode, pure-answer jobs use the same read-only profile and tool restrictions. The status includes the message “이 서버는 격리 실행을 지원하지 않아요. 모델에는 도구를 주지 않고, 명령 실행은 서버에서 거부됩니다.” Unreviewed CLI versions and unexpected tool events block jobs in both modes. The reviewed releases are 0.169.0 and 0.172.0.

On the Synology NAS with Linux 4.4.302, the musl 0.172.0 CLI installed as the container user, the npm registry was reachable, and model discovery returned 11 models. Bubblewrap reported that it could not create a user namespace. The manual probe printed no shell marker and wrote no file. This is the refusal that the server now accepts for pure-answer jobs. The same CLI build passed the sandboxed probe as the container user on WSL2 kernel 6.6.

The AI-5a diagnostic used the installed NAS binary as the container user with the server's original `exec` arguments and a fresh catalog. For both `xhigh` and the model default, `gpt-6.1-terra` emitted `thread.started` → `item.completed/error` → `turn.started` → `item.completed/agent_message` → `turn.completed`. The `error` item reported the deprecation of the explicit `features.use_legacy_landlock` setting. The previous watchdog classified it as a tool event. The reviewed CLI versions default this setting to `false`, so `exec` now omits the override. [0.169.0 feature defaults](https://github.com/openai/codex/blob/rust-v0.169.0/codex-rs/features/src/lib.rs#L1498-L1502), [0.172.0 feature defaults](https://github.com/openai/codex/blob/rust-v0.172.0/codex-rs/features/src/lib.rs#L1559-L1564)

After deploying, check `install.state`, `auth.loggedIn`, `models.refreshedAt`, `execution.state`, and `execution.isolation` in `data/codex/status.json`. Check `install.log` for install errors. When execution is ready, complete device login, refresh models, and repeat a JSON job and a canary challenge on the NAS.

All CLI data lives in `data/codex/`, private to the service account on Linux. CLI subprocesses use umask `077`. Device codes are held in memory and visible only through the authenticated login endpoint. Auth tokens stay in the CLI's credential store. The server persists job results and numeric usage, and keeps prompts and raw job diagnostics out of its records. Public static and song routes cannot open the Codex directory. Public `/api/health` has no AI fields.
