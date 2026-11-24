"""Read one author's selected hair asset from the official public ZIP."""
from pathlib import Path
import io,json,zipfile,requests,hashlib

HERE=Path(__file__).resolve().parent
URL='https://files2.makehumancommunity.org/asset_packs/hair02/hair02_ccby.zip'
PAGE='https://static.makehumancommunity.org/assets/assetpacks/hair02.html'
class RemoteZip(io.RawIOBase):
 def __init__(self):
  self.session=requests.Session();self.session.trust_env=False
  r=self.session.head(URL,timeout=25);r.raise_for_status();self.size=int(r.headers['Content-Length']);self.position=0
 def readable(self):return True
 def seekable(self):return True
 def tell(self):return self.position
 def seek(self,offset,whence=0):
  self.position=offset if whence==0 else self.position+offset if whence==1 else self.size+offset
  return self.position
 def read(self,count=-1):
  count=self.size-self.position if count<0 else min(count,self.size-self.position)
  if count<=0:return b''
  start=self.position;end=start+count-1
  r=self.session.get(URL,headers={'Range':f'bytes={start}-{end}'},timeout=40);r.raise_for_status()
  if r.status_code!=206 or len(r.content)!=count:raise ValueError('Incomplete ZIP range')
  self.position+=count;return r.content

def main():
 report={'source_page':PAGE,'source_url':URL,'author':'Elvaerwyn','license':'CC-BY; retain original per-file license declarations','files':[]}
 with zipfile.ZipFile(RemoteZip()) as archive:
  selected=[i for i in archive.infolist() if 'elvs_lara_hair' in i.filename and not i.is_dir()]
  if not selected:raise ValueError('Requested hair asset not found')
  print('Selected files:',len(selected),'compressed bytes:',sum(i.compress_size for i in selected),flush=True)
  for item in selected:
   destination=(HERE/'assets'/item.filename).resolve();destination.relative_to((HERE/'assets').resolve())
   destination.parent.mkdir(parents=True,exist_ok=True)
   value=archive.read(item);destination.write_bytes(value)
   report['files'].append({'path':item.filename,'bytes':len(value),'sha256':hashlib.sha256(value).hexdigest()})
   print('Ready:',item.filename,len(value),flush=True)
 (HERE/'download.json').write_text(json.dumps(report,indent=2),encoding='utf8')

if __name__=='__main__':main()
