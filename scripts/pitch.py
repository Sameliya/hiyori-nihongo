"""Didactic contrast for five explicitly aligned, three-mora Tokyo accents.

Change speech fundamental frequency only. Keep the consonants, duration, and formants of
the synthesizer. This exercise deliberately highlights falls. Running text uses natural TTS.
"""
import numpy as np
import parselmouth as pm
from parselmouth.praat import call

def retone(word,x,sr):
    level={'雨が':1,'飴が':0,'端が':0,'箸が':1,'橋が':2}[word]
    times=[.153,.275,.43] if '雨' in word or '飴' in word else [.18,.36,.515]
    shape={0:(201,286,276),1:(291,212,199),2:(202,294,209)}[level]
    snd=pm.Sound(x,sr)
    obj=call(snd,'To Manipulation',.005,125,540)
    curve=call(obj,'Extract pitch tier')
    call(curve,'Remove points between',0,2)
    for idx,(time,pitch) in enumerate(zip(times,shape)):
        call(curve,'Add point',time-.043,pitch-8)
        call(curve,'Add point',time,pitch+3)
        call(curve,'Add point',time+.047,pitch-5)
    call(curve,'Add point',times[2]+.115,shape[-1]-18)
    call([curve,obj],'Replace pitch tier')
    final=call(obj,'Get resynthesis (overlap-add)')
    y=final.values[0]
    return y*.92/max(1,abs(y).max())

def measured(word,signal,sr):
    contour=pm.Sound(signal,sr).to_pitch(time_step=.008,pitch_floor=125,pitch_ceiling=530)
    expected={'雨が':'HLL','飴が':'LHH','端が':'LHH','箸が':'HLL','橋が':'LHL'}[word]
    times=[.153,.275,.43] if '雨' in word or '飴' in word else [.18,.36,.515]
    values=contour.selected_array['frequency']
    medians=[]
    for t in times:
        window=values[(np.abs(contour.xs()-t)<.037)&(values>0)]
        medians.append(int(np.median(window)))
    high=min(val for val,lev in zip(medians,expected) if lev=='H')
    low=max(val for val,lev in zip(medians,expected) if lev=='L')
    return {'pattern':expected,'mediansHz':medians,'separation':round(high/low,3),'pass':bool(high/low>=1.18)}
