"""Decode all authored assets, verify timing, and estimate the contours of the pitch exercises."""
from pathlib import Path
import json,io,subprocess,re
from imageio_ffmpeg import get_ffmpeg_exe
import numpy as np,soundfile as sf
from pitch import measured
def contour(samples,rate):
    # Autocorrelation at 20 ms intervals, omitting unvoiced and unstable frames.
    track=[]
    n=rate//25
    for start in range(0,len(samples)-n,rate//50):
        window=samples[start:start+n].astype(float)
        if window.std()<0.018:continue
        window=(window-window.mean())*np.hanning(len(window))
        corr=np.correlate(window,window,mode='full')[n-1:]
        lag=corr[rate//400:rate//115].argmax()+rate//400
        if corr[lag]/max(corr[0],1e-8)>.46:
            track.append([round((start+n//2)*1000/rate),round(rate/lag)])
    return track
counts={}
failures=[]
pitches={}
syllables={}
for manifest in sorted(Path('src/data').glob('voice-*.json')):
    part=manifest.stem[6:]
    entries=json.loads(manifest.read_text(encoding='utf8'))
    bundle=Path('public/voice/'+part+'.pack').read_bytes()
    times=[]
    for key,(offset,length) in entries.items():
        try:
            x,sr=sf.read(io.BytesIO(bundle[offset:offset+length]),dtype='float32')
            seconds=len(x)/sr
            if not np.isfinite(x).all() or np.max(abs(x))<0.07 or seconds<.19: failures.append((part,key[:30],seconds))
            times.append(seconds)
            if part=='kana' and (key=='ほん' or re.fullmatch('[ぁ-ゖ][ゃゅょ]?', key)):
                active=np.flatnonzero(np.abs(x)>.03*np.max(np.abs(x)))
                span=round((int(active[-1]-active[0])+1)*1000/sr, 2) if len(active) else 0
                syllables[key]=span
                if span < (200 if key=='ほん' else 130): failures.append((part,key,'active ms',span))
            if part=='pitch':
                result=measured(key,x,sr)
                pitches[key]={**result,'trace':contour(x,sr)}
                if not result['pass']:failures.append((part,key,'accent'))
        except Exception as e:failures.append((part,key[:30],str(e)))
    counts[part]={'clips':len(times),'seconds':round(sum(times),2),'min':round(min(times),3),'max':round(max(times),3)}
timeline=json.loads(Path('src/data/n1-timeline.json').read_text(encoding='utf8'))
continuous={}
trackfile='public/voice/n1-listening.mp3'
# Each python-soundfile block read also issues a seek. Decode the complete MP3
# sequentially before slicing PCM so the MPEG bit reservoir is not reset mid-frame.
pcm,sr=sf.read(trackfile,dtype='float32')
continuous.update(seconds=len(pcm)/sr,segments=len(timeline['items']),clipSeconds=timeline['spoken'],sampleRate=sr,frames=len(pcm))
if not np.isfinite(pcm).all() or abs(continuous['seconds']-3300)>.05:failures.append(('N1','invalid PCM/length',len(pcm)))
for slot in timeline['items']:
    data=pcm[round(sr*slot['begin']):round(sr*slot['answer'])]
    if np.max(abs(data))<.05:failures.append(('N1',slot['index']+1,'empty'))
del pcm
strict=subprocess.run([get_ffmpeg_exe(),'-hide_banner','-loglevel','error','-xerror','-nostdin','-i',trackfile,'-f','null','-'],capture_output=True)
continuous['ffmpegExit']=strict.returncode
if strict.stderr or strict.returncode:failures.append(('N1','ffmpeg',strict.stderr.decode(errors='replace')[:200]))
report={'total':sum(g['clips'] for g in counts.values()),'totalSeconds':round(sum(g['seconds'] for g in counts.values()),2),'packs':counts,'f0MsHz':pitches,'continuous':continuous,'isolatedSpanMs':syllables,'failures':failures}
Path('docs/evidence/voice-check.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf8')
print(report['total'],report['totalSeconds'],failures[:5],{k:v['mediansHz'] for k,v in pitches.items()})
if failures:raise SystemExit(1)
