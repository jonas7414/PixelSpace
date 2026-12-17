import http.client
import threading
import unittest
from server import Handler, Server


class Robots(unittest.TestCase):
    def test_public_responses(self):
        policy = 'noindex, nofollow, nosnippet, noimageindex'
        with Server(('127.0.0.1', 0), Handler) as service:
            service.host = '127.0.0.1:%d' % service.server_port
            thread = threading.Thread(target=service.serve_forever, daemon=True)
            thread.start()
            try:
                for path, status in [('', 200), ('viewer.js', 200), ('viewer.css', 200),
                                     ('health', 200), ('missing', 404)]:
                    with self.subTest(path=path):
                        conn = http.client.HTTPConnection(service.host, timeout=4)
                        try:
                            conn.request('GET', '/public/share/' + path)
                            response = conn.getresponse()
                            body = response.read()
                            self.assertEqual(response.status, status)
                            self.assertEqual(response.getheader('X-Robots-Tag'), policy)
                            self.assertEqual(response.getheader('Cache-Control'), 'private, no-store')
                            self.assertEqual(response.getheader('Referrer-Policy'), 'no-referrer')
                            if not path:
                                self.assertIn(f'<meta name="robots" content="{policy}">'.encode(),
                                              body.split(b'</head>')[0])
                        finally:
                            conn.close()
            finally:
                service.shutdown()
                thread.join()
