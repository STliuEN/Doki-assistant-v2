from __future__ import annotations

import argparse
import os
import shlex
import shutil
import signal
import socket
import subprocess
import threading
import time
import urllib.error
import urllib.request
import webbrowser
from collections.abc import Mapping
from pathlib import Path
from typing import NamedTuple, Protocol

ROOT = Path(__file__).resolve().parents[1]
BACKEND = ROOT / "backend"
_PRINT_LOCK = threading.Lock()


class DevOptions(NamedTuple):
    mysql: bool = True
    gateway: bool = True
    backend: bool = True
    front: bool = True
    runner: bool = False
    reload: bool = False
    open_browser: bool = False
    backend_port: int = 18000
    front_port: int = 18080
    gateway_port: int = 8088
    mysql_container: str = "doki-mysql"
    stop_grace: float = 5.0


class StageHandle(Protocol):
    name: str

    def poll(self) -> int | None: ...
    def terminate(self) -> None: ...
    def kill(self) -> None: ...
    def wait(self, timeout: float | None = None) -> int | None: ...


def _log(tag: str, message: str) -> None:
    with _PRINT_LOCK:
        print(f"[{tag}] {message}", flush=True)


def _port(value: str) -> int:
    try:
        port = int(value)
    except ValueError as exc:
        raise argparse.ArgumentTypeError("port must be an integer") from exc
    if not 1 <= port <= 65535:
        raise argparse.ArgumentTypeError("port must be between 1 and 65535")
    return port


def _positive(value: str) -> float:
    try:
        seconds = float(value)
    except ValueError as exc:
        raise argparse.ArgumentTypeError("stop grace must be a number") from exc
    if seconds <= 0:
        raise argparse.ArgumentTypeError("stop grace must be greater than zero")
    return seconds


def parse_args(argv: list[str] | None = None) -> DevOptions:
    parser = argparse.ArgumentParser(description="Run the Doki local development stack.")
    parser.add_argument("--no-mysql", action="store_false", dest="mysql", default=True)
    parser.add_argument("--no-gateway", action="store_false", dest="gateway", default=True)
    parser.add_argument("--no-backend", action="store_false", dest="backend", default=True)
    parser.add_argument("--no-front", action="store_false", dest="front", default=True)
    parser.add_argument("--runner", action="store_true")
    parser.add_argument("--reload", action="store_true")
    parser.add_argument("--open", action="store_true", dest="open_browser")
    parser.add_argument("--backend-port", type=_port, default=18000)
    parser.add_argument("--front-port", type=_port, default=18080)
    parser.add_argument("--gateway-port", type=_port, default=8088)
    parser.add_argument("--mysql-container", default="doki-mysql")
    parser.add_argument("--stop-grace", type=_positive, default=5.0)
    return DevOptions(**vars(parser.parse_args(argv)))


def load_env_file(path: Path) -> dict[str, str]:
    values: dict[str, str] = {}
    try:
        lines = path.read_text(encoding="utf-8-sig").splitlines()
    except FileNotFoundError:
        return values
    for line in lines:
        stripped = line.strip()
        if not stripped or stripped.startswith("#") or "=" not in stripped:
            continue
        key, value = stripped.split("=", 1)
        key, value = key.strip(), value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
            value = value[1:-1]
        if key:
            values[key] = value
    return values


def resolve_gateway_command(env: Mapping[str, str]) -> list[str] | None:
    raw = env.get("DOKI_LOCAL_GATEWAY_CMD", "").strip()
    if not raw:
        return None
    tokens = shlex.split(raw, posix=False)
    return [
        token[1:-1] if len(token) >= 2 and token[0] == token[-1] and token[0] in "\"'" else token
        for token in tokens
    ]


def is_port_open(host: str, port: int, timeout: float = 0.5) -> bool:
    try:
        with socket.create_connection((host, port), timeout=timeout):
            return True
    except OSError:
        return False


class StageSupervisor:
    """Track long-lived development stages with fail-fast detection and graceful escalation."""

    def __init__(self) -> None:
        self._stages: list[StageHandle] = []
        self._stopping = False

    def add(self, stage: StageHandle) -> None:
        self._stages.append(stage)

    def live_names(self) -> list[str]:
        return [stage.name for stage in self._stages if stage.poll() is None]

    def check_stale(self) -> tuple[str, int] | None:
        if self._stopping:
            return None
        for stage in self._stages:
            code = stage.poll()
            if code is not None:
                return (stage.name, code)
        return None

    def stop(self, grace_sec: float = 5.0) -> None:
        self._stopping = True
        live = [stage for stage in self._stages if stage.poll() is None]
        if not live:
            return

        for stage in live:
            try:
                stage.terminate()
            except Exception:
                pass

        deadline = time.monotonic() + max(0.0, grace_sec)
        while time.monotonic() < deadline:
            live = [stage for stage in self._stages if stage.poll() is None]
            if not live:
                return
            time.sleep(0.05)

        for stage in self._stages:
            if stage.poll() is None:
                try:
                    stage.kill()
                except Exception:
                    pass

        for stage in self._stages:
            if stage.poll() is None:
                try:
                    stage.wait(timeout=3.0)
                except Exception:
                    pass


class ProcessStage:
    """Managed subprocess stage with prefixed line-buffered output and tree cleanup."""

    def __init__(
        self,
        name: str,
        command: list[str],
        *,
        cwd: Path,
        env: Mapping[str, str],
    ) -> None:
        self.name = name
        creationflags = subprocess.CREATE_NEW_PROCESS_GROUP if os.name == "nt" else 0
        self._proc = subprocess.Popen(
            command,
            cwd=str(cwd),
            env=dict(env),
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            creationflags=creationflags,
        )
        self._reader = threading.Thread(target=self._pump_output, name=f"log-{name}", daemon=True)
        self._reader.start()

    def _pump_output(self) -> None:
        stream = self._proc.stdout
        if stream is None:
            return
        try:
            for raw_line in iter(stream.readline, b""):
                text = raw_line.decode("utf-8", errors="replace").rstrip("\r\n")
                if text:
                    _log(self.name, text)
        finally:
            try:
                stream.close()
            except Exception:
                pass

    def poll(self) -> int | None:
        return self._proc.poll()

    def terminate(self) -> None:
        if self._proc.poll() is not None:
            return
        if os.name == "nt":
            try:
                self._proc.send_signal(signal.CTRL_BREAK_EVENT)
                return
            except Exception:
                pass
        try:
            self._proc.terminate()
        except Exception:
            pass

    def kill(self) -> None:
        if self._proc.poll() is not None:
            return
        if os.name == "nt":
            try:
                subprocess.run(
                    ["taskkill", "/PID", str(self._proc.pid), "/T", "/F"],
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                    timeout=15,
                    check=False,
                )
            except Exception:
                pass
        if self._proc.poll() is None:
            try:
                self._proc.kill()
            except Exception:
                pass

    def wait(self, timeout: float | None = None) -> int | None:
        try:
            return self._proc.wait(timeout=timeout)
        except subprocess.TimeoutExpired:
            return self._proc.poll()


def _ensure_mysql(container: str, host: str, port: int, timeout_sec: float = 30.0) -> None:
    if is_port_open(host, port):
        _log("mysql", f"Already listening on {host}:{port}")
        return

    docker = shutil.which("docker")
    if not docker:
        raise RuntimeError(f"MySQL is not listening on {host}:{port} and 'docker' was not found in PATH.")

    _log("mysql", f"Starting Docker container '{container}'...")
    result = subprocess.run([docker, "start", container], capture_output=True, text=True, check=False)
    if result.returncode != 0:
        detail = (result.stderr or result.stdout).strip()
        raise RuntimeError(f"Failed to start Docker container '{container}': {detail}")

    deadline = time.monotonic() + timeout_sec
    while time.monotonic() < deadline:
        if is_port_open(host, port):
            _log("mysql", f"Ready on {host}:{port}")
            return
        time.sleep(0.5)
    raise RuntimeError(f"MySQL container '{container}' did not become ready on {host}:{port} within {timeout_sec:.0f}s.")


def _backend_command(options: DevOptions) -> list[str]:
    venv_python = BACKEND / ".venv" / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
    if venv_python.is_file():
        cmd = [str(venv_python), "-m", "uvicorn", "main:app", "--host", "127.0.0.1", "--port", str(options.backend_port)]
    else:
        uv = shutil.which("uv") or "uv"
        cmd = [uv, "run", "--frozen", "uvicorn", "main:app", "--host", "127.0.0.1", "--port", str(options.backend_port)]
    if options.reload:
        cmd.append("--reload")
    return cmd


def _front_command(options: DevOptions) -> list[str]:
    npm = shutil.which("npm.cmd") if os.name == "nt" else shutil.which("npm")
    npm_bin = npm or shutil.which("npm") or "npm"
    return [npm_bin, "--prefix", "front", "run", "dev", "--", "--port", str(options.front_port)]


def _check_http_ready(url: str) -> bool:
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    try:
        with opener.open(url, timeout=1.5) as resp:
            return resp.status == 200
    except (urllib.error.URLError, OSError):
        return False


def _start_readiness_announcer(options: DevOptions, stop_event: threading.Event) -> None:
    def _worker() -> None:
        deadline = time.monotonic() + 60.0
        while not stop_event.is_set() and time.monotonic() < deadline:
            backend_ok = (not options.backend) or _check_http_ready(
                f"http://127.0.0.1:{options.backend_port}/health/ready"
            )
            front_ok = (not options.front) or is_port_open("127.0.0.1", options.front_port, timeout=0.5)
            if backend_ok and front_ok:
                _log("dev", "All services ready:")
                if options.front:
                    _log("dev", f"  Workbench : http://127.0.0.1:{options.front_port}")
                if options.backend:
                    _log("dev", f"  API Docs  : http://127.0.0.1:{options.backend_port}/docs")
                    _log("dev", f"  Readiness : http://127.0.0.1:{options.backend_port}/health/ready")
                if options.open_browser and options.front:
                    webbrowser.open(f"http://127.0.0.1:{options.front_port}")
                return
            stop_event.wait(0.5)

    threading.Thread(target=_worker, name="dev-readiness", daemon=True).start()


def main(argv: list[str] | None = None) -> int:
    options = parse_args(argv)
    file_env = load_env_file(BACKEND / ".env")
    merged_env = {**file_env, **os.environ}

    supervisor = StageSupervisor()
    stop_event = threading.Event()
    shutdown_code: list[int] = []

    def _request_shutdown(code: int, reason: str) -> None:
        if not shutdown_code:
            shutdown_code.append(code)
            _log("dev", reason)
            stop_event.set()

    def _handle_signal(signum: int, _frame: object) -> None:
        code = 130 if signum == signal.SIGINT else 0
        _request_shutdown(code, f"Received signal {signum}; stopping services...")

    signal.signal(signal.SIGINT, _handle_signal)
    if hasattr(signal, "SIGTERM"):
        signal.signal(signal.SIGTERM, _handle_signal)
    if hasattr(signal, "SIGBREAK"):
        signal.signal(signal.SIGBREAK, _handle_signal)

    try:
        if options.mysql:
            mysql_host = merged_env.get("MYSQL_HOST", "127.0.0.1").strip() or "127.0.0.1"
            mysql_port = int(merged_env.get("MYSQL_PORT", "18010").strip() or "18010")
            _ensure_mysql(options.mysql_container, mysql_host, mysql_port)

        if options.gateway:
            gw_cmd = resolve_gateway_command(merged_env)
            if gw_cmd is not None:
                if is_port_open("127.0.0.1", options.gateway_port):
                    _log("gateway", f"Already listening on 127.0.0.1:{options.gateway_port}; reusing existing instance.")
                else:
                    _log("gateway", f"Starting local model gateway on 127.0.0.1:{options.gateway_port}...")
                    supervisor.add(ProcessStage("gateway", gw_cmd, cwd=ROOT, env=os.environ))

        if options.backend:
            if is_port_open("127.0.0.1", options.backend_port):
                raise RuntimeError(
                    f"Backend port 127.0.0.1:{options.backend_port} is already occupied; refusing to replace it."
                )
            backend_env = dict(os.environ)
            if options.runner:
                backend_env["E4_RUNNER_ENABLED"] = "true"
            _log("backend", f"Starting FastAPI on http://127.0.0.1:{options.backend_port}...")
            supervisor.add(ProcessStage("backend", _backend_command(options), cwd=BACKEND, env=backend_env))

        if options.front:
            if is_port_open("127.0.0.1", options.front_port):
                raise RuntimeError(
                    f"Frontend port 127.0.0.1:{options.front_port} is already occupied; refusing to replace it."
                )
            front_env = dict(os.environ)
            front_env["VITE_BACKEND_TARGET"] = f"http://127.0.0.1:{options.backend_port}"
            _log("front", f"Starting Vite on http://127.0.0.1:{options.front_port}...")
            supervisor.add(ProcessStage("front", _front_command(options), cwd=ROOT, env=front_env))

        if not supervisor.live_names():
            _log("dev", "No long-lived stages selected; exiting.")
            return 0

        _start_readiness_announcer(options, stop_event)

        while not stop_event.is_set():
            stale = supervisor.check_stale()
            if stale is not None:
                name, code = stale
                _request_shutdown(1, f"Stage '{name}' exited unexpectedly (code {code}); stopping remaining stages...")
                break
            stop_event.wait(0.2)

        return shutdown_code[0] if shutdown_code else 0
    except KeyboardInterrupt:
        _log("dev", "Interrupted; stopping services...")
        return 130
    except Exception as exc:
        _log("dev", f"Startup failed: {exc}")
        return 1
    finally:
        stop_event.set()
        supervisor.stop(options.stop_grace)


if __name__ == "__main__":
    raise SystemExit(main())
