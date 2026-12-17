"""Loopback-only snapshot store. No filesystem access to SilverBullet notes."""
import argparse
import base64
import hashlib
import http.client
import json
import os
import re
import secrets
import sqlite3
import threading
import time
from contextlib import closing
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

BASE = '/public/share/'
THEMES = {'jonas-notes': 'PixelSpace', 'clay-notes': 'CorgiSpace'}
DURATIONS = (600, 3600, 86400, 604800, 2592000)
LIMIT = 8 * 1024 * 1024
STATIC = Path(__file__).resolve().parent


def digest(key):
    return hashlib.sha256(key.encode()).hexdigest()


def valid(value):
    return isinstance(value, str) and re.fullmatch('[0-9a-f]{64}', value)


class Store:
    def __init__(self, path):
        self.path = path
        with closing(self.open()) as db:
            db.execute('CREATE TABLE IF NOT EXISTS shares (id TEXT PRIMARY KEY, keyhash TEXT UNIQUE, owner TEXT, note TEXT, theme TEXT, expires INTEGER, body TEXT)')
            db.execute('CREATE INDEX IF NOT EXISTS expiry ON shares(expires)')
            columns = {r[1] for r in db.execute("PRAGMA table_info(shares)")}
            for field, definition in [('recipient','TEXT'), ('images','INTEGER DEFAULT 0'), ('revision','INTEGER DEFAULT 0')]:
                if field not in columns:
                    db.execute(f'ALTER TABLE shares ADD COLUMN {field} {definition}')
        self.cleanup()

    def open(self):
        db = sqlite3.connect(self.path, isolation_level=None)
        db.execute('PRAGMA secure_delete=ON')
        return db

    def cleanup(self):
        with closing(self.open()) as db:
            db.execute('DELETE FROM shares WHERE expires<=?', (int(time.time()),))

    def request(self, action, data, user=None):
        with closing(self.open()) as db:
            if action == 'read':
                if not valid(data.get('key')):
                    return 404, {}
                row = db.execute('SELECT theme,expires,revision,recipient IS NOT NULL FROM shares WHERE keyhash=? AND expires>?',
                                 (digest(data['key']), int(time.time()))).fetchone()
                if not row:
                    return 404, {}
                if data.get('revision') == row[2]:
                    return 204, {}
                record = db.execute('SELECT body FROM shares WHERE keyhash=? AND revision=? AND expires>?',
                                    (digest(data['key']), row[2], int(time.time()))).fetchone()
                if not record:
                    return 409, {}
                return 200, dict(theme=row[0], expires=row[1], revision=row[2], live=bool(row[3]),
                                 body=record[0], now=int(time.time()))
            if not user:
                return 403, {}
            owner = digest(data['space'] + ':' + user)
            if action == 'active':
                rows = db.execute('SELECT id,note,recipient,images,revision FROM shares WHERE owner=? AND recipient IS NOT NULL AND expires>?',
                                  (owner,int(time.time())))
                return 200, dict(links=[dict(id=i,note=n,recipient=r,images=bool(m),revision=v) for i,n,r,m,v in rows])
            if not valid(data.get('note')):
                return 400, {}
            scope = (owner, data['note'])
            if action == 'list':
                rows = db.execute('SELECT id,expires,recipient IS NOT NULL FROM shares WHERE owner=? AND note=? AND expires>? ORDER BY expires',
                                  scope + (int(time.time()),))
                return 200, dict(links=[dict(id=r[0], expires=r[1],live=bool(r[2])) for r in rows])
            if action == 'revoke' and valid(data.get('id')):
                n = db.execute('DELETE FROM shares WHERE owner=? AND note=? AND id=?', scope + (data['id'],)).rowcount
                return (200 if n else 404), {}
            body = data.get('body')
            if not isinstance(body, str) or len(body) > LIMIT or len(base64.b64decode(body, validate=True)) < 29:
                return 400, {}
            if action == 'update':
                rev = data.get('revision')
                if not valid(data.get('id')) or type(rev) is not int or not 0 <= rev < 2**53:
                    return 400, {}
                changed = db.execute('UPDATE shares SET body=?,revision=revision+1 WHERE owner=? AND note=? AND id=? AND revision=? AND recipient IS NOT NULL AND expires>?',
                                     (body,) + scope + (data['id'],rev,int(time.time()))).rowcount
                return (200 if changed else 409), {}
            recipient = data.get('recipient')
            if recipient is not None and (not isinstance(recipient,str) or not re.fullmatch('04[0-9a-f]{128}',recipient)):
                return 400, {}
            if action != 'create' or not valid(data.get('key')) or data.get('ttl') not in DURATIONS:
                return 400, {}
            db.execute('BEGIN IMMEDIATE')
            total, own = db.execute('SELECT count(*),sum(owner=?) FROM shares', (owner,)).fetchone()
            if total >= 256 or (own or 0) >= 64:
                return 429, {}
            ident = secrets.token_hex(32)
            expires = int(time.time()) + int(data['ttl'])
            theme = THEMES[data['space']]
            db.execute('INSERT INTO shares (id,keyhash,owner,note,theme,expires,body,recipient,images) VALUES (?,?,?,?,?,?,?,?,?)',
                       (ident, digest(data['key']), owner, data['note'], theme, expires, body, recipient, int(data.get('images') is True)))
            db.commit()
            return 201, dict(id=ident, expires=expires, theme=theme)


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def end_headers(self):
        self.send_header('X-Robots-Tag', 'noindex, nofollow, nosnippet, noimageindex')
        super().end_headers()

    def reply(self, code, obj, mime='application/json'):
        raw = b"" if code==204 else obj if isinstance(obj, bytes) else json.dumps(obj).encode()
        self.send_response(code)
        self.send_header('Content-Type', mime+'; charset=utf-8')
        if code != 204:
            self.send_header('Content-Length', str(len(raw)))
        self.send_header('Cache-Control', 'private, no-store')
        self.send_header('Referrer-Policy', 'no-referrer')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; script-src 'self'; style-src 'self'; img-src data:; connect-src 'self'")
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self):
        if self.headers.get('Host') != self.server.host:
            return self.reply(403, {})
        files = {BASE: ('viewer.html','text/html'), BASE+'viewer.js': ('viewer.js','text/javascript'),
                 BASE+'viewer.css': ('viewer.css','text/css')}
        if self.path == BASE+'health':
            return self.reply(200, {'service':'note-share','version':1,'sync':True})
        if self.path not in files:
            return self.reply(404, {})
        name, mime = files[self.path]
        self.reply(200, (STATIC/name).read_bytes(), mime)

    def identity(self, space):
        # Only the host-scoped SilverBullet session goes to the fixed local Origin.
        name = 'auth_' + re.sub(r'\W', '_', self.server.host)
        cookies = [s.strip() for s in self.headers.get('Cookie','').split(';') if s.strip().startswith(name+'=')]
        if len(cookies) != 1:
            return None
        headers = {'Host': self.server.host, 'Cookie': cookies[0], 'X-Forwarded-Proto': self.server.scheme}
        def get(path):
            with closing(http.client.HTTPConnection('127.0.0.1', self.server.sb, timeout=4)) as conn:
                conn.request('GET', '/'+space+'/'+path, headers=headers)
                res = conn.getresponse()
                if res.status == 200:
                    return json.loads(res.read(262144))
        cfg = get('.config')
        if not cfg or cfg.get('readOnly') is not False or not valid(cfg.get('shareOwnerId')):
            return None
        if any(a.get('me') and a.get('username') for a in get('.accounts') or []):
            return cfg['shareOwnerId']

    def do_POST(self):
        if self.headers.get('Host') != self.server.host or self.headers.get('Origin') != self.server.origin:
            return self.reply(403, {})
        if self.headers.get_content_type() != 'application/json' or self.headers.get('Transfer-Encoding'):
            return self.reply(415, {})
        if self.path not in [BASE+x for x in ('create','read','list','revoke','update','active')]:
            return self.reply(404, {})
        action = self.path[len(BASE):]
        try:
            size = int(self.headers.get('Content-Length', '0'))
            if not 0 < size <= (LIMIT+4096 if action in ('create','update') else 4096):
                return self.reply(413, {})
            data = json.loads(self.rfile.read(size))
            if not isinstance(data,dict):
                return self.reply(400, {})
            user = None
            if action != 'read':
                if data.get('space') not in THEMES:
                    return self.reply(403, {})
                user = self.identity(data['space'])
            code, result = self.server.store.request(action, data, user)
        except (ValueError, TypeError, RecursionError):
            code, result = 400, {}
        except (OSError, sqlite3.Error, http.client.HTTPException):
            code, result = 503, {}
        self.reply(code, result)


class Server(ThreadingHTTPServer):
    slots = threading.BoundedSemaphore(12)

    def process_request(self, request, address):
        if not self.slots.acquire(False):
            return self.shutdown_request(request)
        request.settimeout(12)
        super().process_request(request, address)

    def process_request_thread(self, request, address):
        try:
            super().process_request_thread(request, address)
        finally:
            self.slots.release()

    def handle_error(self, request, address):
        print('Share request failed', flush=True)


if __name__ == '__main__':
    args = argparse.ArgumentParser()
    args.add_argument('--origin', required=True)
    args.add_argument('--db', required=True)
    args.add_argument('--port', type=int, default=3031)
    args.add_argument('--sb', type=int, default=3030)
    opt = args.parse_args()
    url = urlsplit(opt.origin)
    if not url.netloc or url.path or (url.scheme != 'https' and url.hostname != '127.0.0.1'):
        args.error('HTTPS origin required')
    os.umask(0o077)
    with Server(('127.0.0.1',opt.port), Handler) as server:
        server.host, server.scheme, server.origin = url.netloc, url.scheme, opt.origin
        server.sb, server.store = opt.sb, Store(opt.db)
        server.timeout = 15
        last = time.monotonic()
        while True:
            server.handle_request()
            if time.monotonic()-last >= 60:
                server.store.cleanup()
                last = time.monotonic()
