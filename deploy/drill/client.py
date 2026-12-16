"""HTTP assertions against the disposable localhost Web proxy."""

import base64
import hashlib
import json
import time
from contextlib import contextmanager
from http.client import HTTPConnection

TRANSLATE = "/api/translate/dialogue/stream"
CHAT = "/api/chat/agent/query/stream"


class Client:
    def __init__(self, port, name, password, register=False):
        self.port = int(port)
        self.name = name
        self.token = None
        if register:
            self.call("/api/user/register", {
                "username": name, "email": name + "@example.org", "password": password, "confirm_password": password,
            })
        data = self.call("/api/user/login", {"identifier": name, "password": password})
        self.token = data["token"]
        self.owner = data["user"]["id"]

    @contextmanager
    def request(self, path, data=None, *, status=200, method=None, content_type="application/json"):
        conn = HTTPConnection("127.0.0.1", self.port, timeout=80)
        headers = {"Content-Type": content_type}
        if self.token:
            headers["Authorization"] = "Bearer " + self.token
        try:
            if data is not None and not isinstance(data, bytes):
                data = json.dumps(data)
            conn.request(method or ("GET" if data is None else "POST"), path, data, headers)
            response = conn.getresponse()
            if response.status != status:
                raise RuntimeError(f"{path} HTTP {response.status}, expected {status}")
            yield response
        finally:
            conn.close()

    def call(self, path, data=None, **kwargs):
        with self.request(path, data, **kwargs) as response:
            result = json.load(response)
            return result.get("data") if response.status == 200 else result

    def configure(self, disabled):
        self.call("/api/workbench", {
            "disabled": disabled, "mcp_tools": False, "confirmation": "block",
            "workspace_prompt": self.name, "translation_glossary": "glossary-" + self.name,
        }, method="PUT")

    def check_settings(self, disabled):
        config = self.call("/api/workbench")["config"]
        assert config["workspace_prompt"] == self.name and config["disabled"] == disabled
        assert config["translation_glossary"] == "glossary-" + self.name

    def stream(self, path, marker, abort=False):
        data = ({"query": marker, "skill_ids": [], "tool_ids": []} if path == CHAT else
                {"language_a": "en", "language_b": "zh", "text": marker, "fast_mode": False})
        with self.request(path, data) as response:
            assert "text/event-stream" in response.headers["Content-Type"]
            frames = []
            content = []
            first = None
            for line in response:
                if not line.startswith(b"data:"):
                    continue
                item = json.loads(line[5:])
                frames.append(item)
                if item["type"] == "response" and item.get("content"):
                    if abort:
                        return
                    first = first or time.monotonic()
                    content.append(item["content"])
            events = [f.get("event", f["type"]) for f in frames]
            if marker == "CUT_STREAM":
                assert "translation.failed" in events and "translation.completed" not in events, events
                return
            assert not abort and frames[-1]["type"] == "done" and all(f["type"] != "error" for f in frames), events
            if path == TRANSLATE:
                assert events[-1] == "translation.completed", events
                assert first and time.monotonic() - first > 0.7, "proxy buffered SSE"
            assert "".join(content) == "fixture-response", events

    def smoke(self):
        self.check_settings(["notes", "knowledge"])
        self.call("/api/note/list", status=403)
        self.call("/api/knowledge/list", status=403)
        result = self.call(CHAT, {"query": "POLICY_SMOKE", "skill_ids": [], "tool_ids": ["delete_memory"]}, status=400)
        assert result["message"] == "A selected tool is disabled in the workbench", result.get("message")
        self.stream(CHAT, "CHAT_SMOKE")
        self.stream(TRANSLATE, "STREAM_SMOKE")

    def create_note(self, marker):
        return self.call("/api/note/create", {"title": self.name, "content": marker + " " + self.name})["id"]

    def upload(self, document):
        self.configure([])
        filename = document["filename"]
        boundary = "doki-drill-multipart"
        body = (
            f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="{filename}"\r\n'
            'Content-Type: application/vnd.openxmlformats-officedocument.wordprocessingml.document\r\n\r\n'
        ).encode() + base64.b64decode(document["body"]) + f"\r\n--{boundary}--\r\n".encode()
        with self.request("/api/knowledge/add/single", body, content_type=f"multipart/form-data; boundary={boundary}") as response:
            result = json.load(response)
            assert result["code"] == 200 and filename in result["message"]
        with self.request("/api/knowledge/source?filename=" + filename) as response:
            assert hashlib.sha256(response.read()).hexdigest() == document["sha256"]
        self.configure(["knowledge"])

    def recovery(self, own, other, own_note, other_note):
        self.check_settings(["knowledge"])
        assert self.call("/api/note/" + own_note)["title"] == self.name
        assert self.call("/api/note/" + other_note) is None
        self.configure([])
        for key, url in (("source", "/api/knowledge/source?filename=" + own["filename"]), ("image", own["image_url"])):
            with self.request(url) as response:
                assert hashlib.sha256(response.read()).hexdigest() == own[key + "_sha256"]
        self.call("/api/knowledge/source?filename=" + other["filename"], status=404)
        self.call(other["image_url"], status=404)
        stats = self.call("/api/knowledge/embedding/switch", {"model_name": "fixture", "base_url": "http://mock:8080"})
        assert stats["knowledge_total"] == stats["knowledge_success"] == 1 and not stats["knowledge_failed"]
        assert stats["knowledge_chunks"] > 0 and stats["note_count"] > 0
        chunks = self.call("/api/knowledge/chunks?filename=" + own["filename"])
        assert own["marker"] in str(chunks) and other["marker"] not in str(chunks)
        self.call("/api/knowledge/chunks?filename=" + other["filename"], status=404)
        assert own_note in str(self.call("/api/note/search?q=fixture"))
        result = self.call("/api/note/" + own_note + "/related")
        assert own["marker"] in str(result) and other["marker"] not in str(result)
