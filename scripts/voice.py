"""Build seekable MP3 packs from authored Japanese. See public/credits.txt for attribution."""
import sys,json,io,re,hashlib
from pathlib import Path
import numpy as np, pyopenjtalk as jp, soundfile as sf
from concurrent.futures import ProcessPoolExecutor

def render(args):
    key,item=args
    if isinstance(item,str): item={'text':item}
    text=item['text']
    pitch=item.get('pitch',-2)
    pace=item.get('speed',0.83 if len(text)<=2 else 0.97)
    path=Path('.scratch/clips')/(hashlib.sha256(json.dumps([text,pitch,pace,item.get('accent')]).encode()).hexdigest()+'.mp3')
    if not path.exists():
        arr=[]
        for line in re.findall(r'[^。！？\n]+[。！？]*',text):
            if not re.search('[一-龯々ぁ-ゖァ-ヺa-zA-Z0-9０-９]',line): continue
            if item.get('accent') is not None:
                nodes=jp.run_frontend(line)
                if nodes: nodes[0]['acc']=item['accent']
                wave,sr=jp.synthesize(jp.make_label(nodes),speed=pace,half_tone=pitch)
            else:
                wave,sr=jp.tts(line,speed=pace,half_tone=pitch)
            if not wave.size: raise ValueError([key,line])
            wave=wave/max(1,np.abs(wave).max())
            wh=np.flatnonzero(np.abs(wave)>0.003)
            if not len(wh): raise ValueError(text)
            wave=wave[max(0,wh[0]-4800):wh[-1]+7200]
            arr.extend([wave,np.zeros(5800)])
        if not arr: raise ValueError(args)
        x=np.concatenate(arr)
        assert sr==48000
        x=np.convolve(x,np.array([.05,.24,.42,.24,.05]),'same')[::2]
        buf=io.BytesIO()
        sf.write(buf,(x*0.94).astype('float32'),24000,format='MP3',compression_level=.73)
        path.write_bytes(buf.getvalue())
    return key,path.read_bytes()

def teaching_syllable(args):
    """Regenerate very short isolated prompts at a slower synthesis pace.
    Do not stretch the clip, append a second mora or change the learner's playback rate.
    """
    key, item = args
    original = render(args)
    if key != 'ほん' and not re.fullmatch('[ぁ-ゖ][ゃゅょ]?',key):
        return original
    prompt = {'text':item} if isinstance(item,str) else item.copy()
    # Include a small margin for the browser's MP3 decoder.
    target = 250 if key == 'ほん' else 135
    for speed in (None,.73,.64,.56,.50,.45,.40,.34,.29,.25,.22):
        clip = original if speed is None else render((key,{**prompt,'speed':speed}))
        wave, sr = sf.read(io.BytesIO(clip[1]))
        active = np.flatnonzero(np.abs(wave) > .03 * np.max(np.abs(wave)))
        if len(active) and (active[-1]-active[0]+1)*1000/sr >= target:
            return clip
    raise ValueError('Review short syllable ' + key)

def teaching_pitch(key,blob):
    from pitch import retone
    x,sr=sf.read(io.BytesIO(blob))
    buf=io.BytesIO()
    sf.write(buf,retone(key,x,sr),sr,format='MP3',compression_level=.73)
    return buf.getvalue()

if __name__=='__main__':
    Path('.scratch/clips').mkdir(exist_ok=True,parents=True)
    for group in sys.argv[1:]:
        data=json.loads(Path(f'content/voice-{group}.json').read_text(encoding='utf-8-sig'))
        manifest={}
        parts=[]
        size=0
        with ProcessPoolExecutor(max_workers=4) as p:
            renderer = teaching_syllable if group == 'kana' else render
            for idx,(key,blob) in enumerate(p.map(renderer,data.items(),chunksize=6)):
                if group=='pitch':blob=teaching_pitch(key,blob)
                manifest[key]=[size,len(blob)]
                size+=len(blob)
                parts.append(blob)
                if idx%200==0:print(group,idx,len(data),flush=True)
        Path(f'public/voice/{group}.pack').write_bytes(b''.join(parts))
        Path(f'src/data/voice-{group}.json').write_text(json.dumps(manifest,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf8')
        print(group,len(parts),size,flush=True)
