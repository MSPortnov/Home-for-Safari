from http.server import BaseHTTPRequestHandler, HTTPServer
import subprocess,threading,sys
class Handler(BaseHTTPRequestHandler):
 def do_GET(self):
  assert not self.headers.get("Cookie") and not self.headers.get("Referer")
  if self.path=="/redirect":
   self.send_response(302)
   self.send_header("Location","https://unrelated.invalid/x")
   self.end_headers()
   return
  body=b'<header><img src="/logo.svg" class="logo"></header>' if self.path=='/' else b'<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><circle cx="32" cy="32" r="32" fill="#08f"/></svg>'
  self.send_response(200)
  self.send_header("Content-Type","text/html" if self.path=='/' else "image/svg+xml")
  self.send_header("Content-Length",str(9999999 if self.path=='/oversized' else len(body)))
  self.send_header("Set-Cookie","demo=no")
  self.end_headers()
  self.wfile.write(body)
with HTTPServer(('127.0.0.1',0),Handler) as server:
 threading.Thread(target=server.serve_forever,daemon=True).start()
 subprocess.run([sys.argv[1],f'http://127.0.0.1:{server.server_port}'],check=True)
