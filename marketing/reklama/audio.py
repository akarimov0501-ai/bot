import numpy as np, wave
from numpy import pi
SR=48000;D=36.5;N=int(SR*D);rng=np.random.default_rng(7)
dry=np.zeros((N,2));wet=np.zeros((N,2))
def put(x,t,g=1,pan=0,w=.15):
    i=int(t*SR)
    if i>=N or i<0:return
    x=x[:N-i];L,R=np.cos((pan+1)*pi/4),np.sin((pan+1)*pi/4)
    s=np.stack([x*L,x*R],1)*g;dry[i:i+len(x)]+=s;wet[i:i+len(x)]+=s*w
def T(d):return np.arange(int(d*SR))/SR
def lp(x,k):
    # one-pole via FFT
    f=np.fft.rfft(x);w=np.fft.rfftfreq(len(x),1/SR);return np.fft.irfft(f/(1+1j*w/k),len(x))
def hp(x,k):return x-lp(x,k)
def pluck(f,d=.9,br=.5):   # dutar-like additive pluck
    t=T(d);x=np.zeros_like(t)
    for n in range(1,14):
        if f*n>14000:break
        x+=np.sin(2*pi*f*n*t*(1+.00012*n*n)+n)*np.sin(pi*n*.19)/n**(1.15-.3*br)*np.exp(-t*(3.2+n*1.5))
    x+=hp(rng.normal(size=len(t)),2500)*np.exp(-t*260)*.25
    return x*np.minimum(1,t/.0015)*.6
def dum(v=1):t=T(.42);f=78+70*np.exp(-t*38);return np.sin(2*pi*np.cumsum(f)/SR)*np.exp(-t*9)*v+lp(rng.normal(size=len(t)),900)*np.exp(-t*70)*.4
def tak():t=T(.14);return hp(rng.normal(size=len(t)),1500)*np.exp(-t*48)*.45+np.sin(2*pi*430*t)*np.exp(-t*50)*.5
def jing():t=T(.12);return sum(np.sin(2*pi*f*t) for f in(6100,7450,8900,10300))*np.exp(-t*42)*.09+hp(rng.normal(size=len(t)),7000)*np.exp(-t*55)*.12
def bass(f,d=.45):t=T(d);return (np.sin(2*pi*f*t)+.35*np.sin(4*pi*f*t)+.12*np.sin(6*pi*f*t))*np.minimum(1,t/.006)*np.exp(-t*3)*np.clip((d-t)/.05,0,1)
def pop(f,v=1):t=T(.13);return np.sin(2*pi*np.cumsum(f*(1+.9*t/.13))/SR)*np.exp(-t*30)*v
def click():t=T(.05);return np.sin(2*pi*1900*t)*np.exp(-t*140)*.7+hp(rng.normal(size=len(t)),3000)*np.exp(-t*220)*.4
def whoosh(d=.45,up=True):
    t=T(d);n=rng.normal(size=len(t));a=lp(n,700);b=hp(lp(n,5000),900);m=t/d if up else 1-t/d;return (a*(1-m)+b*m)*np.sin(pi*t/d)**2*.7
def bell(f,d=1.3):t=T(d);return sum(np.sin(2*pi*f*k*t)*a*np.exp(-t*q) for k,a,q in((1,1,3.5),(2.0,.4,5),(3.01,.18,8)))*np.minimum(1,t/.002)*.4
m=lambda n:440*2**((n-69)/12)
# D mixolydian; bar=2s; roots
ch={'D':(38,[62,66,69,74]),'C':(36,[60,64,67,72]),'G':(43,[59,62,67,71]),'A':(45,[61,64,69,73]),'Bm':(35,[59,62,66,71])}
prog=['D','D','C','G']
riff=[(0,3),(.5,2),(.75,3),(1.25,1),(1.5,2),(2,3),(2.5,2),(3,1),(3.25,2),(3.5,3)] # beats, chord tone
B=.5
def groove(t0,t1,full=True,mel=True):
    b=int(round((t1-t0)/2))
    for k in range(b):
        t=t0+k*2;root,tn=ch[prog[k%4]]
        for q in ([0,1.5,2,3.5] if full else [0,2]):put(dum(),t+q*B,.62,0,.05)
        for q in [1,2.5,3]:put(tak(),t+q*B,.42,.15,.2)
        if full:
            for q in np.arange(0,4,.5):put(jing(),t+q*B+(.018 if q%1 else 0),.5 if q%1 else .28,-.3,.2)
        for q,o in[(0,0),(1.5,0),(2,0),(3,7),(3.5,0)]:put(bass(m(root+o),.24),t+q*B,.34,0,0)
        if mel:
            for q,i in riff:
                put(pluck(m(tn[i])),t+q*B,.30,-.2,.3);put(pluck(m(tn[i]+12),.5,.8),t+q*B+.012,.09,.35,.4)
            for q in(0,2):put(pluck(m(root+12),1.2,.3),t+q*B,.22,.2,.25)
# 0-4 hook: tension, sparse pulse; pops
for q in range(6):put(dum(.7),q*B,.35+.04*q,0,.05)
for i in range(12):put(jing(),1+i*.25-(0),.12+.03*i,.2)if 1+i*.25<2.9 else None
qa=[0.0,.55,1.0,1.35,1.62,1.85,2.05,2.22,2.37,2.5,2.62,2.73]
for i,a in enumerate(qa):put(pop(520+i*45),a,.42,(-.25 if i%2 else .25),.25)
put(dum(1.2),2.95,.9,0,.3);put(tak(),2.95,.6,0,.4)
put(whoosh(.5,False),3.95,.55,0,.2)
put(dum(1.2),4.32,.9,0,.25);put(dum(),4.5,.5)
for q,n in[(4.32,62),(4.46,69),(4.62,74),(5.0,78),(5.25,76),(5.5,74),(5.75,69)]:put(pluck(m(n),1.4),q,.42,0,.4)
groove(6,12,full=False);groove(12,24);groove(24,28)
for i in range(5):
    a=6.1+i*.75;put(pop(430),a,.28,-.3,.2);put(pop(640+i*50),a+.36,.34,.3,.2)
put(bell(m(86)),9.9,.26,0,.5);put(bell(m(90)),10.0,.22,0,.5)
put(whoosh(.5),10.95,.4,0,.2)
for i in range(7):put(click(),12+i*.5,.5,0,.2)
put(whoosh(1.3),16.3,.16,0,.2)
for a in(18.3,19.2,20.0,21.0,22.3):put(click(),a,.75,0,.15)
for a in(20.06,21.06):put(whoosh(.3),a,.2)
for i,n in enumerate((81,86,90)):put(bell(m(n)),22.45+i*.09,.26,0,.5)
put(whoosh(.45),23.4,.4)
put(pop(600),23.95,.4,0,.3);put(pop(900),24.05,.35,0,.3)
for a in(25.2,25.9,26.6):put(click(),a,.75,0,.15)
put(bell(m(88)),27.1,.34,0,.5);put(bell(m(93)),27.2,.3,0,.5)
for q in(28,28.25,28.5,28.625,28.75,28.875):put(tak(),q,.45,0,.3);put(dum(.8),q,.35)
put(dum(1.3),29,1,0,.3);put(dum(1),29.2,.6)
groove(29,33);put(dum(1.2),30.5,.7);put(dum(1.2),30.66,.7)
groove(33,35);
put(dum(1.3),35,.9,0,.4);put(jing(),35,.7,0,.4)
for i,n in enumerate((50,57,62,66,69,74)):put(pluck(m(n),1.45,.6),35+i*.028,.42,-.3+.12*i,.5)
# reverb
L=int(1.1*SR);t=np.arange(L)/SR;out=dry.copy();M=N+L
for c in(0,1):
    ir=lp(rng.normal(size=L),4500)*np.exp(-t*6)*np.minimum(1,t/.012);ir/=np.sqrt((ir**2).sum())
    out[:,c]+=np.fft.irfft(np.fft.rfft(wet[:,c],M)*np.fft.rfft(ir,M),M)[:N]*.8
out=np.tanh(out*1.15);fade=np.clip((D-np.arange(N)/SR)/.35,0,1)[:,None];out*=fade
print('peak',abs(out).max(),'rms',np.sqrt((out**2).mean()));out*=.92/abs(out).max()
w=wave.open('a.wav','wb');w.setnchannels(2);w.setsampwidth(2);w.setframerate(SR);w.writeframes((out*32767).astype('<i2').tobytes())
