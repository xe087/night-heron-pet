// Shared mono PCM for Web Audio and the offline audition. No recorded samples.
(function () {
  'use strict';
  const rate = 24000, tau = Math.PI * 2;
  const frames = seconds => Math.round(rate * seconds);
  const smooth = x => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);

  // Damped resonator. Varying the angle moves the formant, not the pulse rate.
  function resonance(width) {
    const radius = Math.exp(-Math.PI * width / rate);
    let y = 0, previous = 0;
    return (sample, hz) => {
      const angle = tau * hz / rate;
      const next = sample * Math.sin(angle) + 2 * radius * Math.cos(angle) * y - radius * radius * previous;
      previous = y; y = next;
      return next;
    };
  }

  // The Sound Approach, Black-crowned Night Heron (2020): qwar median 163 ms,
  // peak ~1.6 kHz, rising arch with a kink. Other voices are character variations.
  //                 seconds, pulse Hz, upper formant, rasp, level, end bend
  const voices = {
    kwak:   [.166, 148, 1580, .72, .195, -.09],
    greet:  [.195, 162, 1220, .38, .15,  .03],
    peep:   [.126, 208, 1070, .23, .12,  .08],
    hungry: [.154, 237, 1410, .49, .16, -.16],
    squawk: [.144, 177, 1690, .68, .138, -.23],
    buzz:   [.590,  94,  790, .66, .14, -.14],
  };
  function render(type, random = Math.random, variant, single=false) {
    const jitter = () => 2 * random() - 1;
    const out = new Float32Array(frames(1.6));
    let end = 0;
    function layer(start, duration, level, attack, release, sample) {
      const offset = frames(start), n = frames(duration);
      end = Math.max(end, offset + n);
      for (let i = 0; i < n; i++) {
        const u = i / (n - 1);
        const envelope = smooth(u / attack) * smooth((1 - u) / release);
        out[offset + i] += level * envelope * sample(u);
      }
    }
    function call(start, length, pitch, level) {
      const [duration, pulse, formant, rasp, gain, bend] = voices[type];
      const throat = resonance(205), bill = resonance(290), air = resonance(590);
      const scale = pitch * (1 + .049 * jitter());
      const kink = .42 + .12 * jitter();
      let phase = 0, speed = 1, strength = 1, sign = 1;
      layer(start, duration * length * (1 + .072 * jitter()), gain * level,
        type === 'buzz' ? .24 : .09, .28, u => {
          const notch = smooth((u - kink) * 65) - smooth((u - kink - .07) * 21);
          const arch = .79 + .23 * Math.sin(u * 2.19) - .084 * rasp * notch + bend * smooth((u - .69) / .31);
          phase += pulse * scale * speed * (.86 + .14 * arch) / rate;
          if (phase >= 1) {
            phase -= 1; sign *= -1;
            speed = 1 + rasp * .19 * jitter();
            strength = 1 + rasp * (.31 * jitter() + .18 * sign);
          }
          // Short, irregular pressure impulses; breath leads the voiced part.
          const pressure = strength * Math.exp(-phase * 39) * smooth(u * 9);
          const breath = jitter() * (.11 + .14 * rasp + .23 * (1 - smooth(u * 7)));
          const center = formant * scale * arch;
          const body = throat(pressure + breath * .24, center * .43);
          const nasal = bill(pressure + breath, center);
          return Math.tanh((.55 - .33 * rasp) * body + (.32 + .64 * rasp) * nasal + .15 * air(breath, center * 1.27));
        });
    }
    function wind(start, seconds, hz, gain) {
      const filter = resonance(hz * .78);
      layer(start, seconds, gain, .32, .66, u => filter(jitter(), hz * (.77 + .42 * u)) * .36);
    }
    function drop(start, seconds, from, to, gain) {
      let phase = 0;
      layer(start, seconds, gain, .08, .83, u => {
        phase += tau * (from + (to - from) * smooth(u)) / rate;
        return Math.sin(phase);
      });
    }
    // A breathy contact note with a curved pitch glide and a little throat flutter.
    function coo(start, seconds, low, peak, tail, gain) {
      let phase = 0;
      const breath = resonance(520), tilt = 1 + .045*jitter();
      layer(start, seconds, gain, .16, .43, u => {
        const f = low + (peak-low)*smooth(u/.39) + (tail-peak)*smooth((u-.39)/.61);
        phase += tau/rate * tilt*f*(1+.014*Math.sin(u*seconds*47));
        return (.73*Math.sin(phase)+.19*Math.sin(2*phase+.4)+.05*Math.sin(3*phase))
          * (.93+.07*Math.sin(phase*.18)) + .035*breath(jitter(), f*1.55);
      });
    }
    function beat(start, gain) {
      const tune = 1+.14*jitter();
      wind(start,.144,475*tune,gain);
      wind(start+.037,.096,1460*tune,gain*.36);
      wind(start+.105,.071,860*tune,gain*.24);
    }
    function tap(start, pitch, gain) {
      drop(start,.078,pitch,pitch*.56,gain);
      wind(start,.047,pitch*4,.033);
    }
    // Keep the familiar short call, including an occasional quieter reply.
    if (type === 'kwak') {
      if(!single && random()<.26){call(0,.9,1,1);call(.31,1.07,.935,.73);}
      else call(0,1,1,1);
    } else {
      const v=variant ?? Math.floor(random()*3), tune=[.95,1,1.065][v];
      switch(type) {
        case 'peep': case 'greet': {
          const hello=type==='greet', hz=hello?510:690;
          coo(0,hello ? .22 : .148,hz*.83,hz*tune*1.19,hz*(v===2 ? .82 : 1.03),.079);
          if(v===1 || hello) coo(hello ? .218 : .16,.121,hz,hz*1.36,hz*1.15,.052);
          break;
        }
        case 'purr':
          for(let i=0;i<4;i++) coo(.108*i,.144,305,385*tune-i*13,280,.054-i*.005);
          wind(0,.54,620,.026); break;
        case 'stretch':
          coo(0,.27,345,728*tune,589,.081);
          wind(.018,.22,810,.035);
          if(v===2) coo(.27,.094,580,660,490,.046);
          break;
        case 'upside':
          coo(0,.102,590,955*tune,748,.079);
          coo(.121,.209,745,815,348*tune,.086);
          beat(.064,.045); break;
        case 'wingGrip':
          beat(0,.077); coo(.057,.148,510,670*tune,396,.065); break;
        case 'tailGrip':
          coo(0,.116,540,808*tune,685,.072);
          coo(.143,.099,482,704*tune,550,.063);break;
        case 'lift':
          wind(0,.22,865,.046); coo(.024,.177,382,520*tune,435,.068);break;
        case 'hungry':
          call(0,.74,.96,.67); call(.165+.02*v,1.18,1.04*tune,.77);
          if(v===2) coo(.41,.11,675,804,639,.056);
          break;
        case 'buzz': case 'squawk': call(0,.89+.1*v,tune,1); break;
        case 'gulp':
          drop(0,.116,296*tune,105,.093);
          drop(.109,.085,186*tune,95,.055);
          wind(.033,.146,540,.041); break;
        case 'splash': case 'ripple': {
          const gain=type==='ripple' ? .48 : 1;
          wind(0,.29,820*tune,.085*gain); wind(.025,.16,2010,.036*gain);
          for(let i=0;i<4+v;i++){
            const f=435+240*jitter()+i*68;
            drop(.028+.052*i+.012*jitter(),.054+.018*jitter(),f,f*1.68,.044*gain*(1-i*.1));
          }
          break;
        }
        case 'step':
          tap(0,330*tune,.021);break;
        case 'grip':
          tap(0,630*tune,.036);tap(.032,465*tune,.021);break;
        case 'spray':
          wind(0,.18,1460*tune,.064);
          drop(.015,.126,386*tune,187,.049);break;
        case 'plop':case 'splat': {
          const big=type==='splat', gain=big?1:.51;
          drop(0,big ? .18 : .1,245*tune,84,.115*gain);
          wind(0,big ? .25 : .115,740*tune,.089*gain);
          for(let i=0;i<(big?6:2);i++) {
            const f=(340+120*jitter()+i*62)*tune;
            drop(.013+i*.022,.065,f,f*1.52,.043*gain);
          }
          break;
        }
        case 'drip':
          drop(0,.084,430*tune,735,.034);
          drop(.21,.107,287*tune,545,.026);break;
        case 'snore':
          wind(0,.83,340*tune,.027);wind(.94,.53,290*tune,.021);
          coo(.07,.61,149,172*tune,143,.014);break;
        case 'rustle': case 'rustleOne':
          for(let i=0;i<(type==='rustle'?4:1);i++)
            wind(i*.082,.114+.02*jitter(),1680+400*jitter(),.038);
          break;
        case 'flap': case 'flapOne':
          for(let i=0;i<(type==='flap'?4:1);i++) beat(.18*i,.064+.008*jitter());
          break;
        case 'land': case 'perch': {
          const f=(type==='perch'?455:268)*tune;
          tap(0,f,.063);tap(.038+.01*v,f*1.23,.035);
          wind(.012,.172,700,.035);break;
        }
        case 'level':
          [523.25,659.25,783.99,1046.5].forEach((f,i)=>{
            drop(.094*i*tune,.32,f,f,.058);
            drop(.094*i*tune,.122,f*2.01,f*2,.013);
          });break;
        default: return null;
      }
    }
    const gain = type==='rustle' || type==='rustleOne' ? .35 : 1;
    for(let i=0;i<end;i++) out[i]=gain*.25*Math.tanh(out[i]*4);
    return out.slice(0, end);
  }

  function create(host = window) {
    let context, master, muted = false, volume = .7;
    const active = new Set();
    function applyGain() {
      if (!master) return;
      master.gain.setTargetAtTime(muted ? 0 : volume, context.currentTime, .004);
      if (muted || !volume) for (const source of active) source.stop(context.currentTime + .025);
    }
    function resume() {
      if (muted || !volume) return false;
      try {
        if (!master) {
          const Audio = host.AudioContext || host.webkitAudioContext;
          if (!Audio) return false;
          context = new Audio();
          master = context.createGain(); master.gain.value = volume; master.connect(context.destination);
        }
        if (context.state === 'suspended') context.resume().catch(() => {});
        return true;
      } catch { return false; }
    }
    const last = new Map();
    const cooldown = {flapOne:.095,rustleOne:.105,squawk:.75,splash:.24,ripple:.45,snore:3,land:.18,perch:.18};
    function play(type,single=false) {
      if (!resume() || active.size >= 4) return;
      const prior=last.get(type);
      if(prior && context.currentTime-prior.time < (cooldown[type] || 0)) return;
      const variant=prior ? (prior.variant+1+Math.floor(Math.random()*2))%3 : Math.floor(Math.random()*3);
      const data=render(type,Math.random,variant,single);
      if (!data) return;
      last.set(type,{variant,time:context.currentTime});
      const source = context.createBufferSource();
      source.buffer = context.createBuffer(1, data.length, rate);
      source.buffer.copyToChannel(data, 0);
      source.connect(master);
      source.onended = () => { active.delete(source); source.disconnect(); };
      source.start(); active.add(source);
    }
    return {
      play, resume,
      stopAll() {
        for (const source of active) source.stop();
        active.clear();
        last.clear();
      },
      setVolume(v) { volume = Math.max(0, Math.min(1, Number(v) || 0)); applyGain(); },
      setMuted(m) { muted = !!m; applyGain(); },
      toggle() { muted = !muted; applyGain(); return muted; },
      get volume() { return volume; }, get muted() { return muted; },
    };
  }
  const grips={head:'stretch',foot:'upside',wing:'wingGrip',tail:'tailGrip',body:'lift'};
  const api = { create, render, rate, grips };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.HeronAudio = api;
})();
