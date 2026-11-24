"""Extract exact official MakeHuman pack entries through HTTP byte ranges."""

import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
import datetime
import hashlib
import json
from pathlib import Path
import struct
from urllib.request import Request, urlopen
import zlib


HERE = Path(__file__).resolve().parent
INDEX = HERE / 'official-system-pack-index.json'


def download_range(index, start, end):
    request = Request(index['source_url'], headers={
        'Range':f'bytes={start}-{end}', 'If-Range':index['etag'],
        'User-Agent':'Codex Fann local asset research',
    })
    with urlopen(request, timeout=45) as response:
        expected = f'bytes {start}-{end}/'
        if response.status != 206 or not response.headers.get('Content-Range','').startswith(expected):
            raise ValueError('The official ZIP range response did not match the requested entry')
        value = response.read(end-start+2)
        if len(value) != end-start+1:
            raise ValueError('The official ZIP range response was incomplete')
        return value


def fetch_entry(index, entry):
    destination = (HERE / entry['name']).resolve()
    destination.relative_to(HERE)
    reused = False
    if destination.exists():
        value = destination.read_bytes()
        reused = len(value) == entry['bytes'] and zlib.crc32(value) == entry['crc32']
    if not reused:
        offset = entry['local_header_offset']
        header = download_range(index,offset,offset+29)
        fields = struct.unpack('<4s5H3I2H',header)
        if fields[0] != b'PK\x03\x04' or fields[2] & 1:
            raise ValueError('Unsupported encrypted or invalid ZIP entry')
        data_start = offset+30+fields[-2]+fields[-1]
        compressed = download_range(index,data_start,data_start+entry['compressed_bytes']-1)
        if entry['method'] == 8:
            value = zlib.decompress(compressed,-15)
        elif entry['method'] == 0:
            value = compressed
        else:
            raise ValueError('Unsupported ZIP compression method')
        if len(value) != entry['bytes'] or zlib.crc32(value) != entry['crc32']:
            raise ValueError('The extracted entry does not match the ZIP central directory')
        destination.parent.mkdir(parents=True,exist_ok=True)
        temporary = destination.with_name(destination.name+'.range-partial')
        temporary.write_bytes(value)
        temporary.replace(destination)
    record = {**entry, 'local_path':str(destination), 'sha256':hashlib.sha256(value).hexdigest(),
              'crc32_verified':True, 'reused_existing_file':reused,
              'download_method':'official ZIP HTTP 206 byte ranges'}
    print(json.dumps({'phase':'asset_entry_ready','path':str(destination),'bytes':len(value),
                      'sha256':record['sha256'],'reused':reused}),flush=True)
    return record


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('prefixes',nargs='+',help='Exact directory prefixes from the official central directory')
    parser.add_argument('--report',default='hair-skin-download.json')
    parser.add_argument('--suffix',help='Optional exact filename suffix for thumbnail-only inspection')
    args = parser.parse_args()
    index = json.loads(INDEX.read_text(encoding='utf-8'))
    entries = [entry for entry in index['entries'] if not entry['name'].endswith('/')
               and any(entry['name'].startswith(prefix.rstrip('/')+'/') for prefix in args.prefixes)
               and (args.suffix is None or entry['name'].endswith(args.suffix))]
    if not entries:
        raise ValueError('No exact official ZIP directories matched')
    entries.sort(key=lambda entry:entry['compressed_bytes'])
    report_path = HERE / args.report
    report = {'source_url':index['source_url'],'source_page':index['source_page'],
              'etag':index['etag'],'requested_prefixes':args.prefixes,
              'license':'CC0 1.0 Universal, official system asset pack declaration',
              'started_utc':datetime.datetime.now(datetime.timezone.utc).isoformat(),
              'total_selected_compressed_bytes':sum(entry['compressed_bytes'] for entry in entries),
              'entries':[], 'status':'downloading'}
    report_path.write_text(json.dumps(report,indent=2),encoding='utf-8')
    failures = []
    with ThreadPoolExecutor(max_workers=2) as pool:
        futures = {pool.submit(fetch_entry,index,entry):entry for entry in entries}
        for future in as_completed(futures):
            entry = futures[future]
            try:
                report['entries'].append(future.result())
            except Exception as error:
                failure = {'name':entry['name'],'error':str(error),'error_type':type(error).__name__}
                failures.append(failure)
                print(json.dumps({'phase':'asset_entry_failed',**failure}),flush=True)
            report['failures'] = failures
            report_path.write_text(json.dumps(report,indent=2),encoding='utf-8')
    report['status'] = 'complete' if not failures else 'incomplete'
    report['completed_utc'] = datetime.datetime.now(datetime.timezone.utc).isoformat()
    report_path.write_text(json.dumps(report,indent=2),encoding='utf-8')
    print(json.dumps({'phase':'selected_assets_finished','status':report['status'],
                      'ready_files':len(report['entries']),'report':str(report_path)}),flush=True)
    if failures:
        raise SystemExit(1)


if __name__ == '__main__':
    main()
