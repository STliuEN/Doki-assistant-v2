"""Synthetic streaming and embedding responses for the isolated drill only."""

import json
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer


class Mock(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def send_json(self, data):
        raw = json.dumps(data).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_POST(self):
        data = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        if self.path == "/api/embed":
            texts = data["input"]
            if isinstance(texts, str):
                texts = [texts]
            return self.send_json({"embeddings": [[1.0, 0.25, 0.5, 0.75] for _ in texts]})
        if self.path != "/v1/chat/completions":
            return self.send_error(404)
        prompt = json.dumps(data.get("messages"))
        if "DELAY_WORKER" in prompt:
            time.sleep(6)
        reply = "fixture-response"
        if "TAG_ME" in prompt:
            reply = json.dumps({"tags": ["fixture"], "category": "study"})
        meta = dict(id="chatcmpl-mock", model="fixture", created=int(time.time()))
        if not data.get("stream"):
            message = {"role": "assistant", "content": reply}
            return self.send_json({**meta, "object": "chat.completion", "choices": [{"index": 0, "message": message, "finish_reason": "stop"}]})
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Transfer-Encoding", "chunked")
        self.end_headers()

        def send(text):
            block = f"data: {text}\n\n".encode()
            self.wfile.write(f"{len(block):x}\r\n".encode() + block + b"\r\n")
            self.wfile.flush()

        for index, content in enumerate([reply[:7], reply[7:], ""]):
            choice = {"index": 0, "delta": {"content": content}, "finish_reason": "stop" if not content else None}
            send(json.dumps({**meta, "object": "chat.completion.chunk", "choices": [choice]}))
            if index == 0:
                if "CUT_STREAM" in prompt:
                    self.close_connection = True
                    return
                if "STREAM_SMOKE" in prompt:
                    time.sleep(1.2)
        send("[DONE]")
        self.wfile.write(b"0\r\n\r\n")


ThreadingHTTPServer(("0.0.0.0", 8080), Mock).serve_forever()
