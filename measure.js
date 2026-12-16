async () => {
  const ctx = window.offlineTest;
  const output = await ctx.startRendering();
  const hz = output.sampleRate;
  const t = Math.round(hz * .020), n = Math.round(.08 * hz);
  const center = Math.round(64 * .8 * hz), margin = Math.round(hz * .060);
  const scores = [];
  for (let ch=0; ch<2; ch++) {
    const x = output.getChannelData(ch);
    let error = Infinity, shift;
    for(let k=-margin;k<=margin;k++) {
      let sum=0;
      for(let i=t;i<t+n;i+=4) sum+=(x[i]-x[i+center+k])**2;
      if(sum<error){error=sum;shift=k}
    }
    let energy=0, residual=0;
    for(let i=t;i<t+n;i++){
      energy+=x[i]**2;
      residual+=(x[i]-x[i+center+shift])**2;
    }
    if(!(energy>1)) throw Error('No reference signal');
    scores.push({shift,ms:shift*1000/hz,relativeRMS:Math.sqrt(residual/energy)});
  }
  return scores;
}
