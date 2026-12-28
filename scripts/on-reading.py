"""Compile pronunciation prompts for the Chinese L1 workshop, not for the initial page."""
from pathlib import Path
import json
import jaconv, pyopenjtalk
from voice import render
def write(path,value):
    Path(path).write_text(json.dumps(value,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf8')
data={}
for line in Path('content/sound-laws.txt').read_text(encoding='utf8').strip().splitlines():
    if line.startswith('@'): continue
    glyph,zh,term,reading,*_=line.split('|')
    key='onyomi:'+term+'・'+reading
    text=term
    spoken=''.join(jaconv.kata2hira(n['read']) for n in pyopenjtalk.run_frontend(term))
    if spoken!=reading: text=reading
    assert key not in data
    data[key]={'text':text,'speed':0.89}
Path('.scratch/clips').mkdir(parents=True,exist_ok=True)
write('content/voice-onyomi.json',data)
segments={}
body=bytearray()
for item in data.items():
    key,buf=render(item)
    segments[key]=[len(body),len(buf)]
    body.extend(buf)
Path('public/voice/onyomi.pack').write_bytes(body)
write('src/data/voice-onyomi.json',segments)
print(len(data),'clips,',len(body),'bytes')
