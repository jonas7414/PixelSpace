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

    def test_live_access_and_revisions(self):
        import sqlite3
        from pathlib import Path
        with tempfile.TemporaryDirectory() as tmp, patch('server.time.time',return_value=1000) as now:
            path=str(Path(tmp)/'legacy.db')
            con=sqlite3.connect(path)
            con.execute('CREATE TABLE shares (id TEXT PRIMARY KEY, keyhash TEXT UNIQUE, owner TEXT, note TEXT, theme TEXT, expires INTEGER, body TEXT)')
            con.close()
            db=Store(path)
            raw=dict(space='jonas-notes',note='1'*64,key='2'*64,ttl=600,body=base64.b64encode(b'x'*100).decode())
            original=db.request('create',raw,'first')[1]
            live=dict(raw,key='3'*64,recipient='04'+'a'*128,images=True)
            result=db.request('create',live,'first')[1]
            update=dict(live,id=result['id'],revision=0,body=base64.b64encode(b'y'*100).decode())
            self.assertEqual(db.request('active',live)[0],403)
            self.assertEqual(db.request('active',live,'second')[1]['links'],[])
            self.assertEqual(len(db.request('active',live,'first')[1]['links']),1)
            self.assertEqual(db.request('update',update)[0],403)
            self.assertEqual(db.request('update',update,'second')[0],409)
            for extra in [dict(space='clay-notes'),dict(note='4'*64),dict(id=original['id']),dict(revision=1)]:
                self.assertEqual(db.request('update',dict(update,**extra),'first')[0],409)
            self.assertEqual(db.request('update',update,'first')[0],200)
            self.assertEqual(db.request('update',update,'first')[0],409)
            self.assertEqual(db.request('read',live)[1]['body'],update['body'])
            self.assertEqual(db.request('read',raw)[1]['body'],raw['body'])
            update['revision']=1
            self.assertEqual(db.request('read',update)[0],204)
            now.return_value=1600
            self.assertEqual(db.request('read',update)[0],404)
            self.assertEqual(db.request('update',update,'first')[0],409)
            now.return_value=1500
            self.assertEqual(db.request('revoke',update,'first')[0],200)
            self.assertEqual(db.request('update',update,'first')[0],409)
            self.assertEqual(db.request('read',update)[0],404)
if __name__=='__main__':
    unittest.main()
