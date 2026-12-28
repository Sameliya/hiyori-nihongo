"""Render the timed edition of the listening assessment.

All speech comes from the same authoring inputs as the free-practice player. The 55-minute
bound includes narration, option preview, answer time, short transitions and final review.
"""
import io,json
from pathlib import Path
from functools import lru_cache
import numpy as np
import soundfile as sf

def read(p):return json.loads(Path(p).read_text(encoding='utf-8-sig'))
spec=read('.scratch/n1-schedule.json')
rate=24000
total=rate*55*60
materials={p:Path(f'public/voice/{p}.pack').read_bytes() for p in ['cue','examN1']}
indices={p:read(f'src/data/voice-{p}.json') for p in materials}

def decode(part):
    name=part['pack']
    offset,length=indices[name][part['audio']]
    blob=materials[name][offset:offset+length]
    x,sr=sf.read(io.BytesIO(blob),dtype='float32')
    assert sr==rate and len(x)>rate/5
    return x

@lru_cache(None)
def duration(pack,key):return len(decode({'pack':pack,'audio':key}))
parts=[part for i in spec['items'] for part in i['parts']]+[spec['closing']]
spoken=sum(duration(t['pack'],t['audio']) for t in parts if 'audio' in t)
breaks=sum(round(t.get('fixed',0)*rate) for t in parts)
units=sum(t.get('reading',0)+t.get('response',0) for t in parts)
rest=rate*90
weight=(total-spoken-breaks-rest)/units
assert .7<weight/rate<1.8,weight/rate
meta=[]
with sf.SoundFile('public/voice/n1-listening.mp3',mode='w',format='MP3',channels=1,samplerate=rate,compression_level=.73) as out:
    cursor=0
    def sec():return round(cursor/rate,3)
    def insert(data):
        global cursor
        out.write(data)
        cursor+=len(data)
    for item in spec['items']:
        marks={'index':item['number']-1,'begin':sec(),'order':item['order']}
        for t in item['parts']:
            if 'fixed' in t:insert(np.zeros(round(t['fixed']*rate),np.float32))
            if 'audio' in t:insert(decode(t))
            if 'reading' in t:
                marks['preview']=sec()
                insert(np.zeros(round(t['reading']*weight),np.float32))
                marks['resume']=sec()
            if 'response' in t:
                marks['answer']=sec()
                insert(np.zeros(round(t['response']*weight),np.float32))
        marks['end']=sec()
        meta.append(marks)
    close_at=sec()
    insert(decode(spec['closing']))
    insert(np.zeros(total-cursor,np.float32))
audio=sf.info('public/voice/n1-listening.mp3')
assert abs(audio.duration-3300)<.05
result={'total':audio.duration,'spoken':round(spoken/rate,3),'review':close_at,'orderSeed':spec['orderSeed'],'check':spec['check'],'items':meta}
Path('src/data/n1-timeline.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
print(audio, 'voiced clips',spoken/rate,'s, reading/response units',weight/rate,'s')
