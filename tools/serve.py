# Local preview server that never lets the browser cache, so every reload shows the latest files.
import http.server, sys, os
class H(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()
    def log_message(self, *a): pass
os.chdir(sys.argv[2] if len(sys.argv) > 2 else ".")
http.server.ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1])), H).serve_forever()
