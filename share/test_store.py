import base64
import tempfile
import unittest
from unittest.mock import patch
from server import Store

class Sharing(unittest.TestCase):
    def test_boundaries(self):
        with tempfile.TemporaryDirectory() as tmp:
            db=Store(tmp+'/shares.db')
            data=dict(space='jonas-notes',note='1'*64,key='2'*64,ttl=600,body=base64.b64encode(b'x'*80).decode())
            self.assertEqual(db.request('create',data)[0],403)
            self.assertEqual(db.request('create',dict(data,ttl=-1),'first')[0],400)
            with patch('server.time.time',return_value=1000):
                status,result=db.request('create',data,'first')
                self.assertEqual(status,201)
                self.assertEqual(result['theme'],'PixelSpace')
                data['id']=result['id']
                self.assertEqual(db.request('revoke',data,'second')[0],404)
                self.assertEqual(db.request('revoke',dict(data,space='clay-notes'),'first')[0],404)
                self.assertEqual(db.request('list',data,'second')[1]['links'],[])
            with patch('server.time.time',return_value=1599):
                self.assertEqual(db.request('read',data)[0],200)
            with patch('server.time.time',return_value=1600):
                self.assertEqual(db.request('read',data)[0],404)
                db.cleanup()
                self.assertEqual(db.request('list',data,'first')[1]['links'],[])
if __name__=='__main__':
    unittest.main()
