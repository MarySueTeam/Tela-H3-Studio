# -*- coding: utf-8 -*-
"""Auto-discovery and unified chat adapter for local AI agents (CLI & local HTTP services)."""

from __future__ import annotations

import base64
from concurrent.futures import ThreadPoolExecutor
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
from tempfile import TemporaryDirectory
import threading
import time
from typing import Any

from fastapi import HTTPException
import requests

from studio.core.context import app_attr

LOCAL_AGENT_IDS: tuple[str, ...] = (
    "auto",
    "claude",
    "codex",
    "gemini",
    "opencode",
    "openclaw",
    "ollama",
    "lmstudio",
)
_DISCOVERY_PRIORITY: tuple[str, ...] = (
    "claude",
    "codex",
    "gemini",
    "opencode",
    "ollama",
    "lmstudio",
    "openclaw",
)
_VISION_HINT_RE = re.compile(r"(vl|llava|vision|minicpm|gemma3|pixtral|qwen2\.5-vl|qwen3-vl|moondream)", re.I)
_DATA_URI_RE = re.compile(r"^data:(image/[a-zA-Z0-9.+-]+);base64,(.+)$", re.S)
_MIME_EXT_MAP = {
    "image/jpeg": "jpg",
    "image/jpg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/gif": "gif",
}

_LOCAL_AGENT_CACHE_LOCK = threading.Lock()
_LOCAL_AGENT_CACHE: tuple[float, dict[str, Any]] | None = None
_LOCAL_AGENT_CACHE_TTL = 30.0

_CLI_SPECS: dict[str, dict[str, Any]] = {
    "claude": {
        "name": "Claude Code",
        "kind": "cli",
        "cmd": "claude",
        "models": ["sonnet", "opus", "haiku"],
        "supports_vision": True,
    },
    "codex": {
        "name": "OpenAI Codex CLI",
        "kind": "cli",
        "cmd": "codex",
        "models": ["gpt-5.4", "gpt-5.3-codex", "o4-mini"],
        "supports_vision": True,
    },
    "gemini": {
        "name": "Gemini CLI",
        "kind": "cli",
        "cmd": "gemini",
        "models": ["gemini-2.5-pro", "gemini-2.5-flash"],
        "supports_vision": True,
    },
    "opencode": {
        "name": "OpenCode CLI",
        "kind": "cli",
        "cmd": "opencode",
        "models": [],
        "supports_vision": True,
    },
}

_HTTP_SPECS: dict[str, dict[str, Any]] = {
    "ollama": {
        "name": "Ollama",
        "kind": "http",
        "base_url": "http://127.0.0.1:11434/v1",
        "probe_url": "http://127.0.0.1:11434/api/tags",
        "timeout": 0.6,
        "supports_vision": True,
    },
    "lmstudio": {
        "name": "LM Studio",
        "kind": "http",
        "base_url": "http://127.0.0.1:1234/v1",
        "probe_url": "http://127.0.0.1:1234/v1/models",
        "timeout": 0.6,
        "supports_vision": True,
    },
    "openclaw": {
        "name": "OpenClaw",
        "kind": "http",
        "base_url": "http://127.0.0.1:18789/v1",
        "probe_url": "http://127.0.0.1:18789/v1/models",
        "timeout": 0.5,
        "supports_vision": True,
    },
}


def invalidate_local_agent_cache() -> None:
    """Clears the cached local AI agent scan result."""
    global _LOCAL_AGENT_CACHE
    with _LOCAL_AGENT_CACHE_LOCK:
        _LOCAL_AGENT_CACHE = None


def normalize_llm_provider(raw: Any) -> str:
    return "local_agent" if str(raw or "").strip().lower() == "local_agent" else "api"


def normalize_local_agent_id(raw: Any) -> str:
    val = str(raw or "").strip().lower()
    return val if val in LOCAL_AGENT_IDS else "auto"


def _prefer_windows_binary(path_str: str) -> str:
    if not path_str:
        return ""
    p = Path(path_str)
    if p.suffix.lower() == ".ps1":
        for ext in (".exe", ".cmd"):
            sib = p.with_suffix(ext)
            if sib.is_file():
                return str(sib)
    return path_str


def _find_cli_binary(name: str) -> str:
    """Locates an installed CLI agent binary, preferring .exe/.cmd over .ps1 on Windows."""
    shutil_mod = app_attr("shutil", shutil)
    os_mod = app_attr("os", os)
    try:
        found = shutil_mod.which(name) or ""
    except Exception:
        found = ""
    if found:
        return _prefer_windows_binary(found)
    if os_mod.name == "nt":
        home = Path.home()
        appdata = os_mod.environ.get("APPDATA", "")
        localappdata = os_mod.environ.get("LOCALAPPDATA", "")
        candidates = [
            home / ".local" / "bin" / f"{name}.exe",
            home / ".local" / "bin" / f"{name}.cmd",
            Path(appdata) / "npm" / f"{name}.cmd" if appdata else None,
            Path(localappdata) / "Programs" / name / f"{name}.exe" if localappdata else None,
        ]
        for cand in candidates:
            if cand is not None and cand.is_file():
                return str(cand)
    return ""


def _cli_argv(exe: str, args: list[str]) -> list[str]:
    os_mod = app_attr("os", os)
    if os_mod.name == "nt" and exe.lower().endswith(".ps1"):
        return ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", exe, *args]
    return [exe, *args]


def _agent_subprocess_env() -> dict[str, str]:
    os_mod = app_attr("os", os)
    env = dict(os_mod.environ)
    env["PYTHONIOENCODING"] = "utf-8"
    env["NO_COLOR"] = "1"
    # Allow nested Claude Code invocations without triggering host session lock.
    env.pop("CLAUDECODE", None)
    env.pop("CLAUDE_CODE_ENTRYPOINT", None)
    return env


def _clean_version_line(raw: str) -> str:
    for line in (raw or "").splitlines():
        s = line.strip()
        if not s or s.upper().startswith("WARNING:"):
            continue
        return s[:64]
    return ""


def _trim_err_snippet(stderr: str, stdout: str) -> str:
    for raw in (stderr, stdout):
        lines = [ln.strip() for ln in (raw or "").splitlines() if ln.strip()]
        if lines:
            return " | ".join(lines[:2])[:180]
    return ""


def _probe_cli_agent(agent_id: str) -> dict[str, Any]:
    spec = _CLI_SPECS[agent_id]
    base: dict[str, Any] = {
        "id": agent_id,
        "name": spec["name"],
        "kind": "cli",
        "available": False,
        "status": "not_found",
        "version": "",
        "path": "",
        "base_url": "",
        "models": list(spec["models"]),
        "default_model": "",
        "supports_vision": bool(spec["supports_vision"]),
        "error": "",
    }
    exe = _find_cli_binary(spec["cmd"])
    if not exe:
        return base
    base["path"] = exe
    sub_mod = app_attr("subprocess", subprocess)
    os_mod = app_attr("os", os)
    kwargs: dict[str, Any] = {
        "capture_output": True,
        "text": True,
        "encoding": "utf-8",
        "errors": "replace",
        "timeout": 2.5,
        "env": _agent_subprocess_env(),
    }
    if os_mod.name == "nt":
        kwargs["creationflags"] = getattr(sub_mod, "CREATE_NO_WINDOW", 0)
    try:
        proc = sub_mod.run(_cli_argv(exe, ["--version"]), **kwargs)
    except Exception as exc:
        base["status"] = "broken"
        base["error"] = str(exc)[:120]
        return base
    if proc.returncode == 0:
        base["available"] = True
        base["status"] = "ready"
        base["version"] = _clean_version_line(proc.stdout or proc.stderr or "")
    else:
        base["status"] = "broken"
        base["error"] = _trim_err_snippet(proc.stderr or "", proc.stdout or "") or f"exit {proc.returncode}"
    return base


def _pick_preferred_model(models: list[str]) -> str:
    for m in models:
        if _VISION_HINT_RE.search(m):
            return m
    return models[0] if models else ""


def _probe_http_agent(agent_id: str) -> dict[str, Any]:
    spec = _HTTP_SPECS[agent_id]
    base: dict[str, Any] = {
        "id": agent_id,
        "name": spec["name"],
        "kind": "http",
        "available": False,
        "status": "not_found",
        "version": "",
        "path": "",
        "base_url": spec["base_url"],
        "models": [],
        "default_model": "",
        "supports_vision": bool(spec["supports_vision"]),
        "error": "",
    }
    req_mod = app_attr("requests", requests)
    try:
        resp = req_mod.get(spec["probe_url"], timeout=spec["timeout"])
    except Exception:
        return base
    if not getattr(resp, "ok", False):
        return base
    try:
        data = resp.json()
    except Exception:
        return base
    models: list[str] = []
    if agent_id == "ollama":
        raw_items = data.get("models") if isinstance(data, dict) else []
        models = sorted({str(m.get("name") or m.get("model") or "").strip() for m in (raw_items or []) if isinstance(m, dict)} - {""})
    else:
        raw_items = data.get("data") if isinstance(data, dict) else (data if isinstance(data, list) else [])
        models = sorted({str(m.get("id") or m.get("name") or "").strip() for m in (raw_items or []) if isinstance(m, dict)} - {""})
    base["models"] = models[:200]
    base["default_model"] = _pick_preferred_model(base["models"])
    if agent_id == "openclaw":
        base["available"] = True
        base["status"] = "ready"
        base["version"] = "local service"
    elif models:
        base["available"] = True
        base["status"] = "ready"
        base["version"] = f"{len(models)} models"
    else:
        base["status"] = "no_models"
        base["error"] = "no models loaded"
    return base


def _probe_single_agent(agent_id: str) -> dict[str, Any]:
    if agent_id in _CLI_SPECS:
        return _probe_cli_agent(agent_id)
    return _probe_http_agent(agent_id)


def discover_local_ai_agents(force: bool = False) -> dict[str, Any]:
    """Probes installed local AI CLI agents and local LLM HTTP endpoints in parallel."""
    global _LOCAL_AGENT_CACHE
    now = time.monotonic()
    with _LOCAL_AGENT_CACHE_LOCK:
        if not force and _LOCAL_AGENT_CACHE is not None and (now - _LOCAL_AGENT_CACHE[0]) < _LOCAL_AGENT_CACHE_TTL:
            return json.loads(json.dumps(_LOCAL_AGENT_CACHE[1]))

    results_map: dict[str, dict[str, Any]] = {}
    with ThreadPoolExecutor(max_workers=len(_DISCOVERY_PRIORITY)) as ex:
        futs = {aid: ex.submit(_probe_single_agent, aid) for aid in _DISCOVERY_PRIORITY}
        for aid, fut in futs.items():
            try:
                results_map[aid] = fut.result()
            except Exception as exc:
                spec = _CLI_SPECS.get(aid) or _HTTP_SPECS[aid]
                results_map[aid] = {
                    "id": aid,
                    "name": spec["name"],
                    "kind": spec["kind"],
                    "available": False,
                    "status": "broken",
                    "version": "",
                    "path": "",
                    "base_url": spec.get("base_url", ""),
                    "models": list(spec.get("models", [])),
                    "default_model": "",
                    "supports_vision": bool(spec.get("supports_vision", True)),
                    "error": str(exc)[:120],
                }

    agents = [results_map[aid] for aid in _DISCOVERY_PRIORITY]
    recommended_id = next((a["id"] for a in agents if a["available"]), "")
    payload = {
        "ok": True,
        "agents": agents,
        "recommended_id": recommended_id,
        "ready_count": sum(1 for a in agents if a["available"]),
        "scanned_at": time.time(),
    }
    with _LOCAL_AGENT_CACHE_LOCK:
        _LOCAL_AGENT_CACHE = (now, payload)
    return json.loads(json.dumps(payload))


def resolve_local_ai_agent(cfg: dict[str, Any], *, force_scan: bool = False) -> dict[str, Any] | None:
    """Returns the active ready local agent dict according to cfg, or None."""
    scan = discover_local_ai_agents(force=force_scan)
    agents = scan.get("agents") or []
    wanted = normalize_local_agent_id(cfg.get("llm_local_agent"))
    if wanted == "auto":
        rec_id = scan.get("recommended_id") or ""
        return next((a for a in agents if a.get("id") == rec_id and a.get("available")), None)
    return next((a for a in agents if a.get("id") == wanted and a.get("available")), None)


def local_agent_configured(cfg: dict[str, Any]) -> bool:
    return resolve_local_ai_agent(cfg) is not None


def _extract_prompt_and_images(messages: list[dict[str, Any]]) -> tuple[str, list[tuple[str, str]]]:
    """Flattens OpenAI-style messages into a plain prompt string plus extracted (mime, base64) images."""
    sys_parts: list[str] = []
    conv_parts: list[str] = []
    images: list[tuple[str, str]] = []
    for msg in messages or []:
        role = str(msg.get("role") or "user").strip().lower()
        content = msg.get("content")
        texts: list[str] = []
        if isinstance(content, str):
            if content.strip():
                texts.append(content.strip())
        elif isinstance(content, list):
            for part in content:
                if not isinstance(part, dict):
                    continue
                ptype = str(part.get("type") or "").strip().lower()
                if ptype == "text":
                    t = str(part.get("text") or "").strip()
                    if t:
                        texts.append(t)
                elif ptype == "image_url":
                    raw_url = part.get("image_url")
                    url_str = str(raw_url.get("url") if isinstance(raw_url, dict) else (raw_url or "")).strip()
                    m = _DATA_URI_RE.match(url_str)
                    if m:
                        mime = m.group(1).lower()
                        b64 = re.sub(r"\s+", "", m.group(2))
                        images.append((mime, b64))
        joined = "\n".join(texts).strip()
        if not joined:
            continue
        if role == "system":
            sys_parts.append(joined)
        elif role == "assistant":
            conv_parts.append(f"[Previous Assistant Reply]\n{joined}")
        else:
            conv_parts.append(joined)

    sections: list[str] = []
    if sys_parts:
        sections.append("[System Instructions]\n" + "\n\n".join(sys_parts))
    if conv_parts:
        sections.append("\n\n".join(conv_parts))
    return "\n\n".join(sections).strip(), images


def _write_temp_images(tmpdir: Path, images: list[tuple[str, str]]) -> list[Path]:
    paths: list[Path] = []
    for idx, (mime, b64) in enumerate(images, 1):
        ext = _MIME_EXT_MAP.get(mime, "jpg")
        img_path = tmpdir / f"img_{idx}.{ext}"
        img_path.write_bytes(base64.b64decode(b64))
        paths.append(img_path)
    return paths


def _parse_claude_json_output(raw: str) -> str:
    txt = (raw or "").strip()
    if not txt:
        return ""
    try:
        obj = json.loads(txt)
        if isinstance(obj, dict):
            if obj.get("is_error"):
                raise RuntimeError(str(obj.get("result") or "Claude Code returned an error"))
            res = obj.get("result")
            if isinstance(res, str):
                return res.strip()
    except ValueError:
        pass
    return txt


def _parse_claude_stream_json(raw: str) -> str:
    final_result = ""
    assistant_texts: list[str] = []
    for line in (raw or "").splitlines():
        s = line.strip()
        if not s or not s.startswith("{"):
            continue
        try:
            obj = json.loads(s)
        except ValueError:
            continue
        if not isinstance(obj, dict):
            continue
        ev_type = obj.get("type")
        if ev_type == "result":
            if obj.get("is_error"):
                raise RuntimeError(str(obj.get("result") or "Claude Code returned an error"))
            if isinstance(obj.get("result"), str):
                final_result = obj["result"].strip()
        elif ev_type == "assistant":
            msg = obj.get("message") or {}
            content = msg.get("content") if isinstance(msg, dict) else None
            if isinstance(content, list):
                for blk in content:
                    if isinstance(blk, dict) and blk.get("type") == "text" and isinstance(blk.get("text"), str):
                        assistant_texts.append(blk["text"])
    return (final_result or "\n".join(assistant_texts)).strip()


def _parse_gemini_json_output(raw: str) -> str:
    txt = (raw or "").strip()
    if not txt:
        return ""
    try:
        obj = json.loads(txt)
        if isinstance(obj, dict) and isinstance(obj.get("response"), str):
            return obj["response"].strip()
    except ValueError:
        pass
    return txt


def _parse_opencode_ndjson(raw: str) -> str:
    chunks: list[str] = []
    for line in (raw or "").splitlines():
        s = line.strip()
        if not s or not s.startswith("{"):
            continue
        try:
            obj = json.loads(s)
        except ValueError:
            continue
        if not isinstance(obj, dict):
            continue
        if obj.get("type") == "text":
            part = obj.get("part") or {}
            if isinstance(part, dict) and isinstance(part.get("text"), str):
                chunks.append(part["text"])
            elif isinstance(obj.get("text"), str):
                chunks.append(obj["text"])
    return "".join(chunks).strip() or (raw or "").strip()


def _extract_http_reply(data: dict[str, Any]) -> str:
    choices = data.get("choices") or []
    if not choices:
        return ""
    msg = choices[0].get("message") or {}
    content = msg.get("content")
    if isinstance(content, str):
        return content.strip()
    if isinstance(content, list):
        return "\n".join(str(p.get("text", "")) for p in content if isinstance(p, dict) and p.get("type") == "text").strip()
    return ""


def _run_cli_subprocess(
    argv: list[str],
    *,
    cwd: str,
    stdin_text: str,
    timeout: int | float,
    agent_name: str,
) -> subprocess.CompletedProcess[str]:
    sub_mod = app_attr("subprocess", subprocess)
    os_mod = app_attr("os", os)
    kwargs: dict[str, Any] = {
        "input": stdin_text,
        "cwd": cwd,
        "capture_output": True,
        "text": True,
        "encoding": "utf-8",
        "errors": "replace",
        "timeout": timeout,
        "env": _agent_subprocess_env(),
    }
    if os_mod.name == "nt":
        kwargs["creationflags"] = getattr(sub_mod, "CREATE_NO_WINDOW", 0)
    try:
        return sub_mod.run(argv, **kwargs)
    except sub_mod.TimeoutExpired as exc:
        raise HTTPException(status_code=504, detail=f"本地 Agent {agent_name} 响应超时（{int(timeout)}秒），请重试。") from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"启动本地 Agent {agent_name} 失败：{exc}") from exc


def _run_http_agent_chat(
    agent: dict[str, Any],
    *,
    model_override: str,
    messages: list[dict[str, Any]],
    temperature: float,
    max_tokens: int,
    timeout: int | float,
) -> tuple[str, str]:
    model = (model_override or agent.get("default_model") or "").strip()
    if not model:
        raise HTTPException(status_code=400, detail=f"本地 Agent {agent['name']} 暂无可用模型，请先拉取模型或手动指定模型名。")
    url = f"{agent['base_url'].rstrip('/')}/chat/completions"
    req_mod = app_attr("requests", requests)
    timeout_exc = getattr(getattr(req_mod, "exceptions", None), "Timeout", requests.exceptions.Timeout)
    try:
        resp = req_mod.post(
            url,
            headers={"Content-Type": "application/json"},
            json={
                "model": model,
                "messages": messages,
                "temperature": temperature,
                "max_tokens": max_tokens,
            },
            timeout=timeout,
        )
    except timeout_exc as exc:
        raise HTTPException(status_code=504, detail=f"本地 Agent {agent['name']} 响应超时（{int(timeout)}秒），请重试。") from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"连接本地 Agent {agent['name']} 失败：{exc}") from exc
    if not getattr(resp, "ok", False):
        raise HTTPException(
            status_code=502,
            detail=f"本地 Agent {agent['name']} 返回错误 ({resp.status_code}): {str(getattr(resp, 'text', ''))[:160]}",
        )
    reply = _extract_http_reply(resp.json())
    if not reply:
        raise HTTPException(status_code=502, detail=f"本地 Agent {agent['name']} 返回了空内容，请重试。")
    return reply, f"{agent['name']} ({model})"


def run_local_agent_chat(
    cfg: dict[str, Any],
    *,
    messages: list[dict[str, Any]],
    temperature: float = 0.3,
    max_tokens: int = 2000,
    timeout: int | float = 90,
) -> tuple[str, str]:
    """Executes a text or multimodal prompt through the selected local AI agent."""
    agent = resolve_local_ai_agent(cfg)
    if agent is None:
        wanted = normalize_local_agent_id(cfg.get("llm_local_agent"))
        if wanted != "auto":
            raise HTTPException(status_code=400, detail=f"未检测到可用的本地 Agent（{wanted}），请在设置中点击扫描或切换为自动优选。")
        raise HTTPException(status_code=400, detail="未检测到可用的本地 AI Agent，请先安装或启动 Claude Code / Codex / Ollama 等工具，或切换为手动 API 接口。")

    model_override = str(cfg.get("llm_local_agent_model") or "").strip()
    display_label = f"{agent['name']} ({model_override})" if model_override else agent["name"]

    if agent["kind"] == "http":
        return _run_http_agent_chat(
            agent,
            model_override=model_override,
            messages=messages,
            temperature=temperature,
            max_tokens=max_tokens,
            timeout=timeout,
        )

    prompt_text, images = _extract_prompt_and_images(messages)
    exe = agent["path"]
    aid = agent["id"]
    with TemporaryDirectory(prefix="tela_ai_agent_") as td:
        tmpdir = Path(td)
        if aid == "claude":
            common = ["-p", "--no-session-persistence", "--tools", "", "--permission-mode", "dontAsk"]
            if model_override:
                common += ["--model", model_override]
            if images:
                blocks: list[dict[str, Any]] = [{"type": "text", "text": prompt_text}]
                for mime, b64 in images:
                    blocks.append({"type": "image", "source": {"type": "base64", "media_type": mime, "data": b64}})
                ndjson_in = json.dumps({"type": "user", "message": {"role": "user", "content": blocks}}, ensure_ascii=False) + "\n"
                argv = _cli_argv(exe, [*common, "--input-format", "stream-json", "--output-format", "stream-json", "--verbose"])
                proc = _run_cli_subprocess(argv, cwd=td, stdin_text=ndjson_in, timeout=timeout, agent_name=agent["name"])
                if proc.returncode != 0:
                    raise HTTPException(status_code=502, detail=f"本地 Agent {agent['name']} 执行失败：{(_trim_err_snippet(proc.stderr, proc.stdout) or f'exit {proc.returncode}')}")
                try:
                    reply = _parse_claude_stream_json(proc.stdout)
                except RuntimeError as exc:
                    raise HTTPException(status_code=502, detail=f"本地 Agent {agent['name']} 返回错误：{exc}") from exc
            else:
                argv = _cli_argv(exe, [*common, "--output-format", "json"])
                proc = _run_cli_subprocess(argv, cwd=td, stdin_text=prompt_text, timeout=timeout, agent_name=agent["name"])
                if proc.returncode != 0:
                    raise HTTPException(status_code=502, detail=f"本地 Agent {agent['name']} 执行失败：{(_trim_err_snippet(proc.stderr, proc.stdout) or f'exit {proc.returncode}')}")
                try:
                    reply = _parse_claude_json_output(proc.stdout)
                except RuntimeError as exc:
                    raise HTTPException(status_code=502, detail=f"本地 Agent {agent['name']} 返回错误：{exc}") from exc
        elif aid == "codex":
            out_file = tmpdir / "codex_reply.txt"
            img_paths = _write_temp_images(tmpdir, images)
            args = ["exec", "--ephemeral", "--skip-git-repo-check", "--sandbox", "read-only", "--color", "never", "-o", str(out_file)]
            if model_override:
                args += ["-m", model_override]
            for ip in img_paths:
                args += ["-i", str(ip)]
            args.append("-")
            proc = _run_cli_subprocess(_cli_argv(exe, args), cwd=td, stdin_text=prompt_text, timeout=timeout, agent_name=agent["name"])
            if proc.returncode != 0:
                raise HTTPException(status_code=502, detail=f"本地 Agent {agent['name']} 执行失败：{(_trim_err_snippet(proc.stderr, proc.stdout) or f'exit {proc.returncode}')}")
            reply = out_file.read_text(encoding="utf-8", errors="replace").strip() if out_file.is_file() else ""
            if not reply:
                reply = (proc.stdout or "").strip()
        elif aid == "gemini":
            img_paths = _write_temp_images(tmpdir, images)
            full_prompt = ("\n".join(f"@{p.name}" for p in img_paths) + "\n\n" + prompt_text) if img_paths else prompt_text
            args = ["-p", "", "--output-format", "json"]
            if model_override:
                args += ["-m", model_override]
            proc = _run_cli_subprocess(_cli_argv(exe, args), cwd=td, stdin_text=full_prompt, timeout=timeout, agent_name=agent["name"])
            if proc.returncode != 0:
                raise HTTPException(status_code=502, detail=f"本地 Agent {agent['name']} 执行失败：{(_trim_err_snippet(proc.stderr, proc.stdout) or f'exit {proc.returncode}')}")
            reply = _parse_gemini_json_output(proc.stdout)
        elif aid == "opencode":
            img_paths = _write_temp_images(tmpdir, images)
            args = ["run", "--format", "json"]
            if model_override:
                args += ["--model", model_override]
            for ip in img_paths:
                args += ["--file", str(ip)]
            if len(prompt_text) > 6000:
                pfile = tmpdir / "prompt.txt"
                pfile.write_text(prompt_text, encoding="utf-8")
                args += ["--file", str(pfile), "Follow all instructions in the attached prompt file and return only the final answer."]
            else:
                args.append(prompt_text)
            proc = _run_cli_subprocess(_cli_argv(exe, args), cwd=td, stdin_text="", timeout=timeout, agent_name=agent["name"])
            if proc.returncode != 0:
                raise HTTPException(status_code=502, detail=f"本地 Agent {agent['name']} 执行失败：{(_trim_err_snippet(proc.stderr, proc.stdout) or f'exit {proc.returncode}')}")
            reply = _parse_opencode_ndjson(proc.stdout)
        else:
            raise HTTPException(status_code=400, detail=f"暂不支持的本地 Agent 类型：{aid}")

    if not reply:
        raise HTTPException(status_code=502, detail=f"本地 Agent {agent['name']} 返回了空内容，请重试。")
    return reply, display_label


__all__ = [
    "LOCAL_AGENT_IDS",
    "discover_local_ai_agents",
    "invalidate_local_agent_cache",
    "local_agent_configured",
    "normalize_llm_provider",
    "normalize_local_agent_id",
    "resolve_local_ai_agent",
    "run_local_agent_chat",
]
