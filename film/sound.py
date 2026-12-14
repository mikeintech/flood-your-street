import math as m,random,wave,array
random.seed(143)
rate=48000
samples=array.array('h')
def smooth(x):
 x=min(1,max(0,x));return x*x*(3-2*x)
def pulse(t,center,width):return m.exp(-((t-center)/width)**2)
s=[0]*10
for i in range(10*rate):
 t=i/rate
 rise=smooth((t-1.2)/3.5)
 tail=smooth((t-6.5)/3.5)
 impact=pulse(t,2.55,.49)
 main=pulse(t,4.35,1.36)
 end=smooth(t*2.8)*smooth((10-t)*1.8)
 bass=0
 for hz,amp in [(48.999,.093),(73.416,.045),(98.2,.031),(146.83,.016),(196,.012),(293.665,.008)]:
  bass+=amp*m.sin(m.tau*(hz*t+.047*m.sin(t*hz*.012))+.75*hz)
 bass*=.52+.5*rise+.88*impact-.28*tail
 bass+=.15*m.sin(m.tau*(39*t-2*m.cos(t*1.6)))*pulse(t,2.93,.6)
 for j in range(2):
  x=random.uniform(-1,1)
  lo,mid,high,slow,wind=s[5*j:5*j+5]
  lo+=.016*(x-lo)
  slow+=.003*(x-slow)
  mid+=.09*(x-mid)
  high+=.39*(x-high)
  wind+=.00041*(x-wind)
  s[5*j:5*j+5]=lo,mid,high,slow,wind
  spray=.65+.16*m.sin(t*6+j)+.12*m.cos(t*11.1+j*2)+.09*m.cos(t*18+j)
  crash=.14+rise*.49+.48*impact+.44*main+tail*.11
  wash=(lo-slow)*1.32+(slow-wind)*2.56+(mid-lo)*.44+(high-mid)*.14*spray
  samples.append(round(32767*end*m.tanh(1.22*(bass+wash*crash))))
with wave.open('renders/surge.wav','wb') as f:
 f.setparams((2,2,rate,0,'NONE',''));f.writeframes(samples.tobytes())
