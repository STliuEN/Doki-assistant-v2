from __future__ import annotations

import importlib.util
from pathlib import Path
from types import ModuleType

import pytest


def _load_dev_module() -> ModuleType:
    script_path = Path(__file__).resolve().parents[2] / "scripts" / "dev.py"
    assert script_path.is_file(), f"Missing launcher script: {script_path}"
    spec = importlib.util.spec_from_file_location("doki_dev_launcher", script_path)
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class _FakeStage:
    def __init__(self, name: str, *, exit_on_terminate: bool = True, initial_code: int | None = None) -> None:
        self.name = name
        self.exit_on_terminate = exit_on_terminate
        self.code = initial_code
        self.terminated = 0
        self.killed = 0

    def poll(self) -> int | None:
        return self.code

    def terminate(self) -> None:
        self.terminated += 1
        if self.exit_on_terminate and self.code is None:
            self.code = 0

    def kill(self) -> None:
        self.killed += 1
        if self.code is None:
            self.code = -9

    def wait(self, timeout: float | None = None) -> int | None:
        return self.code


def test_parse_args_defaults_and_flags() -> None:
    mod = _load_dev_module()
    defaults = mod.parse_args([])
    assert defaults.mysql is True
    assert defaults.gateway is True
    assert defaults.backend is True
    assert defaults.front is True
    assert defaults.runner is False
    assert defaults.reload is False
    assert defaults.open_browser is False
    assert defaults.backend_port == 18000
    assert defaults.front_port == 18080
    assert defaults.gateway_port == 8088
    assert defaults.mysql_container == "doki-mysql"
    assert defaults.stop_grace == 5.0

    custom = mod.parse_args(
        [
            "--no-mysql",
            "--no-gateway",
            "--runner",
            "--reload",
            "--open",
            "--backend-port",
            "18100",
            "--front-port",
            "18180",
            "--stop-grace",
            "2.5",
        ]
    )
    assert custom.mysql is False
    assert custom.gateway is False
    assert custom.runner is True
    assert custom.reload is True
    assert custom.open_browser is True
    assert custom.backend_port == 18100
    assert custom.front_port == 18180
    assert custom.stop_grace == 2.5

    with pytest.raises((SystemExit, ValueError)):
        mod.parse_args(["--backend-port", "0"])
    with pytest.raises((SystemExit, ValueError)):
        mod.parse_args(["--stop-grace", "0"])


def test_load_env_file_and_resolve_gateway_command(tmp_path: Path) -> None:
    mod = _load_dev_module()
    env_file = tmp_path / ".env"
    env_file.write_text(
        "# comment\n"
        "LLM_TYPE=OPENAI_COMPATIBLE\n"
        'DOKI_LOCAL_GATEWAY_CMD=python "C:\\Models\\gateway.py" --port 8088\n'
        "EMPTY_VAL=\n",
        encoding="utf-8",
    )
    parsed = mod.load_env_file(env_file)
    assert parsed["LLM_TYPE"] == "OPENAI_COMPATIBLE"
    assert parsed["EMPTY_VAL"] == ""

    cmd = mod.resolve_gateway_command(parsed)
    assert cmd == ["python", r"C:\Models\gateway.py", "--port", "8088"]
    assert mod.resolve_gateway_command({}) is None
    assert mod.resolve_gateway_command({"DOKI_LOCAL_GATEWAY_CMD": "   "}) is None


def test_stage_supervisor_fail_fast_and_escalation() -> None:
    mod = _load_dev_module()
    sup = mod.StageSupervisor()
    healthy = _FakeStage("backend", exit_on_terminate=True)
    stubborn = _FakeStage("front", exit_on_terminate=False)
    sup.add(healthy)
    sup.add(stubborn)

    assert sup.check_stale() is None
    assert set(sup.live_names()) == {"backend", "front"}

    # Simulate unexpected crash of one stage
    healthy.code = 1
    stale = sup.check_stale()
    assert stale == ("backend", 1)

    # Stop should terminate live stages and escalate to kill() for stubborn ones
    sup.stop(grace_sec=0.05)
    assert stubborn.terminated == 1
    assert stubborn.killed == 1
    assert sup.live_names() == []
    assert sup.check_stale() is None


def test_dev_launcher_has_no_hardcoded_private_paths() -> None:
    script_text = (Path(__file__).resolve().parents[2] / "scripts" / "dev.py").read_text(encoding="utf-8")
    assert "E:\\AI" not in script_text
    assert "E:/AI" not in script_text
    assert "nvm4w" not in script_text
